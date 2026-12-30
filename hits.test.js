import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation,DT} from './simulation.js';
import {tryCheck,updatePucks} from './puck.js';
import {resolveContacts,knockDown} from './ragdoll.js';
import {advanceMatch,updateMatchBots} from './match.js';
import {RINK,benchAt,BENCH_SIDE,STAND_FRONT,standFloor} from './rink.js';
import {HIT,speedFactor,injuryLoad,glassBroken,panelAt,netOff,breakStick,loseHelmet,onKnockdown,benchTarget} from './hits.js';
import {captureState,restoreState} from './prediction.js';

// Glass lives at Harbor Park; the default backyard rink has snowbanks instead (arenas.test.js).
// Line up the player for a hit on one opponent, driving toward +z or -z boards.
function lineUp(sim,{x=0,z=RINK.halfWidth-1.5,toward=1,speed=12,check=true}={}){
  const p=sim.player,opp=sim.bots.find(b=>b.team===1);
  sim.bots=[opp];
  p.pos=[x,0,z-toward];p.vel=[0,0,toward*speed];p.yaw=toward>0?0:Math.PI;
  opp.pos=[x,0,z];opp.vel=[0,0,0];opp.yaw=toward>0?Math.PI:0;
  sim.pucks=[{pos:[x+5,.1,0],vel:[0,0,0],owner:null,lock:1,life:0}];
  // Skip the post-faceoff grace so the hit lands right away.
  p.checkCooldown=p.recovery=opp.recovery=0;
  if(check)assert.equal(tryCheck(sim,p,1),true);
  return {p,opp};
}
const run=(sim,seconds,fn)=>{for(let i=0;i<Math.round(seconds/DT);i++){sim.step(DT,{});if(fn&&fn())return true}return false};

