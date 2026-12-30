import {add,mul,cross,dot,sub} from './geometry.js';
// Where Harbor Park's Jumbotron screens hang. The arena mesh, the replay quads and the inset all
// read these, so the picture always lands on the box it belongs to.
//
// The skater camera looks down the length of the rink (along x) and tilts down at the ice, so a
// screen that faces the side stands, or hangs high over center ice, is never in its view. The
// center-hung box now has a screen on each of its four faces and hangs a little lower, and each
// end of the arena has a big screen over the end stands, facing the ice.
export const SCREEN_ASPECT=560/204;
// The bottom stays above the highest the skater camera ever goes (backward skating lifts it to
// about 7.2 m), so the box can never come between the camera and anything on the ice.
export const CENTER_HUNG={y:8.5,half:2.3,height:2,screenWidth:4.2};
// Set into the middle of the banner over each end's stands (the banner is 19 m wide, its face at
// 46.53 m), kept to the banner's height so it hides no more of the rink from the concourse.
export const END_SCREEN={x:46.4,y:5.45,width:6.6};
const wing=(19-END_SCREEN.width-.12)/2;
// The banner either side of the screen, for the arena name.
export const END_WING={center:(END_SCREEN.width+.12+wing)/2,room:wing-.7,width:wing};
// A screen centered at `center`, facing along the level unit vector `normal`. Corners run
// bottom-left, bottom-right, top-right, top-left as seen by someone looking at it.
export function screenQuad(center,normal,width){
  const right=cross([-normal[0],0,-normal[2]],[0,1,0]),w=width/2,h=width/SCREEN_ASPECT/2;
  const at=(a,b)=>add(center,add(mul(right,a),[0,b,0]));
  return [at(-w,-h),at(w,-h),at(w,h),at(-w,h)];
}
export function jumbotronScreens(){
  const c=CENTER_HUNG,out=c.half+.05,list=[];
  for(const n of [[0,0,1],[0,0,-1],[1,0,0],[-1,0,0]])list.push(screenQuad([n[0]*out,c.y,n[2]*out],n,c.screenWidth));
  for(const side of [1,-1])list.push(screenQuad([side*END_SCREEN.x,END_SCREEN.y,0],[-side,0,0],END_SCREEN.width));
  return list;
}
export const quadNormal=q=>{const n=cross(sub(q[1],q[0]),sub(q[3],q[0])),l=Math.hypot(...n);return mul(n,1/l)};
export const facing=(q,eye)=>{
  const c=q.reduce((a,p)=>add(a,mul(p,.25)),[0,0,0]);
  return dot(quadNormal(q),sub(eye,c))>0;
};
function toScreen(p,m,w,h){
  const v=[0,0,0,0];for(let i=0;i<4;i++)v[i]=m[i]*p[0]+m[4+i]*p[1]+m[8+i]*p[2]+m[12+i];
  return v[3]>.05?[(v[0]/v[3]*.5+.5)*w,(-v[1]/v[3]*.5+.5)*h]:null;
}
// The biggest screen that faces the camera and sits wholly in view below `top` (the bar across
// the top of the page), as a pixel rectangle; null when none does.
export function screenInView(quads,vp,eye,w,h,top=0){
  let best=null;
  for(const q of quads){
    if(!facing(q,eye))continue;
    const ps=q.map(p=>toScreen(p,vp,w,h));
    if(ps.some(p=>!p))continue;
    const xs=ps.map(p=>p[0]),ys=ps.map(p=>p[1]);
    const r={x0:Math.min(...xs),x1:Math.max(...xs),y0:Math.min(...ys),y1:Math.max(...ys)};
    if(r.x0<0||r.x1>w||r.y0<top||r.y1>h)continue;
    if(!best||r.x1-r.x0>best.x1-best.x0)best=r;
  }
  return best;
}
// The replay inset sits at the top middle, which is where an arena screen shows when you skate
// toward it, so it would hide the very screen it copies. Slide it to whichever side of the screen
// has room clear of the HUD cards in `blocks` (pixel rectangles). Where neither side has room it
// stays put, unless the arena screen is big enough to watch by itself; then it gives way (null).
export function insetSpot(inset,screen,w,blocks=[],pad=14){
  if(!screen)return inset;
  const hits=(a,b)=>a.x0<b.x1+pad&&a.x1>b.x0-pad&&a.y0<b.y1+pad&&a.y1>b.y0-pad;
  const at=x0=>({x0,x1:x0+inset.x1-inset.x0,y0:inset.y0,y1:inset.y1});
  if(!hits(inset,screen))return inset;
  const options=[at(screen.x0-pad-(inset.x1-inset.x0)),at(screen.x1+pad)]
    .filter(r=>r.x0>=8&&r.x1<=w-8&&!blocks.some(b=>hits(r,b)))
    .sort((a,b)=>Math.abs(a.x0-inset.x0)-Math.abs(b.x0-inset.x0));
  if(options.length)return options[0];
  return screen.x1-screen.x0>=.6*(inset.x1-inset.x0)?null:inset;
}
