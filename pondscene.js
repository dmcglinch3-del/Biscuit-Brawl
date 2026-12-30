import {Batch,norm,cross} from './geometry.js';
import {RINK,BENCHES,BENCH_SIDE} from './rink.js';
import {BOXES,BOX_SIDE} from './penalties.js';
import {buildNet,buildCones,iceSurface,perimeter,crease,sign,fitScale,spectator} from './arena.js';
import {POND,edgeDistance,bankFoot,bankPeak,logAt} from './pond.js';

// Phase 7: the frozen pond, the third arena. A mountain lake frozen solid, with a rink-shaped
// patch shoveled clear in the middle. The snow thrown off the ice is the edge: a lumpy,
// hand-shoveled bank whose inner foot wanders in and out (pond.js gives it the same shape the
// physics uses). Log benches and tree-stump sin bins, a cabin on the shore with its chimney
// going, a dock, a bonfire, pines, and mountains past the far shore.
const rnd=i=>{const x=Math.sin(i*57.31+3.71)*43758.5453;return x-Math.floor(x)};
const SNOW='#f1f5fa',SNOW_SHADE='#dbe5ef',BARK='#6a4a33',BARK_DARK='#4b3424',PINE='#2a5544',PINE_DARK='#1f4436';
const LAKE='#9ec3d4',LAKE_DARK='#86afc3';
// The lake's shoreline: radius at an angle, wandering between about 46 and 60 metres.
export const shore=a=>({x:Math.cos(a)*(52+5*Math.sin(2*a+.6)+3*Math.sin(5*a+1.9)),z:Math.sin(a)*(36+4*Math.sin(3*a+2.2)+2.5*Math.sin(7*a+.3))});

