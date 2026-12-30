import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation,DT} from './simulation.js';
import {tryCheck} from './puck.js';
import {resolveContacts,stepRagdoll,knockDown,createRagdoll} from './ragdoll.js';
import {IceEffects} from './effects.js';
test('charged contact transfers momentum and knocks down an opponent',()=>{
  const sim=new Simulation(),p=sim.player,opp=sim.bots[2];
  sim.bots=[opp];p.pos=[0,0,0];p.vel=[9,0,0];opp.pos=[1,0,0];opp.vel=[0,0,0];
  sim.pucks=[{pos:[1,.1,0],vel:[0,0,0],owner:opp.id,lock:0,life:0}];
  assert.equal(tryCheck(sim,p,1),true);resolveContacts(sim,DT);
  assert.ok(opp.ragdoll);assert.equal(sim.pucks[0].owner,null);assert.equal(sim.impacts.length,1);
  const effects=new IceEffects();effects.update(sim,DT);assert.ok(effects.chips.length>10);
  for(let i=0;i<360;i++)if(opp.ragdoll)stepRagdoll(opp,DT);
  assert.equal(opp.ragdoll,null);assert.ok(opp.pos.every(Number.isFinite));
});
test('articulated bodies stay finite and recover at the boards',()=>{
  const sim=new Simulation(),p=sim.player;p.pos=[29,0,0];p.vel=[8,0,0];
  assert.equal(knockDown(sim,p,[2,2,0]),true);
  assert.equal(knockDown(sim,p,[2,2,0]),false);
  for(let i=0;i<360&&p.ragdoll;i++){
    stepRagdoll(p,DT);
    if(p.ragdoll)for(const q of p.ragdoll.points)assert.ok(q.every(Number.isFinite)&&q[1]>=0);
  }
  assert.equal(p.ragdoll,null);
});
test('a light collision separates skaters without a knockdown',()=>{
  const sim=new Simulation(),p=sim.player,opp=sim.bots[2];sim.bots=[opp];
  p.pos=[0,0,0];p.vel=[1,0,0];opp.pos=[1,0,0];opp.vel=[0,0,0];
  resolveContacts(sim,DT);assert.ok(!opp.ragdoll);assert.ok(opp.vel[0]>0);
});
