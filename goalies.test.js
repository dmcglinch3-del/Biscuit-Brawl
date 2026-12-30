import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation,DT} from './simulation.js';
import {updateGoalies,goalieSave,squareUp} from './goalies.js';
import {RINK} from './rink.js';
test('both goalies track shots and can make saves in free skate',()=>{
  const sim=new Simulation();
  for(const g of sim.goalies){
    const dir=g.goalDir;
    const p={pos:[dir*(RINK.goal-6),.5,.3],vel:[dir*12,0,0],owner:null,lock:0,lastTouch:'you'};
    sim.pucks=[p];
    for(let i=0;i<60;i++)updateGoalies(sim,DT);
    assert.ok(g.pos[2]>0&&Math.abs(g.pos[2])<=1.1);
    const plane=dir*(RINK.goal-1.17);
    const prev=[plane-dir*.05,.5,g.pos[2]];p.pos=[plane+dir*.05,.5,g.pos[2]];
    assert.equal(goalieSave(sim,p,prev),true);assert.ok(p.vel[0]*dir<0);
  }
});
test('target drill leaves the target net open',()=>{
  const sim=new Simulation();sim.startMode('targets');
  const plane=RINK.goal-1.17;
  const p={pos:[plane+.05,.5,0],vel:[20,0,0]};
  assert.equal(goalieSave(sim,p,[plane-.05,.5,0]),false);
});
test('goalie squares up to an angled puck carrier instead of hugging the near post',()=>{
  // A carrier 4.8 m out and 1.1 m wide used to pull the goalie to the near post,
  // leaving the far side open for nearly every angled shot.
  assert.ok(Math.abs(squareUp(1,[RINK.goal-4.8,0,-1.1]))<.35);
  assert.ok(squareUp(1,[RINK.goal-4.8,0,-1.1])<0);
  assert.ok(squareUp(-1,[-(RINK.goal-4.8),0,1.1])>0);
  // Right on the doorstep the goalie still seals the post.
  assert.ok(squareUp(1,[RINK.goal-.8,0,1.4])>=.99);
});
function angledShot(seed,corner){
  const sim=new Simulation();sim.rng=seed;sim.startMatch();sim.match.phase='play';sim.bots=[];
  const g=sim.goalies[0];sim.goalies=[g];
  const s=sim.player,z=(sim.random()<.5?-1:1)*(.8+sim.random()*.5);
  s.pos=[RINK.goal-4.8,0,z];s.yaw=Math.PI/2;
  const p=sim.pucks[0];Object.assign(p,{owner:'you',lastTouch:'you',lock:0,vel:[0,0,0]});
  for(let i=0;i<90;i++){p.pos=sim.blade(s);s.vel=[0,0,0];updateGoalies(sim,DT)}
  p.pos=sim.blade(s);
  const aim=[RINK.goal,0,corner(z)],d=[aim[0]-p.pos[0],0,aim[2]-p.pos[2]],l=Math.hypot(d[0],d[2]);
  sim.shoot(s,p,[d[0]/l,0,d[2]/l],28,2.2);
  const before=g.stops||0;
  for(let i=0;i<120&&sim.match.phase==='play';i++){sim.step(DT);if((g.stops||0)>before)return 'save'}
  return sim.match.phase==='goal'?'goal':'miss';
}
test('angled far-post shots are mostly saved now',()=>{
  let saves=0;
  for(let i=1;i<=40;i++)if(angledShot(i,z=>-Math.sign(z)*.75)==='save')saves++;
  assert.ok(saves>=34,'saved '+saves+' of 40');
});
function slotShot(seed,dist,corner,power){
  const sim=new Simulation();sim.rng=seed;sim.startMatch();sim.match.phase='play';sim.bots=[];
  const g=sim.goalies[0];sim.goalies=[g];
  const s=sim.player;s.pos=[RINK.goal-dist,0,(sim.random()-.5)*.6];s.yaw=Math.PI/2;
  const p=sim.pucks[0];Object.assign(p,{owner:'you',lastTouch:'you',lock:0,vel:[0,0,0]});
  for(let i=0;i<90;i++){p.pos=sim.blade(s);s.vel=[0,0,0];updateGoalies(sim,DT)}
  p.pos=sim.blade(s);const side=sim.random()<.5?-1:1;
  const d=[RINK.goal-p.pos[0],0,side*corner-p.pos[2]],l=Math.hypot(d[0],d[2]);
  sim.shoot(s,p,[d[0]/l,0,d[2]/l],power,1);
  const before=g.stops||0;
  for(let i=0;i<120&&sim.match.phase==='play';i++){sim.step(DT);if((g.stops||0)>before)return 'save'}
  return sim.match.phase==='goal'?'goal':'miss';
}
test('a hard shot from the slot aimed into the corner still beats the goalie',()=>{
  let goals=0;
  for(let i=1;i<=20;i++)if(slotShot(i,7,.95,36)==='goal')goals++;
  assert.ok(goals>=15,'scored '+goals+' of 20');
  // A lazy shot at the goalie's body is still saved.
  let saves=0;
  for(let i=1;i<=20;i++)if(slotShot(i,6,.4,28)==='save')saves++;
  assert.equal(saves,20);
});

test('a firm shot into the corner from the slot can score, not only a full slapshot',()=>{
  let goals=0;
  for(let i=1;i<=20;i++)if(slotShot(i,7,.9,30)==='goal')goals++;
  assert.ok(goals>=15,'scored '+goals+' of 20');
  // Shots that stay inside the posts' reach of a set goalie are still stopped.
  let saves=0;
  for(let i=1;i<=20;i++)if(slotShot(i,7,.7,34)==='save')saves++;
  assert.ok(saves>=15,'saved '+saves+' of 20');
});
