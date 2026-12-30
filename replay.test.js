import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation,DT} from './simulation.js';
import {RINK} from './rink.js';
import {ReplayRecorder,sampleClip,blend,planReplay,replayTime,playbackRate,replayCamera,highlightFor,Jumbotron,SLOW,REPLAY_SECONDS} from './replay.js';

function recordFor(sim,rec,seconds,input={}){
  for(let i=0;i<Math.round(seconds/DT);i++){sim.step(DT,input);rec.record(sim)}
}
test('the recorder keeps the last few seconds at 60 frames a second and starts over on a new session',()=>{
  const sim=new Simulation(),rec=new ReplayRecorder();
  sim.player.vel=[5,0,0];
  recordFor(sim,rec,REPLAY_SECONDS+3);
  const span=rec.frames.at(-1).t-rec.frames[0].t;
  assert.ok(span>REPLAY_SECONDS-.05&&span<=REPLAY_SECONDS+.02,'span '+span);
  assert.ok(Math.abs(rec.frames.length-REPLAY_SECONDS*60)<4,'frames '+rec.frames.length);
  // Frames are copies: later play doesn't rewrite them.
  const x=rec.frames[0].player.pos[0];sim.player.pos[0]+=50;assert.equal(rec.frames[0].player.pos[0],x);
  sim.time=0;rec.record(sim);assert.equal(rec.frames.length,1);
});
test('frames blend smoothly, with yaw taking the short way round',()=>{
  const a={t:0,player:{id:'you',pos:[0,0,0],yaw:3.0,ragdoll:null},bots:[],goalies:[],pucks:[{pos:[0,.1,0],angle:6.2}]};
  const b={t:1,player:{id:'you',pos:[2,0,4],yaw:-3.0,ragdoll:{points:[[0,0,0]]}},bots:[],goalies:[],pucks:[{pos:[4,.1,0],angle:.1}]};
  const m=sampleClip([a,b],.5);
  assert.deepEqual(m.player.pos,[1,0,2]);
  assert.ok(Math.abs(Math.abs(m.player.yaw)-Math.PI)<.01,'yaw '+m.player.yaw);
  assert.ok(Math.abs(Math.sin(m.pucks[0].angle)-Math.sin(6.2+(.1+2*Math.PI-6.2)/2))<1e-9);
  assert.equal(blend(a,b,.25).player.ragdoll,null);assert.ok(blend(a,b,.75).player.ragdoll);
  assert.equal(sampleClip([a,b],-1),a);assert.equal(sampleClip([a,b],9),b);
});
test('a replay plan goes slow through the moment and runs longer than the clip',()=>{
  const frames=Array.from({length:301},(_,i)=>({t:i/60}));
  const plan=planReplay('hit',frames,2.5);
  assert.ok(plan.duration>plan.end-plan.start);
  assert.ok(Math.abs(plan.start-1.1)<1e-9&&Math.abs(plan.end-4)<1e-9);
  let last=-1;
  for(let e=0;e<=plan.duration;e+=.05){const t=replayTime(plan,e);assert.ok(t>=last);last=t}
  assert.ok(Math.abs(replayTime(plan,plan.duration)-plan.end)<1e-9);
  // Find where the moment plays: the slow segment.
  let e=0;while(replayTime(plan,e)<2.5)e+=.01;
  assert.equal(playbackRate(plan,e),SLOW);
  assert.equal(planReplay('hit',[],1),null);
  const instant=planReplay('instant',frames,5,{uniform:.7});
  assert.ok(Math.abs(instant.duration-(5/.7))<1e-6);
});
test('a real goal replays from the recorder with the puck crossing the line at the slow moment',()=>{
  const sim=new Simulation();sim.startMatch();sim.match.phase='play';sim.bots=[];sim.goalies=[];
  const rec=new ReplayRecorder(),s=sim.player;
  s.pos=[RINK.goal-9,0,0];s.yaw=Math.PI/2;
  const p=sim.pucks[0];Object.assign(p,{owner:'you',lastTouch:'you',lock:0,vel:[0,0,0],pos:sim.blade(s)});
  recordFor(sim,rec,.6,{viewYaw:Math.PI/2,move:[1,0,0]});
  sim.shoot(s,p,[1,0,0],26,1);
  let goal=null;
  for(let i=0;i<240&&!goal;i++){sim.step(DT,{viewYaw:Math.PI/2});rec.record(sim);goal=sim.feed.find(e=>e.type==='goal')}
  assert.ok(goal,'a goal was scored');
  recordFor(sim,rec,.6);
  const h=highlightFor(goal);assert.equal(h.kind,'goal');assert.equal(h.full,true);
  const plan=planReplay(h.kind,rec.frames,goal.t,h);
  assert.ok(plan&&plan.frames.length>60);
  const at=sampleClip(plan.frames,goal.t);
  assert.ok(Math.abs(at.pucks[0].pos[0]-RINK.goal)<.6,'puck at the line '+at.pucks[0].pos[0]);
  const early=sampleClip(plan.frames,plan.start);
  assert.ok(early.pucks[0].pos[0]<RINK.goal-3,'the clip starts back up the ice');
  for(const e of [0,plan.duration*.2,plan.duration*.7,plan.duration]){
    const cam=replayCamera(plan,sampleClip(plan.frames,replayTime(plan,e)),e);
    assert.ok([...cam.eye,...cam.at].every(Number.isFinite));
    assert.ok(Math.abs(cam.eye[0])<RINK.halfLength+20&&cam.eye[1]>.5);
  }
});
test('only the moments worth seeing get a replay',()=>{
  assert.equal(highlightFor({type:'injury',who:'PARK',by:'SHAW',power:6.2}),null);
  assert.equal(highlightFor({type:'injury',who:'PARK',by:'you',power:8}).kind,'hit');
  assert.equal(highlightFor({type:'injury',who:'PARK',by:'SHAW',power:13}).label,'KNOCKOUT');
  assert.equal(highlightFor({type:'goal',who:'you',trick:'Michigan'}).label,'MICHIGAN');
  assert.equal(highlightFor({type:'save',goalie:'GOALIE',kind:'Snag'}),null);
  assert.equal(highlightFor({type:'save',goalie:'GOALIE',kind:'Snag',trick:'Between the legs'}).label,'ROBBED');
  assert.equal(highlightFor({type:'glass',who:'SHAW'}).full,true);
  assert.equal(highlightFor({type:'new-stick',who:'you'}),null);
});
test('the Jumbotron waits for the end of the play, then shows the biggest moment',()=>{
  const frames=Array.from({length:481},(_,i)=>({t:i/60,player:{id:'you',pos:[i/60,0,0]},bots:[],goalies:[],pucks:[{pos:[0,.1,0]}]}));
  const rec={frames},jumbo=new Jumbotron();
  jumbo.notice(highlightFor({type:'trick',who:'you',kind:'Spinning backhand'}),3);
  assert.equal(jumbo.update(rec,3.5,.016),null,'waits for the tail');
  const plan=jumbo.update(rec,4.2,.016);
  assert.equal(plan?.kind,'trick');
  jumbo.notice(highlightFor({type:'injury',who:'PARK',by:'you',power:12.5}),4.5);
  jumbo.update(rec,5.4,.016);
  assert.equal(jumbo.plan.kind,'trick','not ready yet');
  jumbo.update(rec,6.1,.016);
  assert.equal(jumbo.plan.label,'KNOCKOUT');
  for(let i=0;i<1000&&jumbo.plan;i++)jumbo.update(rec,6.1+i*.016,.016);
  assert.equal(jumbo.plan,null);
});
test('a goal takes the scorer\'s trick off the Jumbotron, so the goal is not replayed twice',()=>{
  const frames=Array.from({length:481},(_,i)=>({t:i/60,player:{id:'you',pos:[i/60,0,0]},bots:[],goalies:[],pucks:[{pos:[0,.1,0]}]}));
  const rec={frames},jumbo=new Jumbotron();
  // Waiting in the queue when the puck goes in.
  jumbo.notice(highlightFor({type:'trick',who:'you',kind:'Michigan'}),3);
  jumbo.notice(highlightFor({type:'injury',who:'PARK',by:'RIVERA',power:12.5}),2.6);
  jumbo.supersede('you',3.4);
  assert.deepEqual(jumbo.queue.map(q=>q.h.label),['KNOCKOUT'],'someone else\'s hit stays');
  // Already on the screen when the puck goes in.
  const live=new Jumbotron();
  live.notice(highlightFor({type:'trick',who:'you',kind:'Batted puck'}),3);
  assert.equal(live.update(rec,4.2,.016)?.kind,'trick');
  live.supersede('you',4.3);
  assert.equal(live.plan,null);
  // An older trick by the same skater is a different play and stays.
  const old=new Jumbotron();
  old.notice(highlightFor({type:'trick',who:'you',kind:'Batted puck'}),1);
  old.supersede('you',6);
  assert.equal(old.queue.length,1);
});

test('a fight replay frames the fighters, not the puck at the other end',()=>{
  const sim=new Simulation();sim.startMode('free');
  const rec=new ReplayRecorder(),p=sim.player;
  p.pos=[-18,0,6];sim.pucks[0].pos=[22,.1,-8];
  for(let i=0;i<Math.round(5/DT);i++){sim.step(DT,{});p.pos=[-18,0,6];sim.pucks[0].pos=[22,.1,-8];sim.pucks[0].vel=[0,0,0];rec.record(sim)}
  const t=rec.frames.at(-1).t-1.8,h=highlightFor({type:'knockout',who:'you',by:'SHAW'});
  const plan=planReplay(h.kind,rec.frames,t,h);
  const cam=replayCamera(plan,sampleClip(plan.frames,plan.start),0);
  assert.equal(cam.shot,'broadcast');
  assert.ok(Math.hypot(cam.at[0]-p.pos[0],cam.at[2]-p.pos[2])<.5,'looking at the fighter');
  assert.ok(Math.hypot(cam.eye[0]-cam.at[0],cam.eye[1]-cam.at[1],cam.eye[2]-cam.at[2])<11,'close enough to see them');
});
