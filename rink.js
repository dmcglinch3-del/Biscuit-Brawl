// Regulation NHL-size surface, in metres.
export const RINK={halfLength:30.48,halfWidth:12.955,corner:8.5,goal:26.82,
  blue:7.62,faceX:20.12,faceZ:6.7,boardInset:.28};
export const LIMIT_X=RINK.halfLength-RINK.boardInset;
export const LIMIT_Z=RINK.halfWidth-RINK.boardInset;
export function constrainPoint(p,v,inset=0,restitution=.22){
  const hx=RINK.halfLength-inset,hz=RINK.halfWidth-inset,r=RINK.corner-inset;
  const ax=Math.abs(p[0]),az=Math.abs(p[2]),sx=Math.sign(p[0])||1,sz=Math.sign(p[2])||1;
  let nx=0,nz=0,hit=false;
  if(ax>hx-r&&az>hz-r){
    const dx=ax-(hx-r),dz=az-(hz-r),d=Math.hypot(dx,dz);
    if(d>r){nx=sx*dx/d;nz=sz*dz/d;p[0]=sx*(hx-r+dx/d*r);p[2]=sz*(hz-r+dz/d*r);hit=true}
  }else if(ax>hx){p[0]=sx*hx;nx=sx;hit=true}
  else if(az>hz){p[2]=sz*hz;nz=sz;hit=true}
  if(hit){
    const out=v[0]*nx+v[2]*nz;
    if(out>0){v[0]-=(1+restitution)*out*nx;v[2]-=(1+restitution)*out*nz}
  }
  return hit;
}
// Skaters and loose body joints collide with the net frame, leaving a clear
// skating lane between the back of the net and the end boards.
export function constrainGoal(p,v,radius=.32){
  for(const dir of [-1,1]){
    const x=p[0]*dir-RINK.goal,z=p[2],lo=-radius,hi=1.05+radius,zw=1.22+radius;
    if(x<lo||x>hi||Math.abs(z)>zw||p[1]>1.62+radius)continue;
    const front=x-lo,back=hi-x,side=zw-Math.abs(z);
    if(side<front&&side<back){
      p[2]=(Math.sign(z)||1)*zw;if(v[2]*p[2]<0)v[2]*=-.25;
    }else{
      const isFront=front<back;p[0]=dir*(RINK.goal+(isFront?lo:hi));
      const outward=dir*(isFront?-1:1);
      if(v[0]*outward<0)v[0]*=-.25;
    }
  }
}

