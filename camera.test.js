import test from 'node:test';
import assert from 'node:assert/strict';
import {updateCamera} from './camera.js';
import {add,mul,forward,right} from './geometry.js';

// How close the sight line from the camera to the puck passes the skater's body axis,
// measured where it crosses the skater (their depth along the view).
function clearance(stickSide,trick){
  const player={pos:[0,0,0],vel:[0,0,0],yaw:Math.PI/2,stickSide,side:stickSide,trick};
  const state={};let view;
  for(let i=0;i<60;i++)view=updateCamera(state,player,0,1/30);
  const f=forward(player.yaw),r=right(player.yaw);
  // Where tricks.js holds a juggled puck: beside the stick, just ahead of the skates.
  const puck=add(player.pos,add(mul(r,stickSide*.48),add([0,.6,0],mul(f,.88))));
  const e=view.eye,d=[puck[0]-e[0],puck[1]-e[1],puck[2]-e[2]];
  const along=-(e[0]*f[0]+e[2]*f[2])/(d[0]*f[0]+d[2]*f[2]);
  const at=[e[0]+d[0]*along,e[2]+d[2]*along];
  return Math.abs(at[0]*r[0]+at[1]*r[2]);
}
test('while juggling, the camera slides out so the skater does not hide the puck',()=>{
  for(const side of [1,-1])assert.ok(clearance(side,{kind:'juggle'})>.45,'stick side '+side+': '+clearance(side,{kind:'juggle'}).toFixed(2)+' m');
  assert.ok(clearance(-1,{kind:'cradle'})>.45,'a puck up on the blade shows too');
});
test('the usual view stays where it was when no puck trick is on',()=>{
  const player={pos:[0,0,0],vel:[0,0,0],yaw:Math.PI/2,stickSide:-1,trick:null};
  const state={};let view;for(let i=0;i<60;i++)view=updateCamera(state,player,0,1/30);
  const r=right(player.yaw),side=view.eye[0]*r[0]+view.eye[2]*r[2];
  assert.ok(Math.abs(side-1.05)<.01,'camera sits 1.05 m to the right: '+side.toFixed(2));
});
