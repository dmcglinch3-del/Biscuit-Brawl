import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation,DT} from './simulation.js';
import {RINK} from './rink.js';
import {updatePucks} from './puck.js';
import {updateCamera} from './camera.js';
import {matmul,perspective,lookAt,project,Batch} from './geometry.js';
import {IceEffects} from './effects.js';
import {drawSkater} from './actors.js';

function match(){const s=new Simulation();s.startMatch();return s}
function live(){
  const s=match();s.match.phase='play';s.bots=[];s.goalies=[];
  return s;
}
test('the faceoff referee renders and the falling puck cues a single timed input',()=>{
  const s=match(),b=new Batch();
  drawSkater(b,{id:'REF',team:0,pos:[0,0,-.77],vel:[0,0,0],yaw:0,stride:0,release:1},0);
  assert.ok(b.used>0);
  const m=s.match;
  while(!m.draw.live)s.step(DT);
  for(let i=0;i<22;i++)s.step(DT);
  assert.ok(s.pucks[0].pos[1]<.9&&s.pucks[0].pos[1]>.1);
  s.step(DT,{draw:true});
  while(m.phase==='faceoff')s.step(DT);
  assert.equal(m.clock,180);
  assert.equal(s.pucks[0].owner,'you');
  assert.match(s.lastEvent,/Draw won/);
  assert.ok(m.draw.reaction>.18&&m.draw.reaction<.2);
  assert.equal(s.shots,0);
});
test('early taps cannot be retried, and the other center takes a missed draw',()=>{
  for(const early of [true,false]){
    const s=match();
    while(s.match.phase==='faceoff')s.step(DT,{draw:early});
    assert.equal(s.pucks[0].owner,'PARK');
    assert.match(s.lastEvent,early?/Too early/:/Too late/);
  }
});
test('the carried puck crossing the line scores once in either net',()=>{
  for(const d of [1,-1]){
    const s=live(),p=s.pucks[0];
    s.player.pos=[d*(RINK.goal-.4),0,0];s.player.yaw=d*Math.PI/2;
    Object.assign(p,{pos:[d*(RINK.goal-.01),.1,0],owner:'you',lastTouch:'you',vel:[4*d,0,0]});
    updatePucks(s,DT);
    assert.equal(p.owner,null);
    assert.equal(s.match.phase,'goal');
    for(let i=0;i<25;i++)updatePucks(s,DT);
    assert.deepEqual(s.match.score,d===1?[1,0]:[0,1]);
  }
});
test('back, roof and side mesh reject outside entries without goals',()=>{
  for(const d of [-1,1])for(const [x,y,z,v,axis] of [
    [1.2,.3,0,[-40*d,0,0],0],[.5,.3,1.25,[0,0,-36],2],[.5,1.7,0,[0,-38,0],1]
  ]){
    const s=live(),p=s.pucks[0];Object.assign(p,{pos:[d*(RINK.goal+x),y,z],vel:v});
    updatePucks(s,DT);
    assert.deepEqual(s.match.score,[0,0]);
    assert.ok(p.vel[axis]*v[axis]<0);
  }
});
test('wrist shots and slapshots from a moving skater land on the reticle',()=>{
  for(const side of [-1,0,1])for(const charge of [0,1])for(const pitch of [-.12,.04]){
    const s=live(),p=s.pucks[0],player=s.player;
    player.pos=[14,0,2.1];player.vel=[5,0,-7];
    Object.assign(p,{pos:s.blade(player),owner:'you',lastTouch:'you'});
    const {target}=s.shotDirection(side,pitch);
    s.chargeTime=charge;s.shootDown=true;s.step(DT,{side,pitch});
    assert.equal(s.shots,1);
    for(let i=0;i<120&&s.match.phase==='play';i++)s.step(DT);
    assert.equal(s.match.score[0],1);
    assert.ok(Math.abs(target[1]-p.pos[1])<.04);
    assert.ok(Math.abs(target[2]-p.pos[2])<.01);
  }
});
test('a click before a catch triggers one shot only within the buffer',()=>{
  for(const n of [6,20]){
    const s=live(),p=s.pucks[0];p.pos=[4,.1,4];
    s.step(DT,{shoot:true});s.step(DT);
    for(let i=0;i<n;i++)s.step(DT);
    Object.assign(p,{owner:'you',pos:s.blade(s.player)});
    for(let i=0;i<4;i++)s.step(DT);
    assert.equal(s.shots,n===6?1:0);
  }
});
test('reverse camera keeps five meters of ice behind the skater in view without yaw changes',()=>{
  const p={pos:[0,0,0],yaw:Math.PI/2,vel:[-6,0,0]},state={};
  let c;
  for(let i=0;i<120;i++)c=updateCamera(state,p,0,DT);
  const vp=matmul(perspective(Math.PI/3.05,1.6,.08,125),lookAt(c.eye,c.at));
  for(const x of [-5,0,3]){
    const q=project([x,0,0],vp,1280,800);
    assert.ok(q&&q[1]>80&&q[1]<720);
  }
  assert.equal(c.yaw,p.yaw);
  p.vel=[7,0,0];
  for(let i=0;i<120;i++)updateCamera(state,p,0,DT);
  assert.ok(state.reverse<.025);
});
test('a knockdown makes a single transient burst and leaves play running',()=>{
  const s=match(),fx=new IceEffects();
  s.match.phase='play';s.player.pos=[.39,0,0];s.player.vel=[12,0,0];
  s.tryCheck(s.player);
  for(let i=0;i<21;i++){s.step(DT);fx.update(s,DT)}
  assert.equal(s.match.hits,1);assert.equal(fx.bursts.length,1);
  const b=new Batch();fx.draw(b);assert.ok(b.used>0);
  for(let i=0;i<75;i++)fx.update(s,DT);
  assert.equal(fx.bursts.length,0);
});
