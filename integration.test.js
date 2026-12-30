import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation,DT} from './simulation.js';
import {forward,right} from './geometry.js';

function advance(sim,seconds,input={}){
  for(let i=0;i<Math.round(seconds/DT);i++)sim.step(DT,input);
}
test('camera-relative skating, gliding and stopping work through the facade',()=>{
  const sim=new Simulation();
  const f=forward(sim.player.yaw),r=right(sim.player.yaw);
  assert.ok(r[2]>0,'right input should move toward screen-right when facing +X');
  advance(sim,.5,{move:f});const x=sim.player.pos[0];
  assert.ok(x>1);const v=sim.player.vel[0];
  advance(sim,.2);assert.ok(sim.player.vel[0]>0&&sim.player.vel[0]<v);
  advance(sim,.5,{move:[-1,0,0]});assert.ok(sim.player.vel[0]<0);
});
test('a collected puck can be charged and shot',()=>{
  const sim=new Simulation(),s=sim.player;
  sim.bots=[];sim.pucks=[{pos:sim.blade(s),vel:[0,0,0],owner:null,lock:0,life:0,lastTouch:null}];
  advance(sim,.04);assert.equal(sim.owned('you'),sim.pucks[0]);
  advance(sim,.6,{shoot:true});assert.ok(sim.shotCharge>.5);
  sim.step(DT,{shoot:false});assert.equal(sim.pucks[0].owner,null);
  assert.equal(sim.shots,1);assert.ok(sim.pucks[0].vel[0]>20);
});
test('all stations run without invalid positions or velocities',()=>{
  const sim=new Simulation();
  for(const mode of ['targets','goalie','passing','defense','free']){
    assert.equal(sim.startMode(mode),true);
    advance(sim,1.5,{move:forward(sim.player.yaw)});
    for(const s of [...sim.skaters,sim.goalie,...sim.pucks]){
      assert.ok(s.pos.every(Number.isFinite));assert.ok(s.vel.every(Number.isFinite));
    }
  }
});
test('rightward shot input aims to the skater’s right',()=>{
  const sim=new Simulation(),dir=sim.shotDirection(1,0).dir;
  assert.ok(dir[2]>0);
});

