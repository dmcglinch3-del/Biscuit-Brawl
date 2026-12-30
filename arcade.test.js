import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation,DT} from './simulation.js';
import {Batch,color} from './geometry.js';
import {drawSkater,drawRagdoll,drawGoalie} from './actors.js';
import {createRagdoll,stepRagdoll,resolveContacts} from './ragdoll.js';
import {updateSkating} from './skating.js';

function verifyKit(s,draw){
  const b=new Batch();draw(b,s,0);
  const blue=color('#1554da'),red=color('#ec3827');
  let home=0,away=0;
  const v=b.data;
  assert.ok(v.every(Number.isFinite));
  for(let i=6;i<v.length;i+=9){
    if(blue.every((x,k)=>Math.abs(x-v[i+k])<1e-5))home++;
    if(red.every((x,k)=>Math.abs(x-v[i+k])<1e-5))away++;
  }
  assert.ok(s.team===0?home>200&&away===0:away>200&&home===0,s.id+' jersey color');
}
test('rendered jerseys retain team colors during a knockdown and after recovery',()=>{
  const sim=new Simulation();sim.startMatch();
  for(const s of sim.skaters){
    verifyKit(s,drawSkater);
    s.ragdoll=createRagdoll(s,[3,1,0]);
    for(let i=0;i<65;i++)stepRagdoll(s,DT);
    verifyKit(s,drawRagdoll);
    for(let i=0;i<320&&s.ragdoll;i++)stepRagdoll(s,DT);
    assert.equal(s.ragdoll,null);verifyKit(s,drawSkater);
  }
  for(const g of sim.goalies)verifyKit(g,drawGoalie);
});
test('changing direction eases the steering input and keeps diagonal sprint',()=>{
  const sim=new Simulation(),s=sim.player;s.vel=[10,0,0];
  const steer=z=>updateSkating(sim,DT,{move:[Math.SQRT1_2,0,z*Math.SQRT1_2],viewYaw:Math.PI/2});
  steer(1);assert.ok(s.steer>0&&s.steer<.1);
  for(let i=0;i<35;i++)steer(1);
  assert.ok(s.steer>.6&&s.sprint);
  steer(-1);assert.ok(s.steer>.4);
  for(let i=0;i<35;i++)steer(-1);
  assert.ok(s.steer<-.55);
});
test('quick and charged checks differ in power, respect cooldown and count only landed hits',()=>{
  const sim=new Simulation();sim.startMatch();sim.match.phase='play';
  const s=sim.player,opp=sim.bots[2];s.pos=[0,0,0];opp.pos=[1,0,0];
  sim.tryCheck(s,.42);const bump=s.vel[0];
  assert.ok(bump>0);assert.equal(sim.tryCheck(s,1),false);
  assert.equal(sim.match.hits,0);
  s.check=s.checkCooldown=0;s.vel=[0,0,0];sim.tryCheck(s,1);
  assert.ok(s.vel[0]>bump);resolveContacts(sim,DT);resolveContacts(sim,DT);
  assert.ok(opp.ragdoll);assert.equal(sim.match.hits,1);
  for(let i=0;i<320&&opp.ragdoll;i++)stepRagdoll(opp,DT);
  s.pos=[0,0,0];opp.pos=[1,0,0];s.vel=[10,0,0];opp.vel=[0,0,0];opp.stun=0;
  resolveContacts(sim,DT);assert.equal(opp.ragdoll,null);assert.equal(sim.match.hits,1);
});
