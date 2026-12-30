import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation,DT} from './simulation.js';
import {resolveContacts} from './ragdoll.js';
import {tryCheck} from './puck.js';
import {RINK} from './rink.js';
import {FIGHT,AI,MOVES,DODGE,fights,noteBigHit,rival,challenge,answer,startFight,act,knockout,boutFor,fightPrompt,updateFights} from './fights.js';
import {PENALTY,BOX_SIDE,boxDoor,boxSeat,strength,faceoffCenter,takesDraw,callPenalty as callPenaltyFor} from './penalties.js';
import {captureState,restoreState} from './prediction.js';
import {highlightFor} from './replay.js';

const run=(sim,seconds,input={},stop)=>{
  for(let i=0;i<Math.round(seconds/DT);i++){sim.step(DT,typeof input==='function'?input(i):input);if(stop?.())return true}
  return false;
};
// A match in live play with the faceoff skipped.
function liveMatch(){
  const sim=new Simulation();sim.startMatch();
  sim.match.phase='play';sim.match.timer=0;
  for(const s of sim.skaters)s.recovery=s.checkCooldown=0;
  return sim;
}
const bot=(sim,id)=>sim.skaters.find(s=>s.id===id);
// Two skaters standing face to face away from everyone, ready to go.
function faceOff(sim,a,b,x=-14){
  a.pos=[x,0,2];b.pos=[x+1.2,0,2];a.vel=[0,0,0];b.vel=[0,0,0];
  let k=0;for(const s of sim.skaters)if(s!==a&&s!==b&&s.pos[0]<x+6&&s.pos[0]>x-6)s.pos=[x+16,0,-6+1.4*k++];
}

