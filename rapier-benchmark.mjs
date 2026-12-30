// Optional development benchmark. Rapier is deliberately not a runtime dependency.
import {performance} from 'node:perf_hooks';
import {movePuckOnRink} from './physics.js';
import {RINK} from './rink.js';
let R;
const customOnly=process.argv.includes('--custom-only');
const dt=1/120;
const custom=steps=>{
  let p;
  for(let i=0;i<steps;i++){
    if(i%30===0)p={pos:[0,.1,11.5],vel:[2,0,35],spin:0};
    movePuckOnRink(p,dt);
  }
  return p.vel[2];
};
const measure=fn=>{
  fn(1200);const runs=[];let finalVelocity;
  for(let i=0;i<5;i++){const t=performance.now();finalVelocity=fn(12000);runs.push(performance.now()-t)}
  runs.sort((a,b)=>a-b);return {medianMs:runs[2],finalVelocity};
};
if(customOnly)console.table({custom:measure(custom)});
if(!customOnly)try{
  const module=await import('@dimforge/rapier3d-compat');
  R=module.default||module;await R.init();
}catch(error){
  R=null;
  console.error('Rapier unavailable. Install @dimforge/rapier3d-compat in this folder to run the optional benchmark.');
  process.exitCode=1;
}
if(R){
  const world=new R.World({x:0,y:0,z:0});world.timestep=dt;
  for(const sign of [-1,1]){
    const wall=world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(0,0,sign*(RINK.halfWidth+.115)));
    world.createCollider(R.ColliderDesc.cuboid(40,2,.12).setRestitution(.78).setFriction(.12),wall);
  }
  const body=world.createRigidBody(R.RigidBodyDesc.dynamic().setCcdEnabled(true));
  world.createCollider(R.ColliderDesc.cylinder(.038,.115).setRestitution(.78).setFriction(.12),body);
  const rapier=steps=>{
    for(let i=0;i<steps;i++){
      if(i%30===0){
        body.setTranslation({x:0,y:.1,z:11.5},true);
        body.setLinvel({x:2,y:0,z:35},true);body.setAngvel({x:0,y:0,z:0},true);
      }
      world.step();
    }
    return body.linvel().z;
  };
  console.table({custom:measure(custom),rapier:measure(rapier)});
  console.log('Single-puck straight-board microbenchmark. The solvers have different contact models.');
  world.free();
}