function pine(b,x,z,h,seed){
  b.tube([x,-.05,z],[x,h*.3,z],h*.045,h*.035,'#5b3a26',6);
  for(let t=0;t<4;t++){
    const y0=h*(.18+t*.19),y1=y0+h*.34,r=h*(.34-t*.065)*(.9+rnd(seed+t)*.2);
    b.tube([x,y0,z],[x,y1,z],r,.04,t%2?PINE:PINE_DARK,8);
    b.tube([x,y0+h*.1,z],[x,y1-h*.02,z],r*.6,.03,SNOW,8);
  }
}
// The lake: grey-blue ice out to an irregular shore, with snow drifted across it in patches.
function lake(b){
  b.box([0,-.47,0],[260,.9,200],SNOW);
  const n=72,pts=[];
  for(let i=0;i<n;i++){const s=shore(i/n*Math.PI*2);pts.push([s.x,s.z])}
  for(let i=0;i<n;i++){
    const a=pts[i],c=pts[(i+1)%n];
    b.tri([0,-.012,0],[a[0],-.012,a[1]],[c[0],-.012,c[1]],i%3?LAKE:LAKE_DARK,[0,1,0],[0,1,0],[0,1,0]);
  }
  // Drifted snow on the lake ice, kept well clear of the shoveled rink.
  for(let i=0;i<34;i++){
    const a=rnd(i*3)*Math.PI*2,s=shore(a),k=.55+rnd(i*5)*.38,x=s.x*k,z=s.z*k;
    if(Math.abs(x)<RINK.halfLength+4&&Math.abs(z)<RINK.halfWidth+4)continue;
    b.disc(x,-.006,z,1.5+rnd(i*7)*3.5,.9+rnd(i*11)*2,i%2?SNOW:SNOW_SHADE,14);
  }
  // Pressure cracks in the lake ice.
  for(let i=0;i<22;i++){
    let x=(rnd(i*13)-.5)*90,z=(rnd(i*17)-.5)*64,a=rnd(i*19)*Math.PI*2;
    if(Math.abs(x)<RINK.halfLength+3&&Math.abs(z)<RINK.halfWidth+3)continue;
    for(let k=0;k<5;k++){
      const l=1+rnd(i*7+k)*2.2,x2=x+Math.cos(a)*l,z2=z+Math.sin(a)*l;
      b.line([x,-.008,z],[x2,-.008,z2],.03,'#e6f1f6');x=x2;z=z2;a+=(rnd(i*5+k)-.5)*1.2;
    }
  }
  // The shore: snow heaped where the lake meets the land, with reeds poking through.
  for(let i=0;i<n;i++){
    const a=i/n*Math.PI*2,s=shore(a),o=shore(a+.0001),t=norm([o.x-s.x,0,o.z-s.z]),out=[t[2],0,-t[0]];
    const h=.6+rnd(i*3)*.7;
    b.ellipsoid([s.x+out[0]*1.4,0,s.z+out[2]*1.4],[3.2,h,2.2],i%2?SNOW:SNOW_SHADE,10,5,[t,[0,1,0],out]);
    if(i%3===0)for(let k=0;k<6;k++){
      const rx=s.x-out[0]*(.3+rnd(i+k)*.6)+t[0]*(k-3)*.35,rz=s.z-out[2]*(.3+rnd(i+k)*.6)+t[2]*(k-3)*.35;
      b.tube([rx,0,rz],[rx+(rnd(i*k+1)-.5)*.2,.7+rnd(i*9+k)*.6,rz],.018,.01,k%2?'#a58a55':'#7d6a3e',3);
    }
  }
}
// Points along the rink line, about every `step` metres, with the outward normal and tangent.
function along(step){
  const path=perimeter(RINK.halfLength,RINK.halfWidth,RINK.corner),out=[];
  for(let i=0;i<path.length;i++){
    const a=path[i],c=path[(i+1)%path.length],len=Math.hypot(c[0]-a[0],c[1]-a[1]),n=Math.max(1,Math.round(len/step));
    for(let k=0;k<n;k++){
      const x=a[0]+(c[0]-a[0])*k/n,z=a[1]+(c[1]-a[1])*k/n,t=norm([c[0]-a[0],0,c[1]-a[1]]);
      out.push({x,z,t,n:edgeDistance(x,z).n});
    }
  }
  return out;
}
// The snowbank: one mound every 0.8 m around the rink, sized so its inner foot lands where
// pond.js starts the snow, with lumps and shovel marks on top.
function snowbank(b){
  for(const [i,p] of along(.8).entries()){
    // Sample a little inside the line, where the physics measures the foot.
    const ix=p.x-p.n[0]*.05,iz=p.z-p.n[2]*.05;
    if(logAt(ix,iz))continue;
    const foot=bankFoot(ix,iz),h=bankPeak(ix,iz),c=(foot-POND.outer)/2,w=(foot+POND.outer)/2;
    const cx=p.x-p.n[0]*c,cz=p.z-p.n[2]*c;
    b.ellipsoid([cx,0,cz],[.95,h,w],rnd(i*3)>.45?SNOW:SNOW_SHADE,10,6,[p.t,[0,1,0],p.n]);
    if(rnd(i*7)>.55){
      const k=.2+rnd(i*11)*.5;
      b.ellipsoid([cx+p.n[0]*k,h*.72,cz+p.n[2]*k],[.45+rnd(i)*.3,.28+rnd(i*5)*.18,.4],rnd(i*13)>.5?SNOW:SNOW_SHADE,8,5,[p.t,[0,1,0],p.n]);
    }
  }
  // Shovels and a scraper left standing in the bank.
  for(const [x,z,lean] of [[-14,1,.2],[12,1,-.25],[-24.5,-1,.18],[27.8,1,-.1]]){
    const zz=z*(RINK.halfWidth+.9),xx=Math.max(-RINK.halfLength+3,Math.min(RINK.halfLength-3,x));
    b.tube([xx,.3,zz],[xx+lean,1.5,zz+z*.1],.025,.025,BARK_DARK,5);
    b.box([xx+lean*1.08,1.58,zz+z*.1],[.18,.05,.05],'#1e2228');
    b.box([xx-lean*.05,.3,zz],[.46,.42,.05],x>0?'#c4363a':'#2f6fb8');
  }
}
// A log laid along the rink line: where the snow is cut away for the benches and sin bins.
function edgeLog(b,x0,x1,side){
  const z=side*(RINK.halfWidth+.06);
  b.tube([x0-.4,.17,z],[x1+.4,.17,z],.19,.17,BARK,8);
  for(let k=0;k<=Math.floor(x1-x0);k++)b.tube([x0+k+.3,.32,z],[x0+k+.55,.34,z],.03,.03,BARK_DARK,4);
  for(const x of [x0-.4,x1+.4])b.ellipsoid([x,.17,z],[.04,.18,.18],'#c79d6c',6,4);
}
// The benches: a log to sit on behind the edge log, team blankets, and a painted plank sign.
function benches(b){
  const hz=RINK.halfWidth,z=BENCH_SIDE;
  for(const bench of BENCHES){
    const cx=(bench.x0+bench.x1)/2,w=bench.x1-bench.x0,team=bench.team?'#c62525':'#103eb2';
    edgeLog(b,bench.x0,bench.x1,z);
    b.disc(cx,-.004,z*(hz+1.6),w/2+.8,1.7,'#e3ebf3',18);
    b.tube([bench.x0+.2,.24,z*(hz+1.35)],[bench.x1-.2,.24,z*(hz+1.35)],.25,.23,BARK,8);
    for(const x of [bench.x0+.7,cx,bench.x1-.7])b.box([x,.12,z*(hz+1.35)],[.3,.24,.6],BARK_DARK);
    b.box([cx,.49,z*(hz+1.35)],[w-1.8,.04,.5],team);
    // A plank sign on two stakes, and a snow wall behind to keep the wind off.
    for(const x of [cx-1.2,cx+1.2])b.tube([x,0,z*(hz+2.4)],[x,1.55,z*(hz+2.4)],.04,.04,BARK_DARK,5);
    b.box([cx,1.35,z*(hz+2.37)],[3,.5,.06],'#c9a46e');
    sign(b,bench.team?'EMBER':'HARBOR',[cx,1.35,z*(hz+2.33)],[-z,0,0],[0,1,0],.075,team);
    for(let x=bench.x0-.4;x<=bench.x1+.4;x+=1.1)b.ellipsoid([x,0,z*(hz+3.1)],[.8,.75+rnd(x*3)*.3,.6],rnd(x)>.5?SNOW:SNOW_SHADE,8,5);
    // Boots and a thermos by the bench.
    for(let k=0;k<3;k++)b.box([bench.x0+1+k*.5,.13,z*(hz+2)],[.18,.26,.32],k%2?'#3a2f2a':'#6b4a2f');
    b.tube([bench.x1-.6,0,z*(hz+1.95)],[bench.x1-.6,.36,z*(hz+1.95)],.07,.07,team,8);
  }
}
// Sin bins across the ice: two tree stumps per team behind the edge log, and a plank sign.
function sinBins(b){
  const hz=RINK.halfWidth,z=BOX_SIDE;
  for(const box of BOXES){
    const cx=(box.x0+box.x1)/2,col=box.team?'#d0453a':'#2f63b5';
    edgeLog(b,box.x0,box.x1,z);
    b.disc(cx,-.004,z*(hz+1.4),(box.x1-box.x0)/2+.6,1.5,'#e3ebf3',18);
    for(const slot of [0,1]){
      const x=cx+(slot-.5)*1.3,sz=z*(hz+1.15);
      b.tube([x,0,sz],[x,.44,sz],.3,.28,BARK,10);
      b.disc(x,.445,sz,.27,.27,'#c79d6c',14);b.ring(x,.447,sz,.17,.17,.02,'#a77d50',14);
    }
    b.tube([cx+1.9,0,z*(hz+2.1)],[cx+1.9,1.9,z*(hz+2.1)],.04,.04,BARK_DARK,5);
    b.box([cx+1.9,1.72,z*(hz+2.07)],[1.7,.64,.05],'#c9a46e');
    sign(b,'SIN BIN',[cx+1.9,1.82,z*(hz+2.03)],[-z,0,0],[0,1,0],.05,'#1e2228');
    sign(b,box.team?'EMBER':'HARBOR',[cx+1.9,1.58,z*(hz+2.03)],[-z,0,0],[0,1,0],.042,col);
  }
}
// Painted planks at center ice behind the bank, one on each side.
function planks(b){
  const hz=RINK.halfWidth;
  for(const side of [-1,1]){
    const txt=side>0?'POND HOCKEY':'BISCUIT BRAWL',x=side>0?14:-15,z=side*(hz+2.6);
    for(const dx of [-1.6,1.6])b.tube([x+dx,0,z],[x+dx,1.6,z],.05,.05,BARK_DARK,5);
    b.box([x,1.25,z],[3.8,.62,.07],'#c9a46e');
    sign(b,txt,[x,1.25,z-side*.04],[-side,0,0],[0,1,0],fitScale(txt,3.5,.08),side>0?'#2a5f99':'#c4363a');
  }
}
// The cabin on the +x shore: log walls, a snowy roof, warm windows, smoke from the chimney.
function cabin(b){
  const cx=49,cz=-9,w=7,d=6,h=3.2;
  for(let k=0;k<8;k++){
    const y=.2+k*.4;
    b.tube([cx-w/2,y,cz-d/2],[cx-w/2,y,cz+d/2],.21,.21,k%2?BARK:BARK_DARK,6);
    b.tube([cx+w/2,y,cz-d/2],[cx+w/2,y,cz+d/2],.21,.21,k%2?BARK:BARK_DARK,6);
    b.tube([cx-w/2,y,cz-d/2],[cx+w/2,y,cz-d/2],.21,.21,k%2?BARK_DARK:BARK,6);
    b.tube([cx-w/2,y,cz+d/2],[cx+w/2,y,cz+d/2],.21,.21,k%2?BARK_DARK:BARK,6);
  }
  const top=h+2.1;
  for(const s of [-1,1]){
    const lo=[cx+s*(w/2+.5),h],dx=cx-lo[0],dy=top-lo[1],len=Math.hypot(dx,dy);
    const u=[0,0,1],v=[dx/len,dy/len,0],n=cross(u,v),mid=[(lo[0]+cx)/2,(lo[1]+top)/2,cz];
    b.box(mid,[d+.8,len,.22],'#3a3f4a',[u,v,n]);
    b.box([mid[0]+(s>0?1:-1)*.12*Math.abs(n[0]),mid[1]+.12,mid[2]],[d+.9,len*.95,.1],SNOW,[u,v,n]);
  }
  for(const s of [-1,1])b.tri([cx-w/2,h,cz+s*d/2],[cx+w/2,h,cz+s*d/2],[cx,top,cz+s*d/2],BARK,[0,0,s],[0,0,s],[0,0,s]);
  for(const z of [cz-1.5,cz+1.5]){b.box([cx-w/2-.22,1.7,z],[.06,1,1.1],'#efe3c4');b.box([cx-w/2-.25,1.7,z],[.03,.85,.95],'#ffd27a')}
  b.box([cx-w/2-.22,1.1,cz],[.06,2.1,1],'#7a4a2c');
  b.box([cx+1.4,top+.2,cz+1.5],[.8,2.4,.8],'#7f7a74');
  for(let k=0;k<6;k++)b.ellipsoid([cx+1.4-k*.5,top+1.7+k*.9,cz+1.5+k*.15],[.35+k*.16,.3+k*.12,.35+k*.16],k%2?'#d9dde2':'#c3c9d0',8,5);
  // A woodpile and a sled by the door.
  for(let k=0;k<9;k++)b.tube([cx-w/2-.6,.15+Math.floor(k/3)*.28,cz+2.2+(k%3)*.28],[cx-w/2-1.8,.15+Math.floor(k/3)*.28,cz+2.2+(k%3)*.28],.13,.13,k%2?BARK:'#8a6646',6);
  b.box([cx-w/2-1.5,.12,cz-2.6],[1.4,.08,.6],'#c4363a');
}
// A dock running out onto the lake from the -z shore, and an ice-fishing shack nearby.
function dock(b){
  const x=-10,z0=-31,z1=-24.5;
  b.box([x,.35,(z0+z1)/2],[2.2,.12,z1-z0],'#9b6a43');
  for(let z=z0;z<=z1;z+=1.6)for(const dx of [-1,1])b.tube([x+dx,-.3,z],[x+dx,.55,z],.08,.08,BARK_DARK,6);
  b.box([x,.43,(z0+z1)/2],[2.2,.03,z1-z0],SNOW_SHADE);
  const sx=20,sz=-25;
  b.box([sx,1.05,sz],[2.2,2.1,2.4],'#2f6f8f');b.box([sx,2.18,sz],[2.5,.16,2.7],SNOW);
  b.box([sx-1.11,.95,sz],[.04,1.8,.8],'#d8b26a');b.disc(sx-2,-.003,sz+1.4,.22,.22,'#24475c',10);
}
// A bonfire on the -x shore with stumps and a few fans watching from the bank.
function bonfire(b){
  const fx=-44,fz=10;
  for(let k=0;k<10;k++){const a=k*Math.PI/5;b.box([fx+Math.cos(a),.12,fz+Math.sin(a)],[.42,.26,.42],'#7a7f86')}
  b.disc(fx,.06,fz,.75,.75,'#ff8a2a');b.disc(fx,.08,fz,.45,.45,'#ffd65a');
  for(const a of [0,1.2,2.3])b.tube([fx+Math.cos(a)*.6,.18,fz+Math.sin(a)*.6],[fx-Math.cos(a)*.6,.3,fz-Math.sin(a)*.6],.08,.08,'#4a3222',6);
  for(const [i,a] of [.4,1.6,2.8,4].entries()){
    const x=fx+Math.cos(a)*2.2,z=fz+Math.sin(a)*2.2;
    b.tube([x,0,z],[x,.42,z],.26,.24,BARK,8);spectator(b,x,.42,z,i*29+3,Math.sign(Math.cos(a))||1);
  }
  // Fans standing on the bank along the sides, out of the way of the benches and sin bins.
  for(const [i,[x,side]] of [[-16,1],[-19,1],[10,1],[17,1],[-17,-1],[16,-1],[18.5,-1]].entries())
    spectator(b,x,.15,side*(RINK.halfWidth+3.4),i*17+5,side);
}
// Mountains past the far shore, inside the camera's far plane.
function mountains(b){
  for(let i=0;i<16;i++){
    const a=i/16*Math.PI*2+rnd(i)*.2,rx=104+rnd(i*3)*10,rz=86+rnd(i*5)*10,x=Math.cos(a)*rx,z=Math.sin(a)*rz;
    const h=26+rnd(i*7)*24,r=22+rnd(i*11)*12;
    b.tube([x,-1,z],[x,h,z],r,.6,i%2?'#56667d':'#4a5a70',12);
    b.tube([x,h*.62,z],[x,h+.2,z],r*.38+.4,.5,SNOW,12);
  }
}
function trees(b){
  const list=[];
  for(let i=0;i<64;i++){
    const a=i/64*Math.PI*2+rnd(i*3)*.05,s=shore(a),k=1.1+rnd(i*5)*.35;
    list.push([s.x*k,s.z*k,6+rnd(i*7)*7]);
  }
  for(let i=0;i<30;i++){const a=rnd(i*13)*Math.PI*2,s=shore(a),k=1.5+rnd(i*17)*.4;list.push([s.x*k,s.z*k,8+rnd(i*19)*6])}
  for(const [i,[x,z,h]] of list.entries()){
    // Keep the cabin, the dock and the bonfire clear.
    if(Math.hypot(x-49,z+9)<8||Math.hypot(x+10,z+33)<5||Math.hypot(x+44,z-10)<6)continue;
    pine(b,x,z,h,i*11);
  }
}
export function buildPond(){
  const b=new Batch();
  lake(b);
  // The shoveled rink: brighter, smoother ice than the lake around it, with the lines painted on.
  iceSurface(b,{crest:false,ice:'#cfe7ef',scratches:1100});
  crease(b,-RINK.goal,-1);crease(b,RINK.goal,1);
  snowbank(b);benches(b);sinBins(b);planks(b);cabin(b);dock(b);bonfire(b);trees(b);mountains(b);
  return {solid:b,glass:new Batch(),nets:[buildNet(-1),buildNet(1)],cones:buildCones()};
}
