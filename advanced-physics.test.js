import test from 'node:test';
import assert from 'node:assert/strict';
import {sweepCapsule,sweepMovingCapsule,movePuckOnRink} from './physics.js';
import {Simulation,DT} from './simulation.js';
import {PredictionBuffer,interpolatePosition} from './prediction.js';
import {RINK} from './rink.js';
import {updatePucks} from './puck.js';

test('sweeps detect fast and moving blade contacts between ticks',()=>{
  assert.ok(Math.abs(sweepCapsule([-5,0,0],[5,0,0],[0,-1,0],[0,1,0],.2)-.48)<1e-8);
  assert.equal(sweepCapsule([-5,0,2],[5,0,2],[0,-1,0],[0,1,0],.2),null);
  assert.notEqual(sweepMovingCapsule([0,0,0],[0,0,0],[-2,-1,0],[-2,1,0],[2,-1,0],[2,1,0],.2),null);
});
test('board sweep rebounds within bounds and preserves tangential movement',()=>{
  const p={pos:[0,.1,RINK.halfWidth-.2],vel:[3,0,45],spin:10};
  movePuckOnRink(p,DT);
  assert.ok(p.pos[2]<RINK.halfWidth-.12&&p.vel[2]<0&&p.vel[0]>0);
  assert.ok(Number.isFinite(p.spin));
});
test('a puck striking a post rebounds before it can score',()=>{
  const sim=new Simulation(),x=RINK.goal;
  sim.mode='targets';sim.pucks=[{pos:[x-.10,.8,1.22],vel:[30,0,0],owner:null,lock:0,life:0,lastTouch:'you'}];
  updatePucks(sim,DT);
  assert.ok(sim.pucks[0].vel[0]<0);assert.equal(sim.score,0);
});
test('possession assistance is bounded and releases an unreachable puck',()=>{
  const sim=new Simulation(),p=sim.pucks[0];sim.bots=[];
  p.owner='you';p.pos=[-4,.1,0];p.vel=[0,0,0];
  updatePucks(sim,DT);assert.equal(p.owner,null);assert.ok(p.pos[0]<-3);
});
test('authoritative snapshot plus unacknowledged inputs reproduces simulation',()=>{
  const server=new Simulation(),client=new Simulation(),buffer=new PredictionBuffer(DT);
  const input=i=>({move:i<100?[1,0,0]:[0,0,1],viewYaw:Math.PI/2,shoot:i>130&&i<145});
  let snapshot;
  for(let i=0;i<180;i++){
    if(i===35)server.player.pos[2]+=.6;
    server.step(DT,input(i));buffer.predict(client,input(i));
    if(i===79)snapshot=server.snapshot();
  }
  assert.equal(buffer.reconcile(client,snapshot,79),100);
  const a=server.snapshot(),b=client.snapshot();
  for(const key of ['player','bots','goalies','pucks','rng','time'])assert.deepEqual(b[key],a[key],key);
});
test('expired input history requests a full resync',()=>{
  const sim=new Simulation(),buffer=new PredictionBuffer(DT,2),state=sim.snapshot();
  for(let i=0;i<4;i++)buffer.predict(sim,{});
  assert.throws(()=>buffer.reconcile(sim,state,0),/resync/);
  assert.deepEqual(interpolatePosition([0,0,0],[4,2,8],.5),[2,1,4]);
});
