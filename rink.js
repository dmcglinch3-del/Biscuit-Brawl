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


// Phase 1 zones. Both team benches sit along the negative-z boards (Harbor is team 0).
// The benches have low boards and no glass; the straight sides carry glass panels.
export const STRAIGHT=RINK.halfLength-RINK.corner;
export const BENCHES=[{team:0,x0:-11,x1:-3},{team:1,x0:3,x1:11}];
export const BENCH_SIDE=-1,BENCH_SEAT=RINK.halfWidth+1.35,STANDS=16.05;
// Side stands: four rows of seats, 1.5 m deep, starting behind a walkway at ice level.
// These match the seats arena.js builds: row centers at 16.3 + 1.5 row, decks at .28 + .48 row.
export const STAND_FRONT=15.55,STAND_ROW=1.5,STAND_BACK=STAND_FRONT+3*STAND_ROW;
// Height a body comes to rest at, a distance az from center ice: walkway, then seat tops.
export function standFloor(az){
  if(az<STAND_FRONT)return 0;
  const row=Math.min(3,Math.floor((az-STAND_FRONT)/STAND_ROW));
  return .28+row*.48+.2;
}
// Backyard rink: snowbanks pushed up behind the plywood side boards. Height of the snow at
// distance az from center ice; the bank peaks about 1.7 m behind the boards. Flat where the
// benches (bench side) and the penalty boxes (the other side) sit. SIN_BINS matches BOXES in
// penalties.js, which can't be imported here (it imports this module).
export const SNOW_PEAK=RINK.halfWidth+1.7,SNOW_HALF=1.6,SNOW_HEIGHT=.72;
export const SIN_BINS=[{x0:-6.2,x1:-2.2},{x0:2.2,x1:6.2}];
export const sinBinAt=(x,z)=>Math.sign(z)===-BENCH_SIDE&&SIN_BINS.some(b=>x>=b.x0&&x<=b.x1);
export function snowTop(x,z){
  const az=Math.abs(z),d=(az-SNOW_PEAK)/SNOW_HALF;
  if(Math.abs(d)>=1||Math.abs(x)>STRAIGHT||benchAt(x,z)||sinBinAt(x,z))return 0;
  return SNOW_HEIGHT*(1-d*d);
}
export function benchAt(x,z){
  if(Math.sign(z)!==BENCH_SIDE)return null;
  return BENCHES.find(b=>x>=b.x0&&x<=b.x1)||null;
}
// While a launched body is airborne it leaves the rink through the open panel or bench gate.
export function escapeBound(p,v,radius,esc){
  const side=esc.side,az=p[2]*side;
  if(az>esc.limit-radius){p[2]=side*(esc.limit-radius);if(v[2]*side>0)v[2]*=-.2}
  p[0]=Math.min(STRAIGHT-radius,Math.max(-STRAIGHT+radius,p[0]));
  if(esc.kind==='bench'&&az>RINK.halfWidth+.7&&p[1]<.47+radius)p[1]=.47+radius;
  // Through the glass a body lands on the seats, where the camera can see it over the boards.
  if(esc.kind==='glass'){const floor=standFloor(Math.abs(p[2]));if(p[1]<floor+radius)p[1]=floor+radius}
  // Over the backyard boards a body lands in the snowbank.
  if(esc.kind==='snowbank'){const floor=snowTop(p[0],p[2]);if(p[1]<floor+radius)p[1]=floor+radius}
}
