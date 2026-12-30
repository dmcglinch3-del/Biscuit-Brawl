import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation,DT} from './simulation.js';
import {RINK} from './rink.js';
import {goalieSave,updateGoalies} from './goalies.js';
import {drawGoalie} from './actors.js';
import {Batch} from './geometry.js';
import {FanClub} from './fans.js';
import {makeFan,moveFan,nearestStall,walkable,stalls,fanCamera} from './concourse.js';

test('low shots kick out, wide shots sweep and every third stop spins',()=>{
  const sim=new Simulation();sim.startMatch();
  const g=sim.goalie,x=RINK.goal-1.17;
  for(const [i,name] of ['Kick','Swoop','Tornado','Kick','Snag','Tornado'].entries()){
    const y=name==='Kick'?.24:1.03,z=name==='Swoop'?.57:.1;
    const p={pos:[x+.09,y,z],vel:[28,0,0],lastTouch:'you'};
    assert.equal(goalieSave(sim,p,[x-.11,y,z]),true);
    assert.ok(p.vel[0]<0);assert.equal(g.saveKind,name);
    assert.equal(g.level,1+Math.floor((i+1)/3));
    const b=new Batch();
    for(const a of [0,.27,.52,.79]){g.saveAge=a;drawGoalie(b,g,0)}
    assert.ok(b.used>0&&b.data.every(Number.isFinite));
  }
  assert.equal(sim.fanEvents.length,6);assert.equal(sim.savesFaced,6);
  sim.startMatch();assert.equal(sim.goalie.stops,0);assert.equal(sim.goalie.level,1);
});
test('ranked up keeper reacts sooner and covers a wider lane',()=>{
  const reaction=level=>{
    const sim=new Simulation();sim.goalie.level=level;
    sim.pucks=[{pos:[RINK.goal-5,.35,.74],vel:[26,0,0]}];updateGoalies(sim,DT);
    return sim.goalie.reaction;
  };
  assert.ok(reaction(3)<reaction(1));
  const s=new Simulation(),x=RINK.goal-1.17;
  const p={pos:[x+.11,.98,.71],vel:[25,0,0]};
  assert.equal(goalieSave(s,p,[x-.1,.98,.71]),false);
  s.goalie.level=3;
  assert.equal(goalieSave(s,p,[x-.1,.98,.71]),true);
});
test('close-range shot matrix has both real saves and beatable openings',()=>{
  let saves=0,goals=0;
  for(const z of [-4,-2,0,2,4])for(const charge of [0,1])for(const side of [-1,0,1]){
    const s=new Simulation();s.startMatch();s.match.phase='play';s.bots=[];
    s.player.pos=[RINK.goal-3,0,z];const p=s.pucks[0];
    Object.assign(p,{owner:'you',pos:s.blade(s.player)});s.chargeTime=charge;s.shootDown=true;
    s.step(DT,{side});for(let i=0;i<150&&s.match.phase==='play'&&!s.savesFaced;i++)s.step(DT);
    saves+=s.savesFaced;goals+=s.match.score[0];
  }
  // Goalies were eased after the Phase 1 playtest: 8 saves and 16 goals here, was 10 and 14.
  assert.ok(saves>=7&&goals>=7,`saves ${saves}, goals ${goals}`);
});
test('a visitor can walk from spawn to a counter, gate and exterior loop',()=>{
  const f=makeFan();
  assert.equal(nearestStall(f).atCounter,false);
  for(let i=0;i<69;i++)moveFan(f,1,0,DT);
  assert.equal(nearestStall(f).atCounter,true);
  for(let i=0;i<165;i++)moveFan(f,-1,0,DT);
  for(let i=0;i<203;i++)moveFan(f,0,1,DT);
  assert.ok(f.z>35);
  for(const k of stalls){
    assert.equal(walkable(k.x,k.z),false);
    assert.ok(walkable(k.x,k.counter));
    assert.equal(nearestStall({x:k.x,z:k.counter}).atCounter,true);
  }
  for(let i=-50;i<=50;i++){
    assert.ok(walkable(i,35)&&walkable(i,-35));
    if(Math.abs(i)<35)assert.ok(walkable(51,i)&&walkable(-51,i));
  }
  assert.ok(!walkable(0,13));assert.ok(walkable(0,15));
  assert.ok(fanCamera(f,null,DT).eye.every(Number.isFinite));
});
test('a thrown squid lands once, forces a turnover, and preserves the transaction history',()=>{
  const s=new Simulation();s.startMatch();s.match.phase='play';
  const f=new FanClub();const p=s.pucks[0];p.owner='you';p.pos=s.blade(s.player);
  f.buy('squid');f.use('squid',0,[0,3.3,36],s.player.pos);
  assert.equal(f.disrupt(s),'');
  for(let i=0;i<160;i++)f.update(DT);
  assert.match(f.disrupt(s),/Squid snag/);assert.equal(p.owner,null);assert.ok(s.player.stun>0);
  assert.equal(f.disrupt(s),'');
  f.update(20);const restored=new FanClub(f.save());
  assert.equal(restored.balance,90);assert.equal(restored.ledger[1].n,-35);
});
test('spectating puts the former human skater under bot control',()=>{
  const s=new Simulation();s.startMatch();s.spectating=true;
  const start=[...s.player.pos];for(let i=0;i<440;i++)s.step(DT,{draw:s.match.draw.live});
  assert.notDeepEqual(start,s.player.pos);assert.ok(s.match.clock<180);
});

test('spectator shootout can finish with a winner against upgraded goalies',()=>{
  const s=new Simulation();s.rng=1;s.startMatch();s.spectating=true;
  s.match.phase='shootout';s.match.timer=0;
  s.match.shootout={attempts:[0,0],goals:[0,0],team:0,active:false};
  for(let i=0;i<120*140&&s.match.phase!=='final';i++)s.step(DT);
  assert.equal(s.match.phase,'final');assert.ok([0,1].includes(s.match.winner));
});
