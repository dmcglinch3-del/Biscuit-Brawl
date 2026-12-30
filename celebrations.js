import {add,sub,mul,norm,forward,right,clamp,angleDelta} from './geometry.js';
import {RINK,STRAIGHT,benchAt,constrainPoint,constrainGoal} from './rink.js';

// Phase 2: signature celebrations. The match is frozen while a goal is celebrated, so
// a celebration is a pose for the drawing only: where the scorer is, which way they face,
// and what their arms, legs and stick are doing, from the moment the goal went in.
export const CELEBRATIONS=[
  {id:'knee-slide',name:'Knee slide'},
  {id:'stick-ride',name:'Ride the stick'},
  {id:'glass-jump',name:'Jump into the glass'},
  {id:'fans',name:'Celebrate with the fans'}
];
// Each skater on the ice has a signature. You pick yours.
export const SIGNATURES={MORGAN:'stick-ride',RIVERA:'knee-slide',PARK:'glass-jump',SHAW:'fans',VALE:'knee-slide'};
export function signatureFor(id,pick){
  if(id==='you')return CELEBRATIONS.some(c=>c.id===pick)?pick:'knee-slide';
  return SIGNATURES[id]||'knee-slide';
}
export function nextCelebration(id){
  const i=CELEBRATIONS.findIndex(c=>c.id===id);
  return CELEBRATIONS[(i+1)%CELEBRATIONS.length].id;
}
export const celebrationName=id=>CELEBRATIONS.find(c=>c.id===id)?.name||CELEBRATIONS[0].name;
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t)};
const flat=v=>Math.hypot(v[0],v[2]);
const face=v=>Math.atan2(v[0],v[2]);
// The glass the scorer heads for: the nearer side, unless that's an open bench.
export function wallSpot(pos){
  let side=Math.sign(pos[2])||1;
  const x=clamp(pos[0],-STRAIGHT+1.2,STRAIGHT-1.2);
  if(benchAt(x,side*(RINK.halfWidth-.5)))side=-side;
  return {side,spot:[x,0,side*(RINK.halfWidth-.62)]};
}
// start: {pos,yaw,vel} of the scorer when the puck went in. t: seconds since then.
export function celebrationPose(kind,start,t){
  const speed=flat(start.vel||[0,0,0]);
  const dir=speed>1.5?norm([start.vel[0],0,start.vel[2]]):forward(start.yaw);
  const out={pos:[...start.pos],yaw:start.yaw,vel:[0,0,0],stride:t*4,pose:{},hype:false};
  if(kind==='knee-slide'){
    const v0=clamp(speed,5,9),stop=1.5,u=Math.min(t,stop),a=v0/stop;
    out.pos=add(start.pos,mul(dir,v0*u-.5*a*u*u));
    out.vel=mul(dir,Math.max(0,v0-a*u));
    out.yaw=start.yaw+angleDelta(start.yaw,face(dir))*smooth(t/.3);
    out.pose.kneel=smooth(t/.3);
    if(t>.9)out.pose.pump=Math.abs(Math.sin((t-.9)*7));
  }else if(kind==='stick-ride'){
    const v0=clamp(speed,3,6.5),k=.6;
    out.pos=add(start.pos,mul(dir,v0*(1-Math.exp(-k*t))/k));
    out.pos[1]=.05*Math.abs(Math.sin(t*9));
    out.vel=mul(dir,v0*Math.exp(-k*t));
    out.yaw=start.yaw+angleDelta(start.yaw,face(dir))*smooth(t/.4);
    out.pose.ride=smooth(t/.3);
    if(t>.8)out.pose.wave=1;
  }else{
    // Glass jump and the fan celebration both head for the glass first.
    const {side,spot}=wallSpot(start.pos),travel=1.1,k=smooth(t/travel);
    const path=sub(spot,start.pos);
    out.pos=add(start.pos,mul(path,k));
    out.vel=t<travel?mul(path,1/travel):[0,0,0];
    const toWall=flat(path)>.5?face(path):(side>0?0:Math.PI);
    out.yaw=start.yaw+angleDelta(start.yaw,t<travel*.7?toWall:(side>0?0:Math.PI))*smooth(t/.5);
    if(kind==='glass-jump'){
      const air=smooth((t-travel)/.3)*(1-smooth((t-2.1)/.4)*.85);
      out.pos[1]=.78*air;
      out.pos[2]+=side*.22*air;
      out.pose.arms=t>travel?1:0;
    }else{
      if(t>travel&&t<2)out.pose.bang=(t-travel)*14;
      if(t>=2)out.pose.arms=1;
      out.hype=t>travel;
    }
  }
  constrainPoint(out.pos,[0,0,0],.5,0);constrainGoal(out.pos,[0,0,0],.4);
  return out;
}
// A camera for each celebration, kept on the ice side of the glass.
export function celebrationCamera(kind,c,t){
  const at=add(c.pos,[0,1.25-(c.pose.kneel||0)*.35,0]);
  if(kind==='glass-jump'||kind==='fans'){
    const side=Math.sign(c.pos[2])||1;
    const eye=add(at,[2.2*Math.cos(t*.3),.65,-side*5.4]);
    return {eye,at};
  }
  // Out in front, looking back at the scorer as they come toward the camera.
  const f=forward(c.yaw),r=right(c.yaw);
  const eye=add(at,add(mul(f,4.2),add(mul(r,1.6*Math.cos(t*.5)),[0,.35,0])));
  constrainPoint(eye,[0,0,0],.6,0);
  return {eye,at};
}
