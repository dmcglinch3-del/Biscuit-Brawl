import test from 'node:test';
import assert from 'node:assert/strict';
import {updateSkating} from './skating.js';
import {updateCamera} from './camera.js';
import {angleDelta} from './geometry.js';
import {RINK,constrainPoint,constrainGoal} from './rink.js';
const dt=1/120;
function fixture(){return {player:{pos:[0,0,0],vel:[0,0,0],yaw:Math.PI/2,stamina:1,sprint:false,stride:0}}}
function advance(sim,seconds,input){for(let i=0;i<Math.round(seconds/dt);i++)updateSkating(sim,dt,input)}
test('strides accelerate smoothly and glide when released',()=>{
  const sim=fixture();advance(sim,.25,{move:[1,0,0]});
  const initial=sim.player.vel[0];assert.ok(initial>2&&initial<4);
  advance(sim,.25,{move:[0,0,0]});assert.ok(sim.player.vel[0]>initial*.85&&sim.player.vel[0]<initial);
});
test('opposite input brakes and backs up without spinning',()=>{
  const sim=fixture();advance(sim,.75,{move:[1,0,0],viewYaw:Math.PI/2});
  const before=sim.player.vel[0],yaw=sim.player.yaw;
  advance(sim,.1,{move:[-1,0,0],viewYaw:Math.PI/2});
  assert.ok(sim.player.vel[0]<before-1);
  advance(sim,1,{move:[-1,0,0],viewYaw:Math.PI/2});
  assert.ok(sim.player.vel[0]<-5);assert.ok(Math.abs(angleDelta(yaw,sim.player.yaw))<.02);
});
test('sprint exhausts and recovers before resuming',()=>{
  const sim=fixture();sim.player.stamina=.001;sim.player.vel=[9,0,0];
  advance(sim,.1,{move:[1,0,0]});assert.equal(sim.player.sprint,false);
  advance(sim,2,{move:[1,0,0]});assert.equal(sim.player.exhausted,false);assert.equal(sim.player.sprint,true);
});
test('backward stance caps speed',()=>{
  const sim=fixture();advance(sim,2,{move:[-1,0,0],back:true,viewYaw:Math.PI/2});
  assert.ok(Math.abs(sim.player.vel[0]+6.8)<.001);assert.equal(sim.player.sprint,false);
});
test('camera interpolates independently across yaw wrap',()=>{
  const p={pos:[0,0,0],vel:[0,0,0],yaw:0};
  const state={yaw:Math.PI-.04,lookYaw:-Math.PI+.04};const result=updateCamera(state,p,0,dt);
  assert.ok(Math.abs(angleDelta(result.yaw,state.lookYaw))<.08);assert.ok(result.eye.every(Number.isFinite));
});
test('camera stays inside the rounded boards at corners',()=>{
  const p={pos:[30,0,12],vel:[0,0,0],yaw:-Math.PI*.75};
  const {eye,at}=updateCamera({yaw:p.yaw,lookYaw:p.yaw},p,0,dt);
  const copy=[...eye];assert.equal(constrainPoint(copy,[0,0,0],.54,0),false);
  assert.ok(eye[1]>2&&at.every(Number.isFinite));
});
test('full rink leaves room to skate behind the net',()=>{
  const p=[RINK.goal+2.1,0,0],v=[0,0,2];
  assert.equal(constrainPoint(p,v,RINK.boardInset),false);
  const before=[...p];constrainGoal(p,v);assert.deepEqual(p,before);
});