test('knockdowns leave an injury that slows the skater and wears off',()=>{
  const sim=new Simulation();const {opp}=lineUp(sim,{z:0,speed:9,check:false});
  resolveContacts(sim,DT);
  assert.ok(opp.ragdoll,'light hit should still knock the skater down');
  const light=opp.injury.severity;
  const sim2=new Simulation();const hard=lineUp(sim2,{z:0,speed:14});
  resolveContacts(sim2,DT);
  assert.ok(hard.opp.injury.severity>light,'a harder hit hurts more');
  assert.ok(speedFactor(hard.opp)<speedFactor(opp));
  // The slowdown waits for the ragdoll, then fades back to full speed.
  const during=injuryLoad(hard.opp);
  run(sim2,2.5);
  assert.ok(!hard.opp.ragdoll);
  assert.ok(injuryLoad(hard.opp)<during);
  run(sim2,7);
  assert.equal(injuryLoad(hard.opp),0);assert.equal(speedFactor(hard.opp),1);
});
test('an injured skater cannot reach full skating speed',()=>{
  const top=injured=>{
    const sim=new Simulation(),p=sim.player;sim.bots=[];p.pos=[-20,0,0];p.yaw=Math.PI/2;
    if(injured)p.injury={severity:1,time:6,dur:6,limp:true,seed:0};
    let best=0;
    for(let i=0;i<240;i++){sim.step(DT,{move:[0,0,1],viewYaw:Math.PI/2});best=Math.max(best,Math.hypot(p.vel[0],p.vel[2]))}
    return best;
  };
  const healthy=top(false),hurt=top(true);
  assert.ok(hurt<healthy*.8,`hurt ${hurt} vs healthy ${healthy}`);
});
test('the biggest hits can knock off a helmet and snap a stick',()=>{
  const sim=new Simulation();const {opp}=lineUp(sim,{z:0,speed:14});
  sim.random=()=>0;
  resolveContacts(sim,DT);
  assert.ok(opp.helmetOff);assert.ok(opp.stickBroken);
  const kinds=sim.chaos.props.map(q=>q.kind);
  assert.ok(kinds.includes('helmet')&&kinds.includes('blade')&&kinds.includes('shaft'));
  run(sim,1);
  for(const q of sim.chaos.props)assert.ok(q.pos.every(Number.isFinite)&&q.pos[1]>=.05);
  assert.deepEqual(sim.feed.map(e=>e.type).slice(0,3),['injury','helmet','stick']);
});
test('a charged hit into the side glass shatters a panel and sends the skater into the crowd',()=>{
  const sim=new Simulation('harbor');const {opp}=lineUp(sim,{x:-16});
  const side=1,index=panelAt(-16,RINK.halfWidth-1);
  resolveContacts(sim,DT);
  assert.ok(glassBroken(sim,side,index));assert.ok(opp.ragdoll.escape);
  assert.equal(sim.shatters.length,1);assert.ok(sim.chaos.hype>0);
  let peak=0;
  run(sim,4,()=>{peak=Math.max(peak,Math.abs(opp.pos[2]));return false});
  assert.ok(peak>RINK.halfWidth+1,'the skater lands beyond the boards');
  // Away from a match the skater climbs back on and the pane is replaced.
  assert.ok(run(sim,4,()=>!opp.outside&&!opp.ragdoll));
  assert.ok(Math.abs(opp.pos[2])<RINK.halfWidth);assert.equal(opp.pos[1],0);
  run(sim,3);
  assert.equal(glassBroken(sim,side,index),false);
});
test('a moderate hit at the boards knocks down without breaking glass',()=>{
  const sim=new Simulation();const {opp}=lineUp(sim,{x:-16,speed:8,check:false});
  resolveContacts(sim,DT);
  assert.ok(opp.ragdoll);assert.equal(sim.chaos.glass.length,0);assert.ok(!opp.ragdoll.escape);
});
test('glass in a match stops play, then the next faceoff brings everyone back',()=>{
  const sim=new Simulation('harbor');sim.startMatch();advanceMatch(sim,2);
  const m=sim.match;assert.equal(m.phase,'play');
  const {opp}=lineUp(sim,{x:14});
  resolveContacts(sim,DT);
  assert.equal(m.stop.reason,'glass');
  const clock=m.clock;
  assert.ok(run(sim,2.5,()=>m.phase==='stoppage'));
  assert.equal(opp.ragdoll,null,'the skater has landed when the whistle goes');
  assert.ok(opp.outside,'and is standing in the crowd');
  assert.ok(clock-m.clock<2.1,'the clock stops at the whistle');
  for(let i=0;i<400&&m.phase==='stoppage';i++)advanceMatch(sim,.02);
  assert.equal(m.phase,'faceoff');assert.equal(sim.chaos.glass.length,0);
  assert.equal(opp.outside,null);assert.equal(opp.ragdoll,null);assert.ok(Math.abs(opp.pos[2])<RINK.halfWidth);
});
test('a hit into the bench boards flips the skater onto the bench and they climb back on',()=>{
  const sim=new Simulation();
  const x=-7,z=-(RINK.halfWidth-1.5);
  assert.ok(benchAt(x,z-1));
  const {opp}=lineUp(sim,{x,z,toward:-1,speed:9,check:false});
  resolveContacts(sim,DT);
  assert.equal(opp.ragdoll?.escape?.kind,'bench');assert.equal(sim.chaos.glass.length,0);
  let onBench=false;
  assert.ok(run(sim,8,()=>{if(opp.outside)onBench=true;return onBench&&!opp.outside}));
  assert.ok(onBench);assert.ok(Math.abs(opp.pos[2])<RINK.halfWidth);
});
test('crashing into a goalie knocks the net off its pegs and scatters gear',()=>{
  const sim=new Simulation(),p=sim.player,g=sim.goalies[0];sim.bots=[];
  sim.pucks=[{pos:[0,.1,5],vel:[0,0,0],owner:null,lock:1,life:0}];
  p.pos=[g.pos[0]-2,0,0];p.vel=[11,0,0];p.yaw=Math.PI/2;
  assert.ok(run(sim,.5,()=>!!g.ragdoll));
  assert.ok(netOff(sim,g.goalDir));
  assert.deepEqual(sim.chaos.props.map(q=>q.kind).sort(),['blocker','glove','gstick','mask']);
  run(sim,1.2);
  const net=sim.chaos.nets.find(n=>n.dir===g.goalDir);
  assert.ok(Math.abs(net.offset[0])>.2&&Math.abs(net.tilt)>.05);
  // Outside a match the net goes back on after a few seconds.
  run(sim,4);
  assert.equal(netOff(sim,g.goalDir),false);assert.equal(g.ragdoll,null);
});
test('an open net does not count goals, and a goalie crash in a match is whistled with a penalty',()=>{
  const shot=off=>{
    const sim=new Simulation();sim.bots=[];
    if(off)sim.chaos.nets[1].off=true;
    sim.pucks=[{pos:[RINK.goal-1.5,.3,1],vel:[30,0,0],owner:null,lock:1,life:0,lastTouch:'you'}];
    for(let i=0;i<30;i++)updatePucks(sim,DT);
    return sim.score;
  };
  assert.equal(shot(false),1);assert.equal(shot(true),0);
  const sim=new Simulation();sim.startMatch();advanceMatch(sim,2);
  const m=sim.match,p=sim.player,g=sim.goalies.find(k=>k.team===1);
  sim.bots=[];sim.pucks[0].owner=null;sim.pucks[0].pos=[0,.1,8];
  p.pos=[g.pos[0]-2,0,0];p.vel=[11,0,0];p.yaw=Math.PI/2;
  assert.ok(run(sim,2,()=>m.phase==='stoppage'));
  assert.equal(m.penalties.length,1);assert.equal(m.penalties[0].call,'Goaltender interference');
  assert.equal(m.penalties[0].player,'you');
  for(let i=0;i<400&&m.phase==='stoppage';i++)advanceMatch(sim,.02);
  assert.equal(m.phase,'faceoff');assert.equal(netOff(sim,1),false);assert.equal(g.ragdoll,null);
});
test('a skater pushed into the goalie by a hit draws no penalty',()=>{
  const sim=new Simulation();sim.startMatch();advanceMatch(sim,2);
  const m=sim.match,shaw=sim.bots.find(b=>b.team===1),g=sim.goalies.find(k=>k.team===0);
  sim.bots=[shaw];sim.player.pos=[0,0,9];sim.pucks[0].owner=null;sim.pucks[0].pos=[0,.1,-8];
  shaw.pos=[g.pos[0]+2.2,0,0];shaw.vel=[-7,0,0];
  knockDown(sim,shaw,[-3,1,0]);
  assert.ok(run(sim,2.5,()=>m.phase==='stoppage'));
  assert.equal((m.penalties||[]).length,0);
});
test('a full slapshot can snap the stick and the puck dribbles away',()=>{
  const sim=new Simulation(),p=sim.player;sim.bots=[];
  const puck=sim.pucks[0];puck.owner='you';puck.pos=sim.blade(p);
  sim.random=()=>0;
  assert.equal(sim.shoot(p,puck,[1,0,0],40,2),true);
  assert.ok(p.stickBroken);assert.ok(Math.hypot(...puck.vel)<16);
  const sim2=new Simulation(),q=sim2.player,puck2=sim2.pucks[0];
  puck2.owner='you';puck2.pos=sim2.blade(q);sim2.random=()=>0;
  sim2.shoot(q,puck2,[1,0,0],HIT.slapSnap-2,2);
  assert.ok(!q.stickBroken,'wrist shots never snap');
});
test('without a stick a skater cannot shoot or pick up the puck until a new one at the bench',()=>{
  const sim=new Simulation(),p=sim.player;sim.bots=[];
  breakStick(sim,p,[1,0,0]);
  p.pos=[0,0,0];p.vel=[0,0,0];p.yaw=0;
  sim.pucks=[{pos:[0,.1,3],vel:[0,0,-6],owner:null,lock:0,life:0}];
  run(sim,.8);
  assert.notEqual(sim.pucks[0].owner,'you');
  // Skate into the Harbor bench gate for a new stick.
  p.pos=benchTarget(p);p.vel=[0,0,0];
  sim.step(DT,{});
  assert.equal(p.stickBroken,false);assert.equal(sim.lastEvent,'New stick');
});
test('a bot with a broken stick heads to its own bench and comes back armed',()=>{
  const sim=new Simulation();sim.startMatch();advanceMatch(sim,2);
  const bot=sim.bots.find(b=>b.id==='PARK');breakStick(sim,bot,[1,0,0]);
  let reached=false;
  for(let i=0;i<120*8&&!reached;i++){sim.step(DT,{});reached=!bot.stickBroken}
  assert.ok(reached);assert.equal(Math.sign(bot.pos[2]),BENCH_SIDE);
});
test('hit state survives a snapshot round trip',()=>{
  const sim=new Simulation('harbor');const {opp}=lineUp(sim,{x:-16});
  resolveContacts(sim,DT);loseHelmet(sim,sim.player,[0,0,1]);
  const state=captureState(sim);
  const copy=new Simulation('harbor');restoreState(copy,state);
  assert.equal(copy.chaos.glass.length,1);assert.ok(copy.player.helmetOff);
  assert.ok(copy.bots[0].ragdoll.escape);assert.equal(copy.feed.length,sim.feed.length);
  sim.step(DT,{});copy.step(DT,{});
  assert.deepEqual(copy.bots[0].pos,sim.bots[0].pos);
  assert.ok(opp);
});
test('glass and bench zones do not overlap',()=>{
  for(let x=-21;x<=21;x+=.5){
    const z=BENCH_SIDE*(RINK.halfWidth-.5);
    if(benchAt(x,z))assert.equal(panelAt(x,z),-1);
  }
  assert.equal(panelAt(25,RINK.halfWidth-1),-1,'no panels on the corner curves');
  assert.ok(typeof onKnockdown==='function');
});
test('hit visuals draw finite geometry: props, loose nets, fallen goalies, broken sticks and glass',async()=>{
  const {Batch}=await import('./geometry.js');
  const {drawSkater,drawRagdoll,drawProp}=await import('./actors.js');
  const {buildGlass,drawLooseNet}=await import('./arena.js');
  const {IceEffects}=await import('./effects.js');
  const finite=b=>{for(let i=0;i<b.used;i++)if(!Number.isFinite(b.buffer[i]))return false;return b.used>0};
  const sim=new Simulation(),p=sim.player,g=sim.goalies[0];
  p.stickBroken=true;p.helmetOff=true;p.injury={severity:1,time:3,dur:3,limp:true,seed:1};p.vel=[6,0,0];p.stride=1;
  const b=new Batch();
  drawSkater(b,p,1.2,true);
  knockDown(sim,p,[1,2,0]);drawRagdoll(b,p);
  g.ragdoll=(await import('./ragdoll.js')).createRagdoll(g,[2,1,0]);drawRagdoll(b,g);
  for(const kind of ['helmet','mask','glove','blocker','gstick','blade','shaft'])
    drawProp(b,{kind,pos:[0,.06,0],vel:[0,0,0],yaw:1,roll:.4,team:1});
  drawLooseNet(b,{dir:1,off:true,offset:[.8,0,.4],vel:[0,0,0],tilt:.5});
  sim.shatters=[{side:1,index:3,pos:[-14,2.1,12.9],dir:[0,0,1],power:14}];
  const fx=new IceEffects();fx.update(sim,1/60);assert.ok(fx.shards.length>30);fx.draw(b);
  assert.ok(finite(b));
  const whole=buildGlass(),broken=buildGlass([{side:1,index:3}]);
  assert.ok(broken.used<whole.used,'a broken pane leaves a gap in the glass');
});

