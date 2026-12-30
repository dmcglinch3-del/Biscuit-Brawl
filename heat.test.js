import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation,DT} from './simulation.js';
import {HEAT,addHeat,updateHeat,freshFeed,onFire,heatState} from './heat.js';
import {feed,speedFactor} from './hits.js';
import {shoot} from './puck.js';
import {updateSkating} from './skating.js';
import {kit,fireKit,fireLevel,uniforms} from './kit.js';
import {callPenalty} from './penalties.js';
import {captureState,restoreState} from './prediction.js';

function liveMatch(){
  const sim=new Simulation();sim.startMatch();
  sim.match.phase='play';sim.match.timer=0;
  return sim;
}
const bot=(sim,id)=>sim.skaters.find(s=>s.id===id);

test('each reader of the feed sees every new entry once',()=>{
  const sim=liveMatch();
  feed(sim,'trick',{who:'you',kind:'x'});
  assert.equal(freshFeed(sim,'test').length,0,'a new reader starts from now');
  feed(sim,'trick',{who:'you',kind:'a'});feed(sim,'goal',{who:'you',dir:1});
  assert.deepEqual(freshFeed(sim,'test').map(e=>e.type),['trick','goal']);
  assert.equal(freshFeed(sim,'test').length,0);
  // More entries than the feed keeps: the reader gets what's left, not old ones twice.
  for(let i=0;i<80;i++)feed(sim,'dodge',{who:'you'});
  assert.equal(freshFeed(sim,'test').length,sim.feed.length);
});
test('goals, hits, tricks and fight wins fill the meter; the right team only',()=>{
  const sim=liveMatch(),p=sim.player,park=bot(sim,'PARK');
  feed(sim,'goal',{who:'you',dir:1});updateHeat(sim,DT);
  assert.ok(Math.abs(p.heat-HEAT.goal)<.01,'a goal: '+p.heat);
  // An own goal (Harbor skater scoring on Harbor's net) is no heat.
  const before=p.heat;feed(sim,'goal',{who:'you',dir:-1});updateHeat(sim,DT);
  assert.ok(p.heat<=before);
  // A knockdown: heat for the hitter, a little off for whoever went down.
  park.heat=.3;
  feed(sim,'injury',{who:'PARK',by:'you',power:11,severity:.5});updateHeat(sim,DT);
  assert.ok(p.heat>before+HEAT.hit,'the hitter heats up: '+p.heat);
  assert.ok(park.heat<.3,'the victim cools off');
  // Teammates bumping each other don't count.
  const m=bot(sim,'MORGAN');feed(sim,'injury',{who:'MORGAN',by:'you',power:11});const h=p.heat;updateHeat(sim,DT);
  assert.ok(Math.abs(p.heat-h)<.001);
  feed(sim,'trick',{who:'you',kind:'Michigan'});updateHeat(sim,DT);
  assert.ok(p.heat>h+HEAT.trick*.9);
  assert.equal(m.heat||0,0);
});
test('a full meter sets you on fire: faster, harder shots, no sprint drain, then it burns out',()=>{
  const sim=liveMatch(),p=sim.player;
  const base=speedFactor(p);
  p.heat=.9;feed(sim,'goal',{who:'you',dir:1});updateHeat(sim,DT);
  assert.ok(onFire(p));assert.ok(p.fire>HEAT.fire-.05);
  assert.ok(sim.feed.some(e=>e.type==='on-fire'&&e.who==='you'));
  assert.ok(Math.abs(speedFactor(p)-base*HEAT.speed)<1e-9);
  // Shots go harder and leave a flaming puck; passes don't change.
  const puck=sim.pucks[0];puck.owner='you';puck.pos=sim.blade(p);
  shoot(sim,p,puck,[1,0,0],30,1,true);
  assert.ok(Math.abs(Math.hypot(puck.vel[0],puck.vel[2])-30*HEAT.shot)<1.5,'shot speed '+Math.hypot(puck.vel[0],puck.vel[2]));
  assert.equal(puck.fire,true);
  puck.owner='you';puck.vel=[0,0,0];puck.pos=sim.blade(p);
  shoot(sim,p,puck,[1,0,0],20,0,false);
  assert.ok(Math.abs(Math.hypot(puck.vel[0],puck.vel[2])-20)<1.5);assert.equal(puck.fire,false);
  // Sprinting costs nothing on fire.
  const sprint=s=>{s.player.yaw=0;s.player.vel=[0,0,11];s.player.stamina=.8;
    for(let i=0;i<60;i++)updateSkating(s,DT,{move:[0,0,1],viewYaw:0});return s.player};
  const cold=liveMatch();assert.ok(sprint(cold).stamina<.8,'without fire a sprint drains');
  assert.ok(sprint(sim).sprint);assert.ok(p.stamina>=.8,'stamina '+p.stamina);
  // A goal while on fire keeps the fire going a little longer.
  const left=p.fire;feed(sim,'goal',{who:'you',dir:1});updateHeat(sim,DT);
  assert.ok(p.fire>left+HEAT.extend*.9);
  for(let i=0;i<Math.round((HEAT.maxFire+.5)/DT);i++)updateHeat(sim,DT);
  assert.equal(onFire(p),false);assert.equal(p.heat,0);
});
test('penalties and losing a fight cool you off',()=>{
  const sim=liveMatch(),p=sim.player,shaw=bot(sim,'SHAW');
  p.heat=.8;callPenalty(sim,p,'Roughing',10);updateHeat(sim,DT);
  assert.ok(p.heat<=.4+1e-6,'half gone: '+p.heat);
  shaw.heat=.9;shaw.fire=3;
  feed(sim,'knockout',{who:'SHAW',by:'you',power:1});updateHeat(sim,DT);
  assert.equal(shaw.fire,0);assert.equal(shaw.heat,0);
  assert.ok(p.heat>.4,'the winner heats up');
});
test('the meter cools slowly when nothing happens',()=>{
  const sim=liveMatch(),p=sim.player;p.heat=.5;
  for(let i=0;i<Math.round(10/DT);i++)updateHeat(sim,DT);
  assert.ok(p.heat<.5&&p.heat>.5-HEAT.decay*11,'cooled a little: '+p.heat);
});
test('gear glows while on fire and the meter survives a snapshot',()=>{
  const sim=liveMatch(),p=sim.player;
  const plain=kit(p);assert.equal(fireLevel(p),-1);
  addHeat(sim,p,1);assert.ok(onFire(p));
  const hot=kit(p);
  assert.notEqual(hot.jersey,plain.jersey);assert.notEqual(hot.helmet,plain.helmet);
  assert.ok(fireLevel(p)>=0&&fireLevel(p)<=7);
  assert.deepEqual(fireKit(plain,{fire:0}),plain);
  const snap=captureState(sim),copy=new Simulation();restoreState(copy,snap);
  assert.equal(copy.player.fire,p.fire);assert.deepEqual(copy.feedSeen,sim.feedSeen);
  assert.deepEqual(heatState(copy.player),heatState(p));
});
test('in a live match the meter fills from real play and stays finite',()=>{
  const sim=liveMatch();
  for(let i=0;i<Math.round(60/DT);i++)sim.step(DT,{});
  for(const s of sim.skaters){assert.ok(Number.isFinite(s.heat||0));assert.ok((s.heat||0)>=0&&(s.heat||0)<=1)}
});
test('on fire, each team keeps its own color, only brighter, not gray',()=>{
  const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));
  const spread=c=>Math.max(...rgb(c))-Math.min(...rgb(c)),bright=c=>rgb(c).reduce((a,b)=>a+b);
  for(const team of [0,1])for(const fire of [.1,3,7]){
    const base=uniforms[team],hot=fireKit(base,{fire});
    for(const part of ['jersey','helmet']){
      const a=rgb(base[part]),b=rgb(hot[part]);
      assert.equal(b.indexOf(Math.max(...b)),a.indexOf(Math.max(...a)),'team '+team+' '+part+' keeps its main color: '+hot[part]);
      assert.ok(bright(hot[part])>bright(base[part]),'team '+team+' '+part+' is brighter: '+hot[part]);
      assert.ok(spread(hot[part])>=spread(base[part])*.7,'team '+team+' '+part+' is not grayed: '+hot[part]);
    }
  }
});