test('a big hit starts a grudge that either skater can turn into a challenge',()=>{
  const sim=liveMatch(),p=sim.player,shaw=bot(sim,'SHAW');
  // A light bump is no grudge.
  assert.equal(noteBigHit(sim,shaw,p,5),null);
  assert.ok(noteBigHit(sim,shaw,p,FIGHT.bigHit+1));
  faceOff(sim,p,shaw);
  assert.equal(rival(sim,p),shaw);assert.equal(rival(sim,shaw),p);
  assert.equal(fightPrompt(sim).kind,'offer');
  // Teammates never fight.
  assert.equal(noteBigHit(sim,bot(sim,'MORGAN'),p,12),null);
  // Out of range, no rival.
  shaw.pos=[p.pos[0]+FIGHT.reach+1,0,2];
  assert.equal(rival(sim,p),null);
});
test('a real knockdown hit records a grudge through the contact solver',()=>{
  const sim=liveMatch(),p=sim.player,opp=bot(sim,'PARK');
  sim.bots=[opp];
  p.pos=[0,0,-1];p.vel=[0,0,13];p.yaw=0;opp.pos=[0,0,0];opp.vel=[0,0,0];opp.yaw=Math.PI;
  p.recovery=opp.recovery=p.checkCooldown=0;
  assert.ok(tryCheck(sim,p,1));
  resolveContacts(sim,DT);
  assert.ok(opp.ragdoll);
  assert.ok(fights(sim).grudges.some(g=>g.hitter==='you'&&g.victim==='PARK'));
});
test('pressing fight challenges your rival, and the computer answers',()=>{
  const sim=liveMatch(),p=sim.player,shaw=bot(sim,'SHAW');
  noteBigHit(sim,shaw,p,10);faceOff(sim,p,shaw);
  sim.random=()=>.1;// accepts
  updateFights(sim,DT,{fight:true},true);
  assert.equal(fights(sim).challenge.from,'you');
  assert.equal(fightPrompt(sim).kind,'outgoing');
  run(sim,FIGHT.answer,{});
  assert.ok(p.fight&&shaw.fight,'the fight is on');
  assert.equal(p.fight.with,'SHAW');
  assert.ok(sim.feed.some(e=>e.type==='fight'));
  assert.ok(sim.chaos.props.some(q=>q.kind==='mitt'),'gloves hit the ice');
});
test('declining a challenge costs a 10-second minor in the box',()=>{
  const sim=liveMatch(),p=sim.player,shaw=bot(sim,'SHAW');
  noteBigHit(sim,p,shaw,10);faceOff(sim,p,shaw);
  assert.ok(challenge(sim,shaw,p));
  assert.equal(fightPrompt(sim).kind,'incoming');
  // You let the timer run out.
  run(sim,FIGHT.answer+.1,{});
  assert.equal(p.fight,null);
  assert.ok(p.boxed,'off to the box');
  assert.equal(p.boxed.total,PENALTY.minor);assert.equal(p.boxed.call,'Declined a fight');
  assert.deepEqual(strength(sim),[2,3]);
  assert.ok(sim.match.penalties.some(e=>e.player==='you'&&e.seconds===10));
  // You skate to the door, sit for the time and come back on.
  assert.ok(run(sim,8,{},()=>p.boxed?.phase==='seated'));
  assert.ok(Math.abs(p.pos[2])>RINK.halfWidth,'seated behind the boards');
  assert.ok(Math.sign(p.pos[2])===BOX_SIDE);
  assert.ok(run(sim,PENALTY.minor+.5,{},()=>!p.boxed));
  assert.ok(Math.abs(p.pos[2]-boxDoor(0)[2])<1,'back on the ice at the door');
  assert.ok(sim.feed.some(e=>e.type==='box-out'&&e.who==='you'));
});
test('pressing fight accepts an incoming challenge',()=>{
  const sim=liveMatch(),p=sim.player,shaw=bot(sim,'SHAW');
  noteBigHit(sim,p,shaw,10);faceOff(sim,p,shaw);
  challenge(sim,shaw,p);
  run(sim,.5,{});
  sim.step(DT,{fight:true});
  assert.ok(p.fight&&shaw.fight);
});
test('a computer skater who declines your challenge goes to the box',()=>{
  const sim=liveMatch(),p=sim.player,shaw=bot(sim,'SHAW');
  noteBigHit(sim,shaw,p,10);faceOff(sim,p,shaw);
  challenge(sim,p,shaw);
  sim.random=()=>.95;// declines
  run(sim,FIGHT.answer,{});
  assert.equal(p.fight,null);assert.ok(shaw.boxed);assert.equal(shaw.boxed.total,PENALTY.minor);
});
test('jabs, haymakers and grabs wear down balance until a knockout',()=>{
  const sim=liveMatch(),p=sim.player,shaw=bot(sim,'SHAW');
  faceOff(sim,p,shaw);startFight(sim,p,shaw);
  // Keep the computer fighter still so the numbers are clean.
  shaw.fight.think=99;shaw.fight.dodgeCd=999;
  run(sim,.6,{});
  const before=shaw.fight.balance;
  assert.ok(act(sim,p,'jab'));
  run(sim,MOVES.jab.dur+.05,{});
  const jab=before-shaw.fight.balance;
  assert.ok(jab>.05&&jab<.1,'a jab takes a bite: '+jab);
  p.fight.wind=1;
  const mid=shaw.fight.balance;
  assert.ok(act(sim,p,'haymaker',1));
  run(sim,MOVES.haymaker.dur+.05,{});
  const hay=mid-shaw.fight.balance;
  assert.ok(hay>jab*3,'a full haymaker hits much harder: '+hay);
  // A grab makes the next punch land harder.
  p.fight.wind=1;run(sim,.3,{});
  assert.ok(act(sim,p,'grab'));
  assert.equal(shaw.fight.grabbedBy,'you');
  const g0=shaw.fight.balance;
  act(sim,p,'jab');run(sim,MOVES.jab.dur+.02,{});
  assert.ok(g0-shaw.fight.balance>jab*1.2,'a grabbed fighter takes more');
  // Finish it with haymakers.
  let rounds=0;
  while(shaw.fight&&rounds++<20){p.fight.wind=1;act(sim,p,'haymaker',1);run(sim,MOVES.haymaker.dur+.05,{})}
  assert.equal(shaw.fight,null);assert.equal(p.fight,null);
  assert.ok(shaw.ragdoll,'the loser goes down');
  const ko=sim.feed.find(e=>e.type==='knockout');
  assert.equal(ko.who,'SHAW');assert.equal(ko.by,'you');
  // The winner goes back right away; the loser sits 30 seconds once he's up.
  assert.ok(!p.boxed);
  assert.equal(shaw.boxed.total,PENALTY.fightLoser);
  assert.ok(run(sim,12,{},()=>shaw.boxed?.phase==='seated'));
  // Box time only runs in live play, so a goal or whistle along the way stretches it.
  assert.ok(run(sim,PENALTY.fightLoser+20,{},()=>!shaw.boxed));
});
test('a dodge makes a punch miss and slows the fight, not the rink',()=>{
  const sim=liveMatch(),p=sim.player,shaw=bot(sim,'SHAW');
  faceOff(sim,p,shaw);startFight(sim,p,shaw);
  shaw.fight.think=99;shaw.fight.dodgeCd=99;run(sim,.6,{});
  assert.ok(act(sim,shaw,'haymaker',1));
  run(sim,MOVES.haymaker.impact-DODGE.window+.12,{});
  assert.ok(act(sim,p,'dodge'));
  const balance=p.fight.balance,clock=sim.match.clock,bout=boutFor(sim,p);
  run(sim,.3,{});
  assert.equal(p.fight.balance,balance,'the haymaker whiffed');
  assert.ok(bout.slow>0,'slow motion for both fighters');
  assert.ok(fightPrompt(sim).slow);
  assert.ok(sim.feed.some(e=>e.type==='dodge'&&e.who==='you'));
  // The fight runs at about a third of the speed while the match clock keeps real time.
  const t0=bout.t,c0=sim.match.clock;
  run(sim,.3,{});
  assert.ok(bout.t-t0<.3*.5,'fight time slows down');
  assert.ok(Math.abs((c0-sim.match.clock)-.3)<.02,'the rink does not');
  assert.ok(clock>sim.match.clock);
});
test('two computer skaters fight it out with no help, and play goes on around them',()=>{
  const sim=liveMatch(),park=bot(sim,'PARK'),rivera=bot(sim,'RIVERA');
  faceOff(sim,rivera,park,10);
  startFight(sim,rivera,park);
  const clock=sim.match.clock;
  assert.ok(run(sim,FIGHT.cap+4,{},()=>!rivera.fight));
  assert.ok(sim.match.clock<clock,'the clock kept running');
  const ko=sim.feed.find(e=>e.type==='knockout');
  assert.ok(ko&&['PARK','RIVERA'].includes(ko.who));
  const loser=bot(sim,ko.who);
  assert.ok(loser.boxed);
});
test('fights go on through a stoppage, and faceoffs skip fighters and boxed skaters',()=>{
  const sim=liveMatch(),p=sim.player,shaw=bot(sim,'SHAW'),vale=bot(sim,'VALE');
  faceOff(sim,p,shaw,-14);startFight(sim,p,shaw);
  shaw.fight.think=99;shaw.fight.dodgeCd=999;run(sim,.5,{});
  sim.match.phase='stoppage';sim.match.timer=.2;
  const where=[...p.pos];
  run(sim,.5,{});
  assert.equal(sim.match.phase,'faceoff');
  assert.ok(p.fight&&shaw.fight,'still fighting');
  assert.ok(Math.hypot(p.pos[0]-where[0],p.pos[2]-where[2])<1,'fighters stay put');
  // A teammate takes the draw for you, and Ember's next skater for Shaw.
  assert.equal(faceoffCenter(sim,0).id,'MORGAN');assert.equal(faceoffCenter(sim,1).id,'PARK');
  assert.ok(Math.abs(bot(sim,'MORGAN').pos[0]+1.29)<.01);
  // Punches still land while play is stopped.
  const b=shaw.fight.balance;act(sim,p,'jab');run(sim,.4,{});
  assert.ok(shaw.fight.balance<b);
  assert.ok(vale);
});
test('goaltender interference sends the skater to the box at the stoppage',()=>{
  const sim=liveMatch(),p=sim.player;
  sim.match.stop={reason:'net',delay:0,penalty:{team:0,player:'you',call:'Goaltender interference'}};
  run(sim,.1,{});
  assert.equal(sim.match.phase,'stoppage');
  assert.ok(p.boxed);assert.equal(p.boxed.phase,'seated');assert.equal(p.boxed.total,PENALTY.interference);
  // The box clock waits for live play.
  const left=p.boxed.time;run(sim,2.5,{});
  assert.equal(p.boxed.time,left);
  assert.ok(run(sim,4,{},()=>sim.match.phase==='play'));
  run(sim,1,{});
  assert.ok(p.boxed.time<left);
  assert.ok(p.pos[0]===boxSeat(0,p.boxed.slot)[0]);
});
test('the penalty box empties for a shootout and a new match',()=>{
  const sim=liveMatch(),p=sim.player;
  p.boxed={phase:'seated',time:20,total:30,call:'Fighting',slot:0};
  sim.match.phase='shootout';sim.match.shootout={attempts:[0,0],goals:[0,0],team:0,active:false};sim.match.timer=1;
  sim.step(DT,{});
  assert.equal(p.boxed,null);
  p.boxed={phase:'seated',time:20,total:30,call:'Fighting',slot:0};
  sim.startMatch();
  assert.equal(p.boxed,null);assert.equal(fights(sim).bouts.length,0);
});
test('outside a match, fights still happen but nobody goes to the box',()=>{
  const sim=new Simulation();sim.startMode('free');
  const p=sim.player,park=bot(sim,'PARK');
  faceOff(sim,p,park,-14);startFight(sim,p,park);
  park.fight.think=99;park.fight.dodgeCd=999;run(sim,.5,{});
  let n=0;while(park.fight&&n++<20){p.fight.wind=1;act(sim,p,'haymaker',1);run(sim,MOVES.haymaker.dur+.05,{})}
  assert.equal(park.fight,null);assert.ok(!park.boxed);
  assert.ok(sim.feed.some(e=>e.type==='penalty'&&e.boxed===false));
});
test('the fight cap knocks down whoever is worse off',()=>{
  const sim=liveMatch(),p=sim.player,shaw=bot(sim,'SHAW');
  faceOff(sim,p,shaw);startFight(sim,p,shaw);
  shaw.fight.think=p.fight.think=999;
  shaw.fight.balance=.4;
  assert.ok(run(sim,FIGHT.cap+1,{},()=>!p.fight));
  // Other bouts can break out around this one during the 24 seconds (rivalries make that likelier).
  assert.equal(sim.feed.find(e=>e.type==='knockout'&&(e.who==='you'||e.by==='you')).who,'SHAW');
});
test('knockouts go up on the Jumbotron and fights survive a snapshot',()=>{
  const h=highlightFor({type:'knockout',who:'SHAW',by:'you',t:3});
  assert.equal(h.label,'KNOCKOUT');assert.equal(h.kind,'fight');assert.ok(!h.full,'a Jumbotron replay, not full screen');
  assert.equal(highlightFor({type:'fight',who:'you',with:'SHAW'}).label,'GLOVES OFF');
  const sim=liveMatch(),p=sim.player,shaw=bot(sim,'SHAW');
  faceOff(sim,p,shaw);startFight(sim,p,shaw);run(sim,.3,{});
  const snap=captureState(sim);run(sim,1,{});
  restoreState(sim,snap);
  assert.equal(fights(sim).bouts.length,1);assert.ok(sim.player.fight);
});
test('fighters and boxed skaters are out of play: no puck, no body contact',()=>{
  const sim=liveMatch(),p=sim.player,shaw=bot(sim,'SHAW'),morgan=bot(sim,'MORGAN');
  faceOff(sim,p,shaw);startFight(sim,p,shaw);run(sim,.5,{});
  sim.pucks=[{pos:[...p.pos],vel:[0,0,0],owner:null,lock:0,life:0}];
  sim.pucks[0].pos[1]=.1;
  run(sim,.2,{});
  assert.notEqual(sim.pucks[0].owner,'you');assert.notEqual(sim.pucks[0].owner,'SHAW');
  // A teammate skating hard through the fight doesn't knock anyone down.
  morgan.pos=[p.pos[0]-1.5,0,p.pos[2]];morgan.vel=[14,0,0];morgan.check=.3;morgan.checkPower=1;
  resolveContacts(sim,DT);
  assert.ok(!p.ragdoll&&!shaw.ragdoll);
});

