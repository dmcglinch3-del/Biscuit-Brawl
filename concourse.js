import {add,mul,clamp,right,forward,angleDelta} from './geometry.js';
import {sign,fitScale} from './arena.js';
import {sweater,portrait} from './kit.js';

export const stalls=[];
for(const side of [-1,1])for(const d of [-1,1])for(const outside of [false,true]){
  const x=10*d,z=(outside?39:27)*side;
  stalls.push({x,z,side,outside,name:d<0?'Squid Shack':'Snack Bar',counter:z-side*2.4});
}
const floor=1.74;
export const floorAt=z=>clamp(.18+(Math.abs(z)-16)*.26,.18,floor);
export function walkable(x,z){
  const a=Math.abs(x),b=Math.abs(z);
  if(a>55||b>43)return false;
  if(b<22.48&&a<41.25&&!(a<1.18&&b>=14.6))return false;
  if(a<47.75&&Math.abs(b-32)<.84&&a>3.3)return false;
  if(b<32.8&&Math.abs(a-47)<.86&&b>3.3)return false;
  if(stalls.some(k=>Math.abs(x-k.x)<3.46&&Math.abs(z-k.z)<2))return false;
  return true;
}
export function makeFan(){
  return {x:-5.9,z:23.7,yaw:0,look:0,facing:0,step:0,motion:0,tv:false,cam:[0,0,0]};
}
export function moveFan(f,lr,fb,dt){
  f.yaw+=angleDelta(f.yaw,f.look)*(1-Math.exp(-dt*10));
  const v=add(mul(right(f.yaw),lr),mul(forward(f.yaw),fb)),n=Math.hypot(...v);
  const step=dt*7.3/Math.max(1,n);
  const x=f.x+v[0]*step,z=f.z+v[2]*step;
  if(walkable(x,f.z))f.x=x;
  if(walkable(f.x,z))f.z=z;
  if(n>.08)f.facing+=angleDelta(f.facing,Math.atan2(v[0],v[2]))*(1-Math.exp(-dt*16));
  f.motion+=(Math.min(n,1)-f.motion)*(1-Math.exp(-dt*12));f.step+=dt*11*f.motion;
}
export function nearestStall(f){
  const dist=k=>Math.hypot(k.x-f.x,k.counter-f.z);
  const list=stalls.filter(k=>k.outside===(Math.abs(f.z)>32||Math.abs(f.x)>47));
  const stall=list.sort((a,b)=>dist(a)-dist(b))[0];
  return {stall,dist:dist(stall),atCounter:Math.abs(f.x-stall.x)<3.25&&Math.abs(f.z-stall.counter)<1.95};
}
export function fanCamera(f,puck,dt){
  if(f.tv){
    const to=puck?.pos||[0,0,0];
    f.cam=add(mul(f.cam,Math.exp(-dt*6)),mul(to,1-Math.exp(-dt*6)));
    const x=clamp(f.cam[0],-24,24),z=f.cam[2];
    return {eye:[x*.86,9.9,16+z*.52],at:[x,.25,z*.91]};
  }
  const dir=forward(f.yaw),pos=[f.x,floorAt(f.z),f.z];
  const seats=Math.abs(f.z)<21.8&&Math.abs(f.x)<1.25;
  const ice=seats&&dir[2]*Math.sign(f.z)<-.7;
  const eye=add(pos,add(mul(dir,ice?-4:-6.6),[0,ice?4.8:7.4,0]));
  const at=add(pos,add(mul(dir,ice?6:1.3),[0,ice?.22:.46,0]));
  return {eye,at};
}
export function drawWalker(b,x,y,z,yaw,team,step,motion,cheer,main=false){
  const f=forward(yaw),r=right(yaw),up=[0,1,0],axes=[r,up,f];
  const swing=Math.sin(step)*motion;
  const at=(a,h,c)=>add([x,y+h,z],add(mul(f,c),mul(r,a)));
  const s={id:team?'PARK':'you',team};
  const bob=Math.abs(swing)*.07;
  if(main){
    b.ring(x,y+.042,z,.56,.56,.085,'#ffce39',24);
    sweater(b,s,at(0,.99+bob,0),axes);
    portrait(b,s,at(0,1.52+bob,0),axes,step,cheer);
  }else{
    b.ellipsoid(at(0,1,0),[.32,.38,.26],team?'#ef5034':'#2a75ce',8,5,axes);
    b.ellipsoid(at(0,1.5,0),[.259,.29,.26],'#c7895a',8,6);
    b.ellipsoid(at(0,1.68,0),[.277,.16,.275],team?'#ac202a':'#213c86',8,4);
    for(const d of [-1,1])b.ellipsoid(at(d*.091,1.51,.241),[.033,.049,.029],'#1d2035',6,4);
  }
  for(const d of [-1,1]){
    const hip=at(d*.15,.77,0),knee=at(d*.17,.43,.1+swing*.16*d),toe=at(d*.17,.10+Math.max(0,swing*d)*.15,.30*swing*d);
    b.tube(hip,knee,.146,.119,'#162642',7);b.tube(knee,toe,.121,.09,'#263656',7);
    b.ellipsoid(add(toe,mul(f,.07)),[.115,.102,.193],'#fff3ce',6,4,axes);
    const hand=at(d*(cheer?.55:.39),cheer?1.83:.68,cheer?.12:-.28*swing*d);
    b.tube(at(d*.32,1.17,0),hand,.137,.096,team?'#da3822':'#154ac6',7);
    b.ellipsoid(hand,[.113,.12,.118],'#ce8657',7,4);
  }
}
export function drawFans(b,f,team,clock,cheer,show){
  for(const side of [-1,1])for(let j=0;j<7;j++){
    const a=clock*(j%2?1.4:-1.6)+j*13.1+side*3;
    const x=((a%78+78)%78)-39,z=side*(j%3===0?35.2:23.24+(j%2)*.81);
    drawWalker(b,x,floor,z,j%2?Math.PI/2:-Math.PI/2,j%2,clock*6+j,.62,cheer&&j%2);
  }
  if(show)drawWalker(b,f.x,floorAt(f.z),f.z,f.facing,team,f.step,f.motion,cheer,true);
}
export function buildPlaza(b){
  const blue='#132e5e',cream='#fff3cf',gold='#ffb632',cyan='#40cfdc',wood='#ba7160';
  const box=(x,y,z,w,h,l,c)=>b.box([x,y,z],[w,h,l],c);
  box(0,-.48,0,122,.72,94,'#394866');
  for(const d of [-1,1]){
    box(0,floor-.14,d*33,113,.28,22,'#597185');
    box(d*48.75,floor-.14,0,15.5,.28,44,'#597185');
    for(let i=-5;i<=5;i++){
      if(i===0)continue;
      const x=8*i;
      for(const q of [-1,1]){
        box(x+q*2.2,1.759,d*34.55,.13,.018,3.66,'#bf8771');
        box(x+q*2.2,1.764,d*41.4,.13,.018,3.64,'#7896a2');
      }
    }
    for(let j=0;j<4;j++){
      const z=d*(24+j*1.82);
      for(const s of [-1,1])b.line([s*.85,1.777,z],[0,1.777,z+d*.54],.18,gold);
    }
    box(0,1.753,d*34.6,111,.02,4,'#a56d68');
    box(d*50,1.752,0,4,.02,66,'#a56d68');
    for(let j=-54;j<=54;j+=3)box(j,1.748,d*27,.05,.01,9.8,'#81919a');
    for(let j=0;j<20;j++){
      const z=14.45+j*.39;
      box(0,floorAt(z)-.08,d*z,2.95,.15,.41,blue);
      box(0,floorAt(z),d*(z-.16),2.89,.015,.045,gold);
    }
    for(let i=-4;i<=4;i++){
      if(i===0)continue;
      const x=i*5;
      box(x,1.764,d*30.5,2.6,.012,.13,gold);
    }
    for(const a of [-1,1]){
      box(a*3.95,3.54,d*32,.36,3.65,.5,blue);
      box(a*3.94,3.52,d*32,.41,.2,.54,gold);
      box(d*47,3.54,a*3.95,.5,3.65,.36,blue);
    }
    box(0,5.82,d*32,8.5,1.17,.47,blue);
    box(0,5.19,d*32,8.5,.13,.5,gold);
    box(d*47,5.52,0,.54,.45,8.5,gold);
    for(const side of [-1,1]){
      const txt=side===d?'BISCUIT BRAWL':'PLAZA';
      sign(b,txt,[0,5.85,d*32+side*.26],[side,0,0],[0,1,0],fitScale(txt,7.4,.14),cream);
    }
    for(let j=-6;j<=6;j++){
      const x=j*8;
      box(x,2.05,d*43.7,7.86,.62,.55,blue);
      box(x,2.38,d*43.7,7.86,.08,.58,cream);
      if(j%2===0){
        b.tube([x,1.76,d*43.7],[x,6.5,d*43.7],.09,.09,blue,6);
        b.ellipsoid([x,6.5,d*43.7],[.34,.46,.34],cream,7,5);
      }else{
        for(let i=0;i<3;i++)b.tube([x,2+i*1.1,d*44.6],[x,4.85+i*1.1,d*44.6],1.45-i*.27,.04,i===1?'#246466':'#194458',7);
      }
    }
    box(d*55.7,2.03,0,.5,.72,87,blue);
    for(let i=-5;i<=5;i++){
      const x=i*8+4;
      if(Math.abs(x)<6)continue;
      box(x,3.26,d*32.38,6.2,2.25,.16,i%2?'#bd413b':'#234d89');
      sign(b,i%2?'EMBER':'HARBOR',[x,3.3,d*32.49],[d,0,0],[0,1,0],.128,cream);
    }
  }
  for(const {x,z,side:d,counter,name} of stalls){
    const tint=x<0?'#8c419f':'#d94b30';
    box(x,3.12,z,6,2.78,2.55,blue);
    box(x,3.41,z-d*1.3,5.58,1.32,.09,'#53334b');
    box(x,2.81,z-d*1.54,6.1,.18,.85,gold);
    for(let i=-5;i<=5;i++)box(x+i*.54,4.19,z-d*1.54,.54,.38,.94,i%2?tint:cream);
    box(x,4.79,z,6.36,.91,3.15,tint);
    for(const q of [-1,1])sign(b,name.toUpperCase(),[x,4.81,z+q*1.61],[q,0,0],[0,1,0],.083,cream);
    // A vendor in a visor stands behind the displays.
    const vendor=z-d*1.68;
    b.ellipsoid([x,3.32,vendor],[.33,.43,.19],tint,9,5);
    b.ellipsoid([x,3.56,vendor],[.283,.28,.246],x<0?'#ca8150':'#a25b3e',10,7);
    b.ellipsoid([x,3.75,vendor],[.298,.146,.27],tint,9,5);
    box(x,3.72,vendor-d*.24,.48,.054,.24,gold);
    for(const q of [-1,1]){
      b.ellipsoid([x+q*.107,3.59,vendor-d*.222],[.044,.069,.03],blue,7,4);
      b.tube([x+q*.26,3.38,vendor],[x+q*.42,3.03,vendor-d*.21],.11,.095,tint,7);
      b.ellipsoid([x+q*.42,3.03,vendor-d*.21],[.114,.101,.12],'#cd8750',6,5);
    }
    box(x,3.464,vendor-d*.23,.13,.033,.035,cream);
    for(let j=-2;j<=2;j++){
      if(j===0)continue;
      const p=[x+j*.88,3.1,z-d*1.6];
      if(x<0){
        b.ellipsoid(p,[.19,.23,.18],'#dc8cff',7,5);
        for(const q of [-1,1])b.ellipsoid(add(p,[q*.074,.03,-d*.161]),[.036,.05,.036],blue,5,3);
      }else{
        b.tube(add(p,[0,-.2,0]),add(p,[0,.15,0]),.11,.14,j%2?cyan:'#ff5b3b',7);
        box(p[0],3.27,p[2],.28,.05,.27,cream);
      }
    }
    b.ring(x,1.774,counter,1.63,.85,.111,gold,32);
    for(let i=0;i<=12;i++)b.ellipsoid([x-2.88+i*.48,5.28,z-d*1.56],[.08,.08,.08],i%2?gold:cream,6,4);
  }
}
