import {add,sub,mul,dot,norm,forward,right,clamp,angleDelta,mix} from './geometry.js';
import {RINK,constrainPoint,constrainGoal} from './rink.js';
import {lengthXZ,limitVector} from './physics.js';
import {speedFactor,injuryLoad} from './hits.js';

// Resolve drive and blade-edge traction separately in the skater's frame.
export function updateSkating(sim,dt,input={}){
  if(!(dt>0)||!Number.isFinite(dt))return;
  const s=sim.player,move=[input.move?.[0]||0,0,input.move?.[2]||0],mag=Math.min(1,lengthXZ(move));
  const view=Number.isFinite(input.viewYaw)?input.viewYaw:s.yaw;
  const vf=forward(view),vr=right(view),f=forward(s.yaw),r=right(s.yaw);
  const longitudinal=dot(move,vf),rawSide=dot(move,vr),sp=lengthXZ(s.vel);
  // Ease keyboard edges in camera space, leaving forward drive and braking immediate.
  const steerRate=input.chargingCheck?7:rawSide*(s.steer||0)<0?15:11;
  s.steer=(s.steer||0)+(rawSide-(s.steer||0))*(1-Math.exp(-dt*steerRate));
  const lateral=s.steer;
  s.strideWeight=(s.strideWeight||0)+((mag>.05?1:0)-(s.strideWeight||0))*(1-Math.exp(-dt*7));
  const backwards=!!input.back||longitudinal<-.28;
  if(s.stamina<=0){s.stamina=0;s.exhausted=true}
  if(s.exhausted&&s.stamina>=.5)s.exhausted=false;
  s.sprint=!backwards&&!s.exhausted&&injuryLoad(s)<.5&&longitudinal>.66&&sp>7.5;
  if(mag<.035){
    s.vel=mul(s.vel,Math.exp(-.22*dt));s.drive=0;s.skid=false;
  }else{
    s.drive=clamp((s.drive||0)+dt*4,0,1);
    const maxSpeed=(backwards?6.8:s.sprint?12.6:8.3)*speedFactor(s);
    const steer=add(mul(vf,longitudinal),mul(vr,lateral));
    const desired=mul(norm(steer),maxSpeed*(Math.abs(longitudinal)>.1?mag:Math.min(mag,Math.abs(lateral))));
    const delta=sub(desired,s.vel),reverse=sp>1.2&&dot(norm(move),norm(s.vel))<-.55;
    const along=dot(delta,f),across=dot(delta,r);
    const drive=(reverse?17:mix(7,13,s.drive)) * dt;
    // An edge can redirect more force as speed rises, up to a traction limit.
    const grip=(reverse?19:Math.min(19,8+sp*.88))*dt*(input.chargingCheck?.76:1);
    const af=clamp(along,-drive,drive),ar=clamp(across,-grip,grip);
    const load=Math.hypot(af/(drive||1),ar/(grip||1));
    const scale=load>1?1/load:1;
    const dv=add(mul(f,af*scale),mul(r,ar*scale));
    s.vel=add(s.vel,dv);
    s.skid=reverse&&sp>3;
    // The edge may slip sideways, but it cannot create unlimited acceleration.
    s.edge=(s.edge||0)+(clamp(ar/(grip||1),-1,1)-(s.edge||0))*(1-Math.exp(-dt*10));
  }
  if(mag<.035)s.edge=(s.edge||0)*Math.exp(-dt*7);
  const target=view-clamp(lateral,-1,1)*(backwards?.28:.72);
  const err=angleDelta(s.yaw,target);
  const turnLimit=clamp(7.6-sp*.22,4.6,7.6)*(input.chargingCheck?.78:1);
  s.turnRate=(s.turnRate||0)+(clamp(err*8,-turnLimit,turnLimit)-(s.turnRate||0))*(1-Math.exp(-dt*23));
  s.yaw+=s.turnRate*dt;
  s.pos=add(s.pos,mul(s.vel,dt));
  // The simulation knows the arena's edge (boards, or the frozen pond's snowbank).
  if(sim.bound)sim.bound(s,dt);else{constrainPoint(s.pos,s.vel,RINK.boardInset,.16);constrainGoal(s.pos,s.vel)}
  if(lengthXZ(s.vel)>.25)s.stride+=dt*(3+lengthXZ(s.vel)*.85);
  // On fire (heat.js), sprinting costs nothing.
  if(s.sprint&&!(s.fire>0))s.stamina=Math.max(0,s.stamina-dt*.13);
  else s.stamina=Math.min(1,s.stamina+dt*.3);
}
