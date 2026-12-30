import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation,DT} from './simulation.js';
import {RINK} from './rink.js';
import {forward,right} from './geometry.js';
import {updateGoalies} from './goalies.js';
import {trickRead,michiganZone,SPIN_TIME,TWEEN_WINDOW,JUGGLE_PERIOD} from './tricks.js';
import {captureState,restoreState} from './prediction.js';

// The player carries the puck toward the attacking net (+x) with no bots around.
function carry(opts={}){
  const sim=new Simulation();
  if(opts.match){sim.startMatch();sim.match.phase='play'}
  sim.bots=[];
  const s=sim.player;s.pos=opts.pos||[0,0,0];s.yaw=Math.PI/2;s.vel=[opts.speed??6,0,0];
  const p=sim.pucks[0];sim.pucks=[p];
  Object.assign(p,{owner:'you',lastTouch:'you',lock:0,vel:[...s.vel],pos:sim.blade(s)});
  return {sim,s,p};
}
const view=Math.PI/2;
const ahead=[1,0,0],back=[-1,0,0],left=forward(view+Math.PI/2);
function step(sim,input={},n=1){for(let i=0;i<n;i++)sim.step(DT,{viewYaw:view,...input})}
// Hold the shot button for a few ticks and let go: a quick wrist shot.
function shootNow(sim,input={}){step(sim,{...input,shoot:true},3);step(sim,input)}

