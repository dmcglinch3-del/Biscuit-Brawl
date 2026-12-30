import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation,DT} from './simulation.js';
import {advanceMatch,recordMatchGoal} from './match.js';
import {RINK} from './rink.js';
import {CHAOS_OT,wantedPucks,chaosOvertime,updateOvertime} from './overtime.js';
import {updatePucks} from './puck.js';

const run=(sim,seconds,input={})=>{for(let i=0;i<Math.round(seconds/DT);i++)sim.step(DT,input)};
function overtime(options){
  const sim=new Simulation();sim.startMatch(options);
  Object.assign(sim.match,{phase:'play',period:4,clock:60,timer:0});
  return sim;
}

test('chaos overtime is on by default and can be switched off',()=>{
  assert.equal(new Simulation().match,null);
  const on=overtime();assert.equal(on.match.chaosOT,true);assert.ok(chaosOvertime(on));
  const off=overtime({chaosOT:false});assert.equal(off.match.chaosOT,false);
  run(off,30);assert.equal(off.pucks.length,1,'classic overtime keeps one puck');
  // Regulation never drops pucks.
  const reg=new Simulation();reg.startMatch();Object.assign(reg.match,{phase:'play',timer:0});
  run(reg,25);assert.equal(reg.pucks.length,1);
});
test('extra pucks drop in as overtime goes on, up to the cap',()=>{
  assert.equal(wantedPucks(0),1);assert.equal(wantedPucks(CHAOS_OT.every),2);
  assert.equal(wantedPucks(999),CHAOS_OT.max);
  const sim=overtime();
  for(let i=0;i<Math.round((CHAOS_OT.every-.2)/DT);i++)updateOvertime(sim,DT);
  assert.equal(sim.pucks.length,1);
  for(let i=0;i<Math.round(.4/DT);i++)updateOvertime(sim,DT);
  assert.equal(sim.pucks.length,2);
  const dropped=sim.pucks[1];
  assert.ok(dropped.pos[1]>3,'falls in from above');assert.equal(dropped.owner,null);
  assert.ok(Math.abs(dropped.pos[0])<RINK.goal-8,'drops away from the nets');
  assert.ok(sim.feed.some(e=>e.type==='puck-drop'&&e.count===2));
  for(let i=0;i<Math.round(200/DT);i++)updateOvertime(sim,DT);
  assert.equal(sim.pucks.length,CHAOS_OT.max);
});
test('a live chaos overtime runs with several pucks and the first goal wins',()=>{
  const sim=overtime();
  run(sim,CHAOS_OT.every*2+2);
  if(sim.match.phase==='play')assert.ok(sim.pucks.length>=3,'pucks: '+sim.pucks.length);
  for(const q of sim.pucks)assert.ok([...q.pos,...q.vel].every(Number.isFinite));
  // A goal with any puck ends it; a second puck crossing after the horn counts for nothing.
  const fresh=overtime();fresh.goalies=[];
  fresh.pucks=[{pos:[0,.1,0],vel:[0,0,0],owner:null,lock:1,life:0,lastTouch:null},
    {pos:[RINK.goal-.15,1,0],vel:[30,0,0],owner:null,lock:1,life:0,lastTouch:'MORGAN'},
    {pos:[-RINK.goal+.15,1,0],vel:[-30,0,0],owner:null,lock:1,life:0,lastTouch:'PARK'}];
  updatePucks(fresh,DT);
  assert.deepEqual(fresh.match.score,[1,0]);
  assert.equal(fresh.feed.filter(e=>e.type==='goal').length,1);
  advanceMatch(fresh,3);assert.equal(fresh.match.phase,'final');assert.equal(fresh.match.winner,0);
});
test('after a stoppage the dropped pucks come back',()=>{
  const sim=overtime();
  for(let i=0;i<Math.round(21/DT);i++)updateOvertime(sim,DT);
  assert.equal(sim.pucks.length,3);
  sim.match.stop={reason:'net',delay:0};advanceMatch(sim,DT);assert.equal(sim.match.phase,'stoppage');
  advanceMatch(sim,3);advanceMatch(sim,2);assert.equal(sim.match.phase,'play');
  assert.equal(sim.pucks.length,1,'one puck for the faceoff');
  for(let i=0;i<Math.round(3/DT);i++)updateOvertime(sim,DT);
  assert.equal(sim.pucks.length,3);
});
test('bots go after more than one puck',()=>{
  const sim=overtime();
  sim.pucks.push({pos:[15,.1,6],vel:[0,0,0],owner:null,lock:0,life:0,lastTouch:null});
  sim.pucks[0].pos=[-15,.1,-6];
  run(sim,2.5);
  // Somebody is near each puck (or already has it).
  for(const q of sim.pucks.slice(0,2)){
    const near=Math.min(...sim.skaters.map(s=>Math.hypot(s.pos[0]-q.pos[0],s.pos[2]-q.pos[2])));
    assert.ok(q.owner||near<4,'a skater went for the puck at '+q.pos.map(v=>v.toFixed(1)));
  }
});
