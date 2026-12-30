import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation,DT} from './simulation.js';
import {advanceMatch} from './match.js';
import {RINK} from './rink.js';
import {ZAMBONI,ICE_CELLS,cleanShare,zamboniFor,canDrive,driving,finishDrive,updateZamboni} from './zamboni.js';
import {netOff,spawnProp,chaos} from './hits.js';
import {captureState,restoreState} from './prediction.js';

const run=(sim,seconds,input={})=>{for(let i=0;i<Math.round(seconds/DT);i++)sim.step(DT,typeof input==='function'?input(i):input)};
// A match at the end of the first period: the Zamboni is out.
function intermission(){
  const sim=new Simulation();sim.startMatch();advanceMatch(sim,2);advanceMatch(sim,180);
  return sim;
}

test('the Zamboni comes out after each period and clears the ice',()=>{
  const sim=intermission();
  assert.equal(sim.match.phase,'intermission');
  const z=zamboniFor(sim);assert.ok(z);assert.equal(z.driver,'auto');
  // Skaters and goalies wait behind the bench boards; one puck is left at center.
  for(const s of [...sim.skaters,...sim.goalies])assert.ok(s.pos[2]<-RINK.halfWidth,s.id+' off the ice');
  assert.equal(sim.pucks.length,1);
  assert.ok(ICE_CELLS>500);
  // On its own it laps quickly and hands the ice back on time.
  run(sim,4.9);
  assert.ok(cleanShare(z)>.25,'the lap cleans a good share: '+cleanShare(z));
  run(sim,.2);
  assert.equal(sim.match.phase,'faceoff');assert.equal(sim.zamboni,null);
  assert.ok(sim.skaters.every(s=>Math.abs(s.pos[2])<RINK.halfWidth),'everyone is back for the faceoff');
});
test('the Zamboni comes out before overtime too, but not before a shootout',()=>{
  const sim=new Simulation();sim.startMatch();const m=sim.match;advanceMatch(sim,2);
  for(let period=1;period<=3;period++){advanceMatch(sim,180);assert.ok(sim.zamboni,'out after period '+period);advanceMatch(sim,5);advanceMatch(sim,2)}
  assert.equal(m.period,4);
  advanceMatch(sim,60);assert.equal(m.phase,'shootout');assert.equal(sim.zamboni,null);
});
test('you can take the wheel: the intermission waits and clean ice pays coins',()=>{
  const sim=intermission();
  assert.ok(canDrive(sim));
  sim.step(DT,{interact:true});
  assert.ok(driving(sim));assert.equal(canDrive(sim),false);
  const timer=sim.match.timer;
  // Drive circles around center ice; the intermission clock doesn't move.
  Object.assign(sim.zamboni,{pos:[0,0,-8],yaw:Math.PI/2,speed:0});
  run(sim,8,{drive:[.6,1]});
  assert.equal(sim.match.phase,'intermission');assert.equal(sim.match.timer,timer);
  const z=sim.zamboni,share=cleanShare(z);assert.ok(share>.1,'some ice is clean: '+share);
  sim.fanEvents=[];
  sim.step(DT,{interact:true});
  assert.equal(z.driver,'done');
  const pay=sim.fanEvents.find(e=>/clean/.test(e.why));
  assert.ok(pay&&pay.n===Math.floor(share*ZAMBONI.coins)+(share>=ZAMBONI.bonusAt?ZAMBONI.bonus:0),JSON.stringify(sim.fanEvents));
  assert.ok(sim.feed.some(e=>e.type==='zamboni'&&e.who==='you'));
  // A short beat after finishing, play comes back.
  assert.ok(sim.match.timer<=ZAMBONI.afterDrive);
  run(sim,ZAMBONI.afterDrive+.1);assert.equal(sim.match.phase,'faceoff');
});
test('a glancing hit slides along the boards instead of stopping dead',()=>{
  const sim=intermission();sim.step(DT,{interact:true});
  const z=sim.zamboni;Object.assign(z,{pos:[-10,0,-9.5],yaw:Math.PI/2-.35,speed:8});
  run(sim,1.2,{drive:[0,1]});
  assert.ok(z.pos[0]>-2,'kept going along the boards: '+z.pos[0]);
  assert.ok(Math.abs(z.speed)>5,'still moving: '+z.speed);
  assert.ok(!z.chaosLog.includes('boards'),'a scrape is no slam');
});
test('nose first into the boards, steering with the throttle on turns it away',()=>{
  const sim=intermission();sim.step(DT,{interact:true});
  const z=sim.zamboni;Object.assign(z,{pos:[0,0,-8],yaw:Math.PI,speed:0});
  run(sim,1.5,{drive:[0,1]});
  assert.ok(Math.abs(z.speed)<1,'pinned against the boards: '+z.speed);
  const yaw=z.yaw,at=[...z.pos];
  run(sim,2.5,{drive:[1,1]});
  assert.ok(Math.abs(z.yaw-yaw)>.8,'turned away: '+(z.yaw-yaw));
  assert.ok(Math.hypot(z.pos[0]-at[0],z.pos[2]-at[2])>3,'and drove off: '+z.pos);
});
test('the drive ends by itself when time runs out',()=>{
  const sim=intermission();sim.step(DT,{interact:true});
  run(sim,ZAMBONI.limit+.1,{drive:[0,0]});
  assert.equal(sim.zamboni?.driver??'gone','done');
});
test('Zamboni chaos: a net bowled over, boards rattled and gear flung all pay',()=>{
  const sim=intermission();sim.step(DT,{interact:true});
  const z=sim.zamboni;
  // Aim at the right-hand net from the slot.
  z.pos=[RINK.goal-7,0,0];z.yaw=Math.PI/2;z.speed=8;
  spawnProp(sim,'helmet',[RINK.goal-4.5,.06,0],[0,0,0]);chaos(sim).props.at(-1).vel=[0,0,0];
  run(sim,1.6,{drive:[0,1]});
  assert.ok(netOff(sim,1),'the net is off its pegs');
  assert.ok(z.chaosLog.includes('net'));assert.ok(z.chaosLog.includes('gear'));
  assert.ok(z.chaosLog.includes('boards'),'straight on into the end boards: '+z.chaosLog.join());
  assert.ok(z.chaos>=ZAMBONI.chaos.net+ZAMBONI.chaos.gear);
  sim.fanEvents=[];finishDrive(sim);
  assert.ok(sim.fanEvents.some(e=>e.why==='Zamboni chaos'&&e.n===z.chaos));
  // The next faceoff puts the net back on its pegs.
  run(sim,ZAMBONI.afterDrive+.1);
  assert.equal(netOff(sim,1),false);
});
test('donuts scuff clean ice and chaos coins stop at the cap',()=>{
  const sim=intermission();sim.step(DT,{interact:true});
  const z=sim.zamboni;z.pos=[0,0,0];z.yaw=Math.PI/2;
  run(sim,10,{drive:[1,1]});
  assert.ok(z.chaosLog.filter(k=>k==='donut').length>=2,z.chaosLog.join());
  z.chaos=ZAMBONI.chaosCap-1;
  for(let i=0;i<40;i++)updateZamboni(sim,ZAMBONI.donutEvery/10,{drive:[1,1]});
  assert.equal(z.chaos,ZAMBONI.chaosCap);
});
test('spectating, the Zamboni drives itself and the snapshot keeps it',()=>{
  const sim=intermission();sim.spectating=true;
  sim.step(DT,{interact:true});
  assert.equal(sim.zamboni.driver,'auto');assert.equal(canDrive(sim),false);
  sim.spectating=false;sim.step(DT,{interact:true});
  run(sim,1,{drive:[0,1]});
  const snap=captureState(sim),copy=new Simulation();restoreState(copy,snap);
  assert.deepEqual(copy.zamboni,sim.zamboni);
  run(sim,.5,{drive:[0,1]});run(copy,.5,{drive:[0,1]});
  assert.deepEqual(copy.zamboni.pos,sim.zamboni.pos);
});