test('deke plus a side direction spins, and a shot in the spin is a spinning backhand',()=>{
  const {sim,s,p}=carry();
  const side=right(s.yaw);
  step(sim,{move:side,deke:true});
  assert.equal(s.trick?.kind,'spin');
  step(sim,{move:side},Math.round(SPIN_TIME*.3/DT));
  assert.ok(Math.abs(s.spinYaw)>.3,'the skater turns');
  assert.equal(p.owner,'you','the puck stays on the stick through the turn');
  // Shot pressed early in the spin waits until the spin comes back around.
  shootNow(sim,{move:side});
  assert.equal(p.owner,'you');
  step(sim,{move:side},Math.round(SPIN_TIME/DT));
  assert.equal(p.owner,null);assert.equal(p.trick,'Spinning backhand');
  assert.ok(p.vel[0]>15,'the backhand still goes toward the net');
  assert.equal(s.trick,null);assert.equal(s.spinYaw,0);
  assert.ok(sim.feed.some(e=>e.type==='trick'&&e.kind==='Spinning backhand'));
});
test('a spinning carrier turns the puck away from a poke check',()=>{
  const {sim,s,p}=carry();
  const opp={...sim.player,id:'D',team:1,pos:[s.pos[0]+2,0,s.pos[2]],yaw:-Math.PI/2,vel:[0,0,0],poke:0,trick:null};
  sim.bots=[opp];
  step(sim,{move:right(s.yaw),deke:true});
  assert.equal(sim.tryPoke(opp),false);assert.equal(p.owner,'you');
});
test('deke plus forward pulls the puck between the skates for a quick between-the-legs shot',()=>{
  const {sim,s,p}=carry();
  step(sim,{move:ahead,deke:true});
  assert.equal(s.trick?.kind,'tween');
  step(sim,{move:ahead},6);
  const between=Math.hypot(p.pos[0]-s.pos[0],p.pos[2]-s.pos[2]);
  assert.ok(between<.3,'the puck sits between the skates');
  shootNow(sim,{move:ahead});
  assert.equal(p.trick,'Between the legs');assert.ok(p.vel[0]>12);
  // Wait past the window and the shot is an ordinary one.
  const late=carry();
  step(late.sim,{move:ahead,deke:true});
  step(late.sim,{move:ahead},Math.round((TWEEN_WINDOW+.1)/DT));
  assert.equal(late.s.trick,null);
  shootNow(late.sim,{move:ahead});
  assert.equal(late.p.owner,null);assert.equal(late.p.trick,null);
});
test('deke plus back lifts the puck onto the blade where pokes cannot reach it',()=>{
  const {sim,s,p}=carry({speed:2});
  step(sim,{move:back,deke:true});
  assert.equal(s.trick?.kind,'cradle');
  step(sim,{},Math.round(.4/DT));
  assert.ok(p.pos[1]>.9,'the puck rides up on the blade');
  const opp={...sim.player,id:'D',team:1,pos:[s.pos[0]+1.6,0,s.pos[2]],yaw:-Math.PI/2,vel:[0,0,0],poke:0,trick:null};
  sim.bots=[opp];
  assert.equal(sim.tryPoke(opp),false);assert.equal(p.owner,'you');
  // A second deke sets the puck back down.
  step(sim,{deke:true});
  assert.equal(s.trick,null);step(sim,{},2);assert.ok(p.pos[1]<.2);
});
test('a lifted puck tucked in beside the net is a Michigan goal',()=>{
  const {sim,s,p}=carry({match:true,speed:0,pos:[RINK.goal-1.15,0,2.3]});
  // Pull the goalie off the post so the tuck is open.
  sim.goalies=[];
  step(sim,{move:back,deke:true});
  step(sim,{},Math.round(.35/DT));
  assert.ok(michiganZone(s,p.pos));
  shootNow(sim);
  for(let i=0;i<120&&sim.match.phase==='play';i++)step(sim);
  assert.equal(sim.match.phase,'goal');assert.equal(sim.match.trick,'Michigan');
  assert.ok(sim.feed.some(e=>e.type==='goal'&&e.trick==='Michigan'&&e.who==='you'));
});
test('lifting with S keeps you in Michigan range instead of skating you backward',()=>{
  // A player standing beside the net taps S a moment early, presses deke and keeps holding S.
  const {sim,s,p}=carry({match:true,speed:0,pos:[RINK.goal-1.8,0,2.2]});
  sim.goalies=[];
  step(sim,{move:back},Math.round(.15/DT));
  step(sim,{move:back,deke:true});
  assert.equal(s.trick?.kind,'cradle');
  step(sim,{move:back},Math.round(.45/DT));
  assert.ok(RINK.goal-s.pos[0]<2.6,'skater is still beside the net: '+(RINK.goal-s.pos[0]).toFixed(2)+' m out');
  assert.ok(michiganZone(s,p.pos),'the lifted puck is in Michigan range');
  shootNow(sim,{move:back});
  assert.equal(sim.feed.filter(e=>e.type==='trick').at(-1)?.kind,'Michigan');
});
test('Michigans score as often from either side of the net',()=>{
  // Playtest: from one side the goalie caught every tuck; from the other every one went in.
  const rate=z=>{
    let goals=0;
    for(let seed=1;seed<=24;seed++){
      const {sim,s,p}=carry({match:true,speed:0,pos:[RINK.goal-1.9,0,z]});
      sim.rng=(seed*2654435761)>>>0;
      step(sim,{back:true,deke:true});step(sim,{back:true},Math.round(.35/DT));
      shootNow(sim,{back:true});
      for(let i=0;i<120&&sim.match.phase==='play';i++)step(sim);
      // Only a Michigan counts: a plain lacrosse shot that scores must not prop the rate up.
      if(sim.match.phase==='goal'&&sim.match.trick==='Michigan')goals++;
    }
    return goals;
  };
  const left=rate(-2),right=rate(2);
  assert.ok(left>=6&&left<=20&&right>=6&&right<=20,'goals from each side '+left+' / '+right);
  assert.ok(Math.abs(left-right)<=5,'goals from each side '+left+' / '+right);
});
test('a goalie hugging the post can still smother some Michigans',()=>{
  let saves=0,goals=0;
  for(let seed=1;seed<=24;seed++){
    const {sim,s,p}=carry({match:true,speed:0,pos:[RINK.goal-1.15,0,2.3]});
    sim.rng=(seed*2654435761)>>>0;
    step(sim,{move:back,deke:true});
    for(let i=0;i<Math.round(.6/DT);i++)step(sim);
    const g=sim.goalies[0];g.pos[2]=1.05;
    shootNow(sim);
    for(let i=0;i<120&&sim.match.phase==='play'&&p.vel[0]>=0;i++)step(sim);
    if(sim.match.phase==='goal')goals++;else if(g.saveKind==='Post hug')saves++;
  }
  assert.ok(saves>=5&&goals>=5,'saves '+saves+' goals '+goals);
});
test('deke with no direction juggles the puck, and a shot while it is up bats it',()=>{
  const {sim,s,p}=carry({speed:1});
  step(sim,{deke:true,dekeHeld:true});
  assert.equal(s.trick?.kind,'juggle');
  let peak=0;
  for(let i=0;i<Math.round(JUGGLE_PERIOD*3.2/DT);i++){step(sim,{dekeHeld:true});peak=Math.max(peak,p.pos[1])}
  assert.ok(peak>.7,'the puck pops up off the blade');
  assert.ok(s.trick.bounces>=3);assert.equal(p.owner,'you');
  // Wait for the top of a bounce, then swing.
  for(let i=0;i<120&&p.pos[1]<.7;i++)step(sim,{dekeHeld:true});
  step(sim,{dekeHeld:true,shoot:true},2);step(sim,{dekeHeld:true});
  assert.equal(p.trick,'Batted puck');assert.equal(p.owner,null);
  // Letting go of the deke key settles the puck at the next touch.
  const calm=carry({speed:1});
  step(calm.sim,{deke:true,dekeHeld:true});
  step(calm.sim,{},Math.round(JUGGLE_PERIOD*1.2/DT));
  assert.equal(calm.s.trick,null);assert.equal(calm.p.owner,'you');
  step(calm.sim);
  assert.ok(Math.abs(calm.p.pos[1]-.1)<.02,'the puck is back on the ice, at '+calm.p.pos[1]);
});
test('goalies read trick shots a beat late',()=>{
  const reaction=trick=>{
    const sim=new Simulation();
    sim.pucks=[{pos:[RINK.goal-5,.35,.4],vel:[26,0,0],trick}];updateGoalies(sim,DT);
    return sim.goalie.reaction;
  };
  assert.ok(trickRead({trick:'Michigan'})>0);assert.equal(trickRead({trick:null}),0);
  assert.ok(reaction('Between the legs')>reaction(null)+.05);
});
test('getting knocked down mid-trick drops the puck, and trick state survives snapshots',()=>{
  const {sim,s,p}=carry({speed:2});
  step(sim,{move:back,deke:true});step(sim,{},20);
  const snap=captureState(sim);
  s.stun=1;step(sim);
  assert.equal(s.trick,null);
  restoreState(sim,snap);
  assert.equal(sim.player.trick.kind,'cradle');assert.ok(sim.player.trickLift>0);
});

test('a whistle clears any trick, so nobody starts the faceoff mid-spin',()=>{
  const {sim,s}=carry({match:true});
  const side=right(s.yaw);
  step(sim,{move:side,deke:true});
  assert.equal(s.trick?.kind,'spin');
  step(sim,{move:side},10);
  assert.ok(Math.abs(s.spinYaw)>0);
  // A net comes off: whistle, stoppage, then the faceoff reset.
  sim.match.stop={reason:'net',delay:0};
  step(sim,{},2);
  assert.equal(sim.match.phase,'stoppage');
  for(let i=0;i<400&&sim.match.phase==='stoppage';i++)step(sim);
  assert.equal(sim.match.phase,'faceoff');
  assert.equal(s.trick,null);assert.equal(s.spinYaw,0);assert.equal(s.trickLift,0);
});
