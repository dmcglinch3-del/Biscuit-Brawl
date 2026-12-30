import {add,sub,mul,dot,clamp} from './geometry.js';
import {constrainPoint} from './rink.js';

export const lengthXZ=v=>Math.hypot(v[0],v[2]);
export function limitVector(v,max){
  const n=Math.hypot(...v);return n>max?mul(v,max/n):v;
}
// First intersection of a swept point and a capsule, including the end caps.
export function sweepCapsule(start,end,a,b,radius){
  const d=sub(end,start),ba=sub(b,a),oa=sub(start,a);
  const bb=dot(ba,ba),dd=dot(d,d),bd=dot(ba,d),bo=dot(ba,oa),od=dot(oa,d),oo=dot(oa,oa);
  const nearest=bb>1e-12?clamp(bo/bb,0,1):0;
  if(dot(sub(oa,mul(ba,nearest)),sub(oa,mul(ba,nearest)))<=radius*radius)return 0;
  if(dd<1e-12)return null;
  let best=Infinity;
  const A=bb*dd-bd*bd,B=bb*od-bo*bd,C=bb*oo-bo*bo-radius*radius*bb;
  const disc=B*B-A*C;
  if(A>1e-12&&disc>=0){
    const t=(-B-Math.sqrt(disc))/A,y=bo+t*bd;
    if(t>=0&&t<=1&&y>=0&&y<=bb)best=t;
  }
  for(const center of [a,b]){
    const o=sub(start,center),q=dot(o,d),c=dot(o,o)-radius*radius,h=q*q-dd*c;
    if(h<0)continue;
    const t=(-q-Math.sqrt(h))/dd;if(t>=0&&t<=1)best=Math.min(best,t);
  }
  return Number.isFinite(best)?best:null;
}
// Relative-motion sweep for a translating blade or save collider.
export function sweepMovingCapsule(start,end,a0,b0,a1,b1,radius){
  const da=sub(a1,a0),db=sub(b1,b0),motion=mul(add(da,db),.5);
  return sweepCapsule(start,sub(end,motion),a0,b0,radius);
}
// The rink is convex. Find the first board contact, then consume remaining time.
// bounce: how much of the puck's speed into the boards turns around (1.78 off the boards;
// the frozen pond passes a function of the contact point, since snow and logs differ).
export function movePuckOnRink(p,dt,bounce=1.78){
  let remaining=dt;
  for(let i=0;i<3&&remaining>1e-7;i++){
    const start=[...p.pos],end=add(start,mul(p.vel,remaining)),probe=[...end];
    if(!constrainPoint(probe,[0,0,0],.12,0)){p.pos=end;break}
    let lo=0,hi=1;
    for(let j=0;j<18;j++){
      const mid=(lo+hi)*.5,q=add(start,mul(sub(end,start),mid));
      if(constrainPoint(q,[0,0,0],.12,0))hi=mid;else lo=mid;
    }
    const outside=add(start,mul(sub(end,start),hi)),inside=[...outside];
    constrainPoint(inside,[0,0,0],.12,0);
    const dx=outside[0]-inside[0],dz=outside[2]-inside[2],len=Math.hypot(dx,dz);
    if(len<1e-12){p.pos=inside;break}
    const n=[dx/len,0,dz/len],t=[-n[2],0,n[0]],vn=dot(p.vel,n);
    p.pos=inside;
    if(vn<=0)break;
    const normalImpulse=(typeof bounce==='function'?bounce(inside):bounce)*vn,spin=p.spin||0,r=.115;
    const slip=dot(p.vel,t)-spin*r;
    const jt=clamp(-slip/3,-.12*normalImpulse,.12*normalImpulse);
    p.vel=add(sub(p.vel,mul(n,normalImpulse)),mul(t,jt));
    p.spin=clamp(spin-2*jt/r,-100,100);
    remaining*=1-hi;
  }
}
