import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation,DT} from './simulation.js';
import {RINK} from './rink.js';
import {feed} from './hits.js';
import {RIVAL,rivalryLevel,embarrass,updateRivalries,topRival,huntTarget} from './rivalries.js';
import {FIGHT,fights,noteBigHit,updateFights,grudge,challenge} from './fights.js';
import {addHeat} from './heat.js';
import {updateMatchBots} from './match.js';
import {captureState,restoreState} from './prediction.js';

function liveMatch(){
  const sim=new Simulation();sim.startMatch();
  sim.match.phase='play';sim.match.timer=0;
  for(const s of sim.skaters)s.recovery=s.checkCooldown=0;
  return sim;
}
const bot=(sim,id)=>sim.skaters.find(s=>s.id===id);

test('scoring on a bot and laying it out makes it a rival',()=>{
  const sim=liveMatch(),p=sim.player,park=bot(sim,'PARK');
  // PARK is the defender nearest Ember's net when you score.
  park.pos=[RINK.goal-3,0,1];for(const s of sim.skaters)if(s.team===1&&s!==park)s.pos=[0,0,0];
  feed(sim,'goal',{who:'you',dir:1});updateRivalries(sim,DT);
  assert.ok(Math.abs(rivalryLevel(sim,park,p)-RIVAL.goal)<.01);
  // A big hit tips it over: PARK has a score to settle.
  feed(sim,'injury',{who:'PARK',by:'you',power:RIVAL.bigHitPower+1});updateRivalries(sim,DT);
  assert.ok(rivalryLevel(sim,park,p)>=RIVAL.rival);
  assert.ok(sim.feed.some(e=>e.type==='rivalry'&&e.who==='PARK'&&e.target==='you'));
  assert.equal(topRival(sim,park).target,p);
  // Teammates and you don't hold grudges; goalies aren't rivals.
  assert.equal(embarrass(sim,bot(sim,'MORGAN'),p,2),0);
  assert.equal(embarrass(sim,p,park,2),0);
  assert.equal(embarrass(sim,park,sim.goalies[1],2),0);
});
test('going through the glass and losing a fight make it worse; revenge settles it',()=>{
  const sim=liveMatch(),p=sim.player,shaw=bot(sim,'SHAW');
  feed(sim,'injury',{who:'SHAW',by:'you',power:12});feed(sim,'glass',{who:'SHAW'});updateRivalries(sim,DT);
  assert.ok(Math.abs(rivalryLevel(sim,shaw,p)-(RIVAL.bigHit+RIVAL.launch))<.01);
  // The backyard's snowbank counts as going over the boards too.
  const park=bot(sim,'PARK');feed(sim,'injury',{who:'PARK',by:'you',power:12});feed(sim,'snowbank',{who:'PARK'});updateRivalries(sim,DT);
  assert.ok(Math.abs(rivalryLevel(sim,park,p)-(RIVAL.bigHit+RIVAL.launch))<.01);
  feed(sim,'knockout',{who:'SHAW',by:'you'});updateRivalries(sim,DT);
  assert.ok(rivalryLevel(sim,shaw,p)>RIVAL.bigHit+RIVAL.launch);
  assert.ok(rivalryLevel(sim,shaw,p)<=RIVAL.max);
  // SHAW knocks you out: settled.
  feed(sim,'knockout',{who:'you',by:'SHAW'});updateRivalries(sim,DT);
  assert.equal(rivalryLevel(sim,shaw,p),0);
});
test('grudges fade over time',()=>{
  const sim=liveMatch(),p=sim.player,shaw=bot(sim,'SHAW');
  embarrass(sim,shaw,p,1);
  for(let i=0;i<Math.round(30/DT);i++)updateRivalries(sim,DT);
  assert.ok(rivalryLevel(sim,shaw,p)<.6&&rivalryLevel(sim,shaw,p)>.4);
  for(let i=0;i<Math.round(40/DT);i++)updateRivalries(sim,DT);
  assert.equal(rivalryLevel(sim,shaw,p),0);
});
test('a rival drops the gloves more often after a big hit',()=>{
  // The same big hit 400 times: count how often SHAW challenges with and without a grudge.
  const count=level=>{
    let n=0;
    for(let k=0;k<400;k++){
      const sim=liveMatch(),p=sim.player,shaw=bot(sim,'SHAW');sim.rng=(k*2654435761)>>>0||1;
      p.pos=[-14,0,2];shaw.pos=[-12.6,0,2];
      if(level)embarrass(sim,shaw,p,level);
      assert.equal(grudge(sim,shaw,p),level);
      const g=noteBigHit(sim,shaw,p,FIGHT.bigHit+1);g.wait=0;
      updateFights(sim,DT,{},true);
      if(fights(sim).challenge?.from==='SHAW')n++;
    }
    return n/400;
  };
  const plain=count(0),rival=count(3);
  assert.ok(Math.abs(plain-.32)<.07,'about a third without a grudge: '+plain);
  assert.ok(rival>plain+.3,'much more often with one: '+rival);
});
test('a rival calls you out when you skate close, then waits a while',()=>{
  const sim=liveMatch(),p=sim.player,shaw=bot(sim,'SHAW');
  embarrass(sim,shaw,p,RIVAL.max);
  p.pos=[-14,0,2];shaw.pos=[-11,0,2];
  let called=false;
  for(let i=0;i<Math.round(30/DT)&&!called;i++){
    p.pos=[-14,0,2];shaw.pos=[-11,0,2];shaw.vel=[0,0,0];
    updateRivalries(sim,DT);
    called=fights(sim).challenge?.from==='SHAW'&&fights(sim).challenge.to==='you';
  }
  assert.ok(called,'SHAW challenged you');
  assert.ok(sim.feed.some(e=>e.type==='call-out'&&e.who==='SHAW'));
  // Far away, no call-out.
  const far=liveMatch();embarrass(far,bot(far,'SHAW'),far.player,RIVAL.max);
  far.player.pos=[-20,0,0];bot(far,'SHAW').pos=[20,0,0];
  for(let i=0;i<Math.round(20/DT);i++)updateRivalries(far,DT);
  assert.equal(fights(far).challenge,null);
});
test('a seething rival hunts you down for a hit',()=>{
  const sim=liveMatch(),p=sim.player,shaw=bot(sim,'SHAW');
  embarrass(sim,shaw,p,RIVAL.hunt);
  // The puck is far away with Ember's other skaters, so SHAW has no puck duty.
  const puck=sim.pucks[0];puck.pos=[18,.1,-6];puck.owner=null;puck.vel=[0,0,0];
  for(const s of sim.skaters)if(s.team===1&&s!==shaw)s.pos=[17,0,-6];
  p.pos=[-6,0,4];shaw.pos=[-1,0,4];shaw.vel=[0,0,0];
  assert.equal(huntTarget(sim,shaw),p);
  const start=Math.hypot(shaw.pos[0]-p.pos[0],shaw.pos[2]-p.pos[2]);
  for(let i=0;i<60;i++){p.pos=[-6,0,4];updateMatchBots(sim,DT)}
  assert.ok(Math.hypot(shaw.pos[0]-p.pos[0],shaw.pos[2]-p.pos[2])<start-1,'SHAW closed in');
});
test('rivalries survive a snapshot and reset with a new match',()=>{
  const sim=liveMatch(),p=sim.player,shaw=bot(sim,'SHAW');
  embarrass(sim,shaw,p,2.5);
  const copy=new Simulation();restoreState(copy,captureState(sim));
  assert.equal(rivalryLevel(copy,'SHAW','you'),2.5);
  sim.startMatch();assert.equal(rivalryLevel(sim,'SHAW','you'),0);
});
test('one big hit into the snowbank is a grudge, not yet a rival; a second one is',()=>{
  const sim=liveMatch(),p=sim.player,park=bot(sim,'PARK');
  const snowbank=()=>{feed(sim,'injury',{who:'PARK',by:'you',power:12});feed(sim,'snowbank',{who:'PARK'});updateRivalries(sim,DT)};
  snowbank();
  assert.ok(rivalryLevel(sim,park,p)>0&&rivalryLevel(sim,park,p)<RIVAL.rival,'one hit: '+rivalryLevel(sim,park,p));
  assert.ok(!sim.feed.some(e=>e.type==='rivalry'),'no rival yet');
  snowbank();
  assert.ok(rivalryLevel(sim,park,p)>=RIVAL.rival,'two hits: '+rivalryLevel(sim,park,p));
});
test('a skater who just caught fire gets a few seconds before anyone challenges them',()=>{
  const sim=liveMatch(),p=sim.player,shaw=bot(sim,'SHAW');
  embarrass(sim,shaw,p,RIVAL.max);
  p.pos=[-14,0,2];shaw.pos=[-11,0,2];
  addHeat(sim,p,1);assert.ok(p.fire>0);
  assert.equal(challenge(sim,shaw,p),false,'no challenge the moment you light up');
  // Call-outs and a big-hit grudge both wait out the grace period.
  const g=noteBigHit(sim,shaw,p,FIGHT.bigHit+1);g.wait=0;
  const hold=()=>{p.pos=[-14,0,2];shaw.pos=[-11,0,2];shaw.vel=p.vel=[0,0,0]};
  for(let i=0;i<Math.round((FIGHT.fireGrace-.2)/DT);i++){hold();updateRivalries(sim,DT);updateFights(sim,DT,{},true);sim.time+=DT}
  assert.equal(fights(sim).challenge,null,'nobody challenged during the grace period');
  assert.equal(g.rolled,false,'the grudge roll waited instead of being spent');
  // You can still start one yourself.
  assert.equal(challenge(sim,p,shaw),true);
});
