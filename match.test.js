import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation,DT} from './simulation.js';
import {advanceMatch,recordMatchGoal,finishShootoutAttempt,updateMatchBots} from './match.js';
import {updatePucks} from './puck.js';
import {RINK} from './rink.js';

test('match starts with two full teams, faceoff and one puck',()=>{
  const sim=new Simulation();sim.startMatch();
  assert.equal(sim.skaters.filter(s=>s.team===0).length,3);
  assert.equal(sim.skaters.filter(s=>s.team===1).length,3);
  assert.equal(sim.goalies.length,2);assert.equal(sim.pucks.length,1);
  assert.equal(advanceMatch(sim,2),true);assert.equal(sim.match.phase,'play');
  sim.startMode('free');assert.equal(sim.bots.length,4);assert.equal(sim.match,null);
});
test('a puck crossing the net scores for either team and resets at center',()=>{
  const sim=new Simulation();sim.startMatch();advanceMatch(sim,2);sim.goalies=[];
  sim.pucks=[{pos:[RINK.goal-.15,1,0],vel:[30,0,0],owner:null,lock:1,life:0,lastTouch:'MORGAN'}];
  updatePucks(sim,DT);
  assert.deepEqual(sim.match.score,[1,0]);assert.equal(sim.match.phase,'goal');
  sim.goalies=[];advanceMatch(sim,3);assert.equal(sim.match.phase,'faceoff');
  assert.equal(sim.pucks[0].pos[0],0);
  advanceMatch(sim,2);recordMatchGoal(sim,-1,'PARK');
  assert.deepEqual(sim.match.score,[1,1]);
});
test('periods, overtime and shootout finish in order',()=>{
  const sim=new Simulation();sim.startMatch();const m=sim.match;
  advanceMatch(sim,2);
  for(let period=1;period<=3;period++){
    assert.equal(m.period,period);advanceMatch(sim,180);
    assert.equal(m.phase,'intermission');advanceMatch(sim,5);advanceMatch(sim,2);
  }
  assert.equal(m.period,4);assert.equal(m.phase,'play');
  advanceMatch(sim,60);assert.equal(m.phase,'shootout');
  for(let i=0;i<6&&m.phase!=='final';i++){
    advanceMatch(sim,2);assert.equal(m.phase,'attempt');
    finishShootoutAttempt(sim,m.shootout.team===0);
  }
  assert.equal(m.phase,'final');assert.equal(m.winner,0);
});
test('sudden death ends on the next goal',()=>{
  const sim=new Simulation();sim.startMatch();Object.assign(sim.match,{phase:'play',period:4,clock:40});
  recordMatchGoal(sim,1,'you');advanceMatch(sim,3);
  assert.equal(sim.match.phase,'final');assert.equal(sim.match.winner,0);
});
test('match bots shoot and the live simulation stays finite',()=>{
  const sim=new Simulation();sim.startMatch();advanceMatch(sim,2);
  const bot=sim.bots.find(b=>b.team===1);bot.pos=[-RINK.goal+8,0,0];bot.aiHold=1;
  sim.pucks[0].owner=bot.id;updateMatchBots(sim,DT);
  assert.equal(sim.pucks[0].owner,null);
  for(let i=0;i<1200;i++)sim.step(DT,{});
  for(const s of sim.skaters)assert.ok([...s.pos,...s.vel].every(Number.isFinite));
  const snapshot=sim.snapshot(),copy=new Simulation();copy.restore(snapshot);
  assert.deepEqual(copy.match,sim.match);
});