test('through the glass in a match, the skater lands on a seat where the camera can see them',()=>{
  const sim=new Simulation('harbor');sim.startMatch();advanceMatch(sim,2);
  const {opp}=lineUp(sim,{x:6});
  resolveContacts(sim,DT);
  assert.ok(opp.ragdoll?.escape);
  // Before, the body dropped to ice level in the walkway behind the boards and only the name tag showed.
  assert.ok(run(sim,4,()=>!opp.ragdoll),'the skater comes to rest');
  assert.ok(Math.abs(opp.pos[2])>STAND_FRONT,'past the walkway, in the seats');
  assert.ok(opp.outside&&opp.pos[1]>.4,'standing on a seat, not under the stands');
  assert.equal(opp.pos[1],standFloor(Math.abs(opp.pos[2])));
});
test('the stands floor steps up row by row and is flat ice in the walkway',()=>{
  assert.equal(standFloor(RINK.halfWidth+1),0);
  let last=0;
  for(let row=0;row<4;row++){const h=standFloor(STAND_FRONT+row*1.5+.75);assert.ok(h>last);last=h}
  assert.equal(standFloor(40),standFloor(STAND_FRONT+4.6));
});

// ---------- fixes from the automated review of PR 3 ----------

test('an earlier whistle waits for a skater sent through the glass to land',()=>{
  const sim=new Simulation('harbor');sim.startMatch();advanceMatch(sim,2);
  const m=sim.match;const {opp}=lineUp(sim,{x:14});
  resolveContacts(sim,DT);
  assert.ok(opp.ragdoll?.escape);
  // As if a net had come off a moment earlier: its whistle is almost due.
  m.stop.delay=.1;
  let flying=0;
  assert.ok(run(sim,4,()=>{if(m.phase==='play'&&opp.ragdoll)flying+=DT;return m.phase==='stoppage'}));
  assert.ok(flying>.3,'play went on while the skater was in the air');
  assert.equal(opp.ragdoll,null);
});
test('two goalie crashes before one whistle both go on the penalty sheet',()=>{
  const sim=new Simulation();sim.startMatch();advanceMatch(sim,2);
  const m=sim.match,p=sim.player,ember=sim.bots.find(b=>b.team===1);
  const away=sim.goalies.find(g=>g.team===1),home=sim.goalies.find(g=>g.team===0);
  sim.bots=[ember];sim.pucks[0].owner=null;sim.pucks[0].pos=[0,.1,8];
  ember.pos=[0,0,-8];ember.stun=3;
  p.pos=[away.pos[0]-2,0,0];p.vel=[11,0,0];p.yaw=Math.PI/2;
  assert.ok(run(sim,1,()=>netOff(sim,1)));
  assert.equal(m.phase,'play');assert.ok(m.stop);
  // Before that whistle, an Ember skater runs the other goalie.
  ember.pos=[home.pos[0]+.9,0,0];ember.vel=[-11,0,0];ember.yaw=-Math.PI/2;
  assert.ok(run(sim,2.5,()=>m.phase==='stoppage'));
  assert.ok(netOff(sim,-1));
  assert.deepEqual(m.penalties.map(q=>q.player).sort(),[ember.id,'you'].sort());
});
test('a goalie crash during a glass stoppage delay still draws its penalty',()=>{
  const sim=new Simulation();sim.startMatch();advanceMatch(sim,2);
  const m=sim.match,p=sim.player,g=sim.goalies.find(k=>k.team===1);
  sim.bots=[];sim.pucks[0].owner=null;sim.pucks[0].pos=[0,.1,8];
  m.stop={reason:'glass',delay:1.8};
  p.pos=[g.pos[0]-2,0,0];p.vel=[11,0,0];p.yaw=Math.PI/2;
  assert.ok(run(sim,2.5,()=>m.phase==='stoppage'));
  assert.equal(m.stop.reason,'glass');
  assert.equal(m.penalties.length,1);assert.equal(m.penalties[0].player,'you');
});
test('crashing the goalie on a shootout attempt ends it with no goal',()=>{
  const sim=new Simulation();sim.startMatch();
  const m=sim.match;
  m.phase='shootout';m.shootout={attempts:[0,0],goals:[0,0],team:0,active:false};m.timer=0;
  advanceMatch(sim,DT);
  assert.equal(m.phase,'attempt');
  const p=sim.player,g=sim.goalies.find(k=>k.team===1);
  p.pos=[g.pos[0]-2,0,0];p.vel=[11,0,0];p.yaw=Math.PI/2;
  assert.ok(run(sim,1,()=>m.phase!=='attempt'));
  assert.deepEqual(m.shootout.attempts,[1,0]);assert.deepEqual(m.shootout.goals,[0,0]);
  assert.ok(m.timer>0&&m.phase==='shootout','on to the next shooter');
});
test('restoring a snapshot drops queued glass effects and survives a snapshot with no arena state',()=>{
  const sim=new Simulation('harbor');const before=captureState(sim);
  lineUp(sim,{x:-16});resolveContacts(sim,DT);
  assert.equal(sim.shatters.length,1);
  restoreState(sim,before);
  assert.equal(sim.shatters.length,0,'the rolled-back hit shows no shards');
  assert.equal(sim.chaos.glass.length,0);
  const old=captureState(sim);delete old.chaos;
  sim.feed.push({type:'stick',who:'you',t:0});old.feed=sim.feed;
  restoreState(sim,old);
  assert.deepEqual(sim.chaos.glass,[]);assert.equal(sim.chaos.nets.length,2);
  assert.equal(sim.feed.length,1,'the restored feed is kept');
  sim.step(DT,{});
});