// Fights playtest fixes.
test('the box clock starts with the call, so the skate over counts as time served',()=>{
  const sim=liveMatch(),p=sim.player;
  p.pos=[20,0,-BOX_SIDE*8];p.vel=[0,0,0];
  callPenaltyFor(sim,p,'Declined a fight',PENALTY.minor);
  assert.equal(p.boxed.phase,'going');
  let skated=0;run(sim,12,{},()=>{skated+=DT;return p.boxed?.phase==='seated'});
  assert.ok(skated>1,'a real skate over');
  assert.ok(Math.abs(p.boxed.time-(PENALTY.minor-skated))<.1,'time left '+p.boxed.time+' after '+skated);
  // Off the ice for the penalty's length, not the length plus the skate.
  let total=skated;run(sim,PENALTY.minor,{},()=>{total+=DT;return !p.boxed});
  assert.ok(!p.boxed&&Math.abs(total-PENALTY.minor)<.2,'off for '+total);
});
test('a grudge waits for both skaters to get up, and the offer reaches a skater who slid away',()=>{
  const sim=liveMatch(),p=sim.player,shaw=bot(sim,'SHAW');
  noteBigHit(sim,shaw,p,10);
  const g=fights(sim).grudges[0],until=g.until;
  shaw.ragdoll={points:[[0,0,0]]};
  updateFights(sim,1,{},true);
  assert.ok(Math.abs(g.until-(until+1))<1e-9,'the timer held while he was down');
  shaw.ragdoll=null;
  // Big hits slide the other skater about ten metres.
  p.pos=[-14,0,2];shaw.pos=[-14+9.5,0,2];
  assert.ok(FIGHT.reach>=10);
  assert.equal(rival(sim,p),shaw);
  assert.equal(fightPrompt(sim).kind,'offer');
});
// A player who jabs at a human pace and dodges most haymakers they see coming.
function playerFight(seed,smart){
  const sim=liveMatch(),p=sim.player,shaw=bot(sim,'SHAW');
  let s=seed>>>0;const rnd=()=>{s^=s<<13;s>>>=0;s^=s>>17;s^=s<<5;s>>>=0;return s/4294967296};
  let r2=seed*31+7>>>0;const me=()=>{r2^=r2<<13;r2>>>=0;r2^=r2>>17;r2^=r2<<5;r2>>>=0;return r2/4294967296};
  sim.random=rnd;faceOff(sim,p,shaw);startFight(sim,p,shaw);
  let t=0,next=.3,seen=null,react=0;
  while(p.fight&&t<40){
    const f=p.fight,m=shaw.fight?.move,b=boutFor(sim,p);
    if(f.grabbedBy){if(me()<.05)act(sim,p,'grab')}
    else{
      if(smart&&m&&m.kind==='haymaker'&&!m.done&&seen!==m){seen=m;react=me()<.7?.16+me()*.14:-1}
      if(react>0){react-=DT;if(react<=0)act(sim,p,'dodge')}
      if(smart&&b&&b.slow>0&&!f.move)act(sim,p,'haymaker',.6);
      else if(t>=next){next=t+.45+me()*.35;act(sim,p,'jab')}
    }
    sim.step(DT,{});t+=DT;
  }
  return sim.feed.find(e=>e.type==='knockout')?.by==='you';
}
test('computer fighters go a little easier on you: good timing wins most fights',()=>{
  let smart=0,jab=0;const N=24;
  for(let i=1;i<=N;i++){smart+=playerFight(i*7919,true);jab+=playerFight(i*7919,false)}
  assert.ok(smart/N>=.6,'dodging and punishing wins '+smart+'/'+N);
  assert.ok(jab/N>=.25&&jab/N<smart/N,'jabbing alone wins sometimes '+jab+'/'+N);
  // Standing there still loses, just not in a few seconds.
  const sim=liveMatch(),p=sim.player,shaw=bot(sim,'SHAW');
  faceOff(sim,p,shaw);startFight(sim,p,shaw);let t=0;
  while(p.fight&&t<40){sim.step(DT,{});t+=DT}
  assert.equal(sim.feed.find(e=>e.type==='knockout')?.who,'you');
  assert.ok(t>5,'idle lasts '+t.toFixed(1)+' s');
});
test('two computer skaters still fight each other at full strength',()=>{
  assert.ok(AI.full.haymaker>AI.vsYou.haymaker&&AI.full.dodgeHay>AI.vsYou.dodgeHay&&AI.full.breakFree>AI.vsYou.breakFree);
});
test("in the box at a faceoff, the draw is a teammate's",()=>{
  const sim=liveMatch(),p=sim.player;
  assert.equal(takesDraw(sim),true);
  p.boxed={phase:'seated',time:10,total:10,call:'Declined a fight',slot:0};
  assert.equal(takesDraw(sim),false);
});
