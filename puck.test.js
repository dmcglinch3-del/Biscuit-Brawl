import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation,DT} from './simulation.js';
import {RINK} from './rink.js';
import {shoot,shotDirection,shotHeight,passPuck,selectPassTarget,tryPoke,updatePucks} from './puck.js';
function fixture(){
  const sim=new Simulation();sim.bots=sim.bots.slice(0,2).concat(sim.bots.slice(2));
  const [mate,other,opp]=sim.bots;const p=sim.player;
  p.pos=[0,0,0];p.yaw=Math.PI/2;p.vel=[0,0,0];sim.viewYaw=p.yaw;
  mate.pos=[8,0,0];mate.vel=[0,0,0];other.pos=[-6,0,0];opp.pos=[12,0,0];
  sim.pucks=[{pos:sim.blade(p),vel:[0,0,0],owner:'you',lock:0,life:0,lastTouch:'you'}];
  return {sim,p,mate,other,opp,puck:sim.pucks[0]};
}
test('shoot releases possession and carries skating velocity',()=>{
  const {sim,p,puck}=fixture();p.vel=[4,0,0];
  assert.equal(shoot(sim,p,puck,[1,0,0],20,2),true);
  assert.equal(puck.owner,null);assert.equal(puck.lastTouch,'you');
  assert.ok(Math.abs(puck.vel[0]-21.2)<1e-6);assert.equal(puck.vel[1],2);assert.equal(sim.shots,1);
  assert.equal(shoot(sim,p,puck,[1,0,0],20),false);
});
test('aim is continuous and bounded to the viewing cone',()=>{
  const {sim}=fixture();
  let prev=shotDirection(sim,0,0).dir;
  for(let i=1;i<=100;i++){
    const dir=shotDirection(sim,i/100,0).dir;
    assert.ok(Math.hypot(dir[0]-prev[0],dir[2]-prev[2])<.02);prev=dir;
    assert.ok(Math.abs(Math.atan2(dir[0],dir[2])-sim.viewYaw)<=Math.PI/3+1e-6);
  }
  assert.ok(shotHeight(sim,sim.player,[1,0,0],.1,25)>0);
});
test('passing highlights the nearest eligible teammate and leads their motion',()=>{
  const {sim,p,mate,puck}=fixture();mate.vel=[0,0,3];
  assert.equal(selectPassTarget(sim,p),mate);
  assert.equal(passPuck(sim,p,1),true);assert.equal(puck.owner,null);
  assert.ok(puck.vel[0]>0&&puck.vel[2]>0);assert.equal(sim.shots,0);
});
test('poke checks cannot strip teammates and can strip an opponent at the blade',()=>{
  const {sim,p,puck,mate}=fixture();puck.owner=mate.id;puck.pos=sim.blade(p);
  assert.equal(tryPoke(sim,p),false);assert.equal(puck.owner,mate.id);
  mate.team=1;p.poke=0;assert.equal(tryPoke(sim,p),true);assert.equal(puck.owner,null);
});
test('a fast moving pass is caught by a facing receiver',()=>{
  const {sim,p,mate,puck}=fixture();p.pos=[-10,0,0];mate.pos=[1,0,0];mate.yaw=-Math.PI/2;
  puck.owner=null;puck.lock=0;puck.pos=[-.1,.1,-.48];puck.vel=[22,0,0];
  for(let i=0;i<6&&!puck.owner;i++)updatePucks(sim,DT);
  assert.equal(puck.owner,mate.id);
});
test('a targeted short pass reaches a moving practice partner',()=>{
  const {sim,p,mate,puck}=fixture();
  sim.bots=[mate];mate.pos=[5,0,0];mate.yaw=-Math.PI/2;
  assert.equal(passPuck(sim,p),true);
  for(let i=0;i<120&&!puck.owner;i++)sim.step(DT);
  assert.equal(puck.owner,mate.id);
});
test('board rebounds reverse only the outward component',()=>{
  const {sim,puck}=fixture();puck.owner=null;puck.lock=1;
  puck.pos=[0,.1,RINK.halfWidth-.13];puck.vel=[2,0,8];updatePucks(sim,DT);
  assert.ok(puck.vel[2]<0&&puck.vel[0]>0);assert.ok(puck.pos[2]<=RINK.halfWidth-.12);
});
test('target drill scores only actual target discs',()=>{
  const {sim,puck}=fixture();sim.mode='targets';puck.owner=null;puck.lock=1;
  puck.pos=[RINK.goal-.1,1.23,.83];puck.vel=[24,0,0];updatePucks(sim,DT);
  assert.equal(sim.targetHits,1);assert.equal(sim.score,0);
});
test('goalie saves intercept a shot before goal line',()=>{
  const {sim,puck}=fixture();sim.mode='goalie';puck.owner=null;puck.lock=1;
  puck.pos=[RINK.goal-1.25,.7,0];puck.vel=[24,0,0];updatePucks(sim,DT);
  assert.ok(puck.vel[0]<0);assert.equal(sim.score,0);
});
