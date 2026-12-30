import {clamp} from './geometry.js';
import {RINK,STRAIGHT,constrainPoint,escapeBound,benchAt,sinBinAt} from './rink.js';

// Phase 7: the frozen pond. Nobody built boards out here: the ice was shoveled clear in the
// shape of a rink, and the snow piled up around it is the boundary. The bank's inner edge
// wanders in and out along its length (it was shoveled by hand), and snow is soft:
// - a puck that slides into the bank slows down hard, dies against the packed snow at the
//   rink line instead of bouncing back, and slides back out down the slope;
// - a skater who drifts into the bank wades and slows, and stops against it without a rebound;
// - at the benches and sin bins the snow is cut away and a log lies along the edge instead,
//   which pucks and skaters do bounce off, a little.
// The pond keeps the same rink-shaped playing area (rink.js), so the nets, faceoff dots,
// goalies, the Zamboni and the AI all work as they do in the other arenas.
export const POND={
  footMin:.35,footMax:1.05,  // how far inside the rink line the snow starts
  outer:2.2,                 // how far outside the line the bank runs before the snow is flat
  heightMin:.5,heightMax:.9, // the bank's height
  skaterDrag:5.5,skaterPlow:9,skaterPush:4,
  puckDrag:9,puckPlow:14,puckPush:3.2,
  snowBounce:1.06,logBounce:1.45,skaterLog:.2
};
const hx=RINK.halfLength,hz=RINK.halfWidth,r=RINK.corner;
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t)};
// Distance from a point to the rink line, positive on the ice, with the outward normal there.
export function edgeDistance(x,z){
  const ax=Math.abs(x),az=Math.abs(z),cx=hx-r,cz=hz-r,sx=Math.sign(x)||1,sz=Math.sign(z)||1;
  if(ax>cx&&az>cz){
    const dx=ax-cx,dz=az-cz,d=Math.hypot(dx,dz)||1;
    return {d:r-d,n:[sx*dx/d,0,sz*dz/d]};
  }
  return hx-ax<hz-az?{d:hx-ax,n:[sx,0,0]}:{d:hz-az,n:[0,0,sz]};
}
// Where along the rink line a point is, as an angle around center ice.
const around=(x,z)=>Math.atan2(z/hz,x/hx);
// 0..1 noise that wanders smoothly around the rink.
const wander=(a,k)=>.5+.25*Math.sin(3*a+1.3+k)+.15*Math.sin(7*a+.4+k*2)+.1*Math.sin(13*a+2.1+k*3);
// The benches and sin bins: the snow is cleared away and a log lies along the edge.
export const logAt=(x,z)=>!!benchAt(x,z)||sinBinAt(x,z);
// How far inside the rink line the snow starts: 0 where a log is the edge. Shallower behind
// the nets, so the lane between the net and the end of the rink stays open.
export function bankFoot(x,z){
  if(logAt(x,z))return 0;
  const end=1-.45*smooth((Math.abs(x)-STRAIGHT)/(RINK.goal-STRAIGHT+1.2));
  return (POND.footMin+(POND.footMax-POND.footMin)*clamp(wander(around(x,z),0),0,1))*end;
}
export function bankPeak(x,z){
  return POND.heightMin+(POND.heightMax-POND.heightMin)*clamp(wander(around(x,z),4),0,1);
}
// Height of the snow at a point: an elliptical mound from the foot (inside the line) out to
// POND.outer past it. The scene draws the bank to this same profile.
export function bankHeight(x,z){
  const {d}=edgeDistance(x,z),foot=bankFoot(x,z);
  if(foot<=0||d>=foot||d<=-POND.outer)return 0;
  const c=(foot-POND.outer)/2,w=(foot+POND.outer)/2,t=(d-c)/w;
  return bankPeak(x,z)*Math.sqrt(Math.max(0,1-t*t));
}
// How deep into the snow a point on the ice is (0 on clear ice), and the outward normal.
export function snowDepth(x,z){
  const {d,n}=edgeDistance(x,z),foot=bankFoot(x,z);
  return {depth:foot>0?Math.max(0,foot-d):0,n,log:foot===0&&logAt(x,z)};
}
// A skater (or anything that skates) at the edge of the pond. Called after the position has
// moved this step. Returns how deep in the snow the skater is.
export function pondSkater(p,v,dt,inset=RINK.boardInset){
  const {depth,n,log}=snowDepth(p[0],p[2]);
  if(depth>0){
    const k=Math.exp(-POND.skaterDrag*depth*dt);v[0]*=k;v[2]*=k;
    const out=v[0]*n[0]+v[2]*n[2];
    if(out>0){const cut=out*(1-Math.exp(-POND.skaterPlow*depth*dt));v[0]-=n[0]*cut;v[2]-=n[2]*cut}
    v[0]-=n[0]*POND.skaterPush*depth*dt;v[2]-=n[2]*POND.skaterPush*depth*dt;
  }
  constrainPoint(p,v,inset,log?POND.skaterLog:0);
  return depth;
}
// Snow on a loose puck sliding along the ice. A puck in the air above the bank flies over it.
export function pondPuckDrag(p,dt){
  const {depth,n}=snowDepth(p.pos[0],p.pos[2]);
  if(depth<=0||p.pos[1]>.1+bankHeight(p.pos[0],p.pos[2]))return 0;
  const k=Math.exp(-POND.puckDrag*depth*dt);p.vel[0]*=k;p.vel[2]*=k;
  const out=p.vel[0]*n[0]+p.vel[2]*n[2];
  if(out>0){const cut=out*(1-Math.exp(-POND.puckPlow*depth*dt));p.vel[0]-=n[0]*cut;p.vel[2]-=n[2]*cut}
  // The bank's slope sends a resting puck back out onto the ice, even from the very toe of it.
  const push=POND.puckPush*(depth+.15)*dt;p.vel[0]-=n[0]*push;p.vel[2]-=n[2]*push;
  p.spin=(p.spin||0)*Math.exp(-dt*6*depth);
  return depth;
}
// How hard the edge sends a puck back where it hits: packed snow almost not at all, a log a bit.
export const pondBounce=pos=>logAt(pos[0],pos[2])?POND.logBounce:POND.snowBounce;
// A big hit at the side of the pond buries the skater in the snowbank: no boards to flip over,
// so the body plows into the bank and comes to rest on the snow.
export const DRIFT_LIMIT=RINK.halfWidth+1.25;
export function driftBound(p,v,radius,esc){
  escapeBound(p,v,radius,esc);
  const floor=bankHeight(p[0],p[2]);
  if(p[1]<floor+radius){p[1]=floor+radius;if(v[1]<0)v[1]*=.1}
}
