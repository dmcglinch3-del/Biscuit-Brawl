import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation,DT} from './simulation.js';
import {updateGoalies,goalieSave} from './goalies.js';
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
