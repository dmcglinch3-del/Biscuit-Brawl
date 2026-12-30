import {add,mul,norm,Batch,sub} from './geometry.js';

export const uniforms=[
  {jersey:'#1554da',trim:'#ffcc4b',dark:'#102455',helmet:'#103eb2',stripe:'#fff6da'},
  {jersey:'#ec3827',trim:'#ffbc38',dark:'#461832',helmet:'#c62525',stripe:'#fff3e1'}
];
const roster={
  you:['9','#bc7047','#331b24'], MORGAN:['4','#824127','#261626'],
  RIVERA:['7','#e6a06f','#582921'], PARK:['2','#f0b181','#2e1b24'],
  SHAW:['6','#934b36','#291720'],VALE:['3','#ca794a','#5b301e']
};
export function kit(s){
  if(s.id==='REF')return {jersey:'#151c30',trim:'#ff7024',dark:'#14192a',helmet:'#202639',
    stripe:'#fff9ec',number:'1',skin:'#cd8055',hair:'#30202a'};
  const [number,skin,hair]=roster[s.id]||['1','#b96943','#2d1b21'];
  return fireKit({...uniforms[s.team],number,skin,hair},s);
}
// Phase 4: a skater on fire (heat.js) glows. The pulse runs off the fire clock in eight
// steps, so the renderer's color cache stays small.
const hex=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));
const toHex=v=>'#'+v.map(x=>Math.round(Math.max(0,Math.min(255,x))).toString(16).padStart(2,'0')).join('');
export function mix(a,b,t){const x=hex(a),y=hex(b);return toHex(x.map((v,i)=>v+(y[i]-v)*t))}
export const fireLevel=s=>s?.fire>0?Math.round((.5+.5*Math.sin(s.fire*9))*7):-1;
// Glowing keeps the team's own color and brightens it: mixing blue toward orange made a
// muddy gray, so the jersey and helmet get lighter at the same hue, and the fire colors go
// on the trim and stripes.
function hsl(c){
  const [r,g,b]=hex(c).map(v=>v/255),mx=Math.max(r,g,b),mn=Math.min(r,g,b),l=(mx+mn)/2,d=mx-mn;
  if(!d)return [0,0,l];
  const s=d/(1-Math.abs(2*l-1));
  const h=mx===r?((g-b)/d+6)%6:mx===g?(b-r)/d+2:(r-g)/d+4;
  return [h*60,s,l];
}
function fromHsl([h,s,l]){
  const c=(1-Math.abs(2*l-1))*s,x=c*(1-Math.abs((h/60)%2-1)),m=l-c/2;
  const [r,g,b]=h<60?[c,x,0]:h<120?[x,c,0]:h<180?[0,c,x]:h<240?[0,x,c]:h<300?[x,0,c]:[c,0,x];
  return toHex([r,g,b].map(v=>(v+m)*255));
}
// Warm colors (within 90 degrees of flame orange) turn a little toward it; cool ones keep their hue.
export function glow(c,amount){
  const [h,s,l]=hsl(c),d=((30-h+540)%360)-180,turn=Math.abs(d)<90?d:0;
  return fromHsl([(h+Math.sign(turn)*Math.min(Math.abs(turn),amount*80)+360)%360,Math.min(1,s*1.08),Math.min(.72,l+amount)]);
}
export function fireKit(base,s){
  if(!(s?.fire>0))return base;
  const pulse=fireLevel(s)/7;
  return {...base,jersey:glow(base.jersey,.07+.07*pulse),helmet:glow(base.helmet,.1+.1*pulse),
    trim:mix(base.trim,'#fff06a',.6),stripe:mix(base.stripe,'#ffd84a',.5),dark:glow(base.dark,.06+.06*pulse)};
}
const shape=(t,p)=>Math.sign(t)*Math.pow(Math.abs(t),p);
const local=(origin,[r,u,f])=>(x,y,z)=>[
  origin[0]+x*r[0]+y*u[0]+z*f[0],origin[1]+x*r[1]+y*u[1]+z*f[1],origin[2]+x*r[2]+y*u[2]+z*f[2]
];
// Join rounded cross sections to shape padded shoulders, cheeks and helmet shells.
function loft(b,at,axes,rows,n=16,p=.63){
  const N=local([0,0,0],axes);
  let last;
  for(const [y,w,d,c,slope=0] of rows){
    const ring=[];
    for(let j=0;j<n;j++){
      const a=j*Math.PI*2/n,k=Math.cos(a),l=Math.sin(a);
      ring.push([at(shape(k,p)*w,y,shape(l,p)*d),norm(N(shape(k,2-p),slope,shape(l,2-p)))]);
    }
    if(last)for(let j=0;j<n;j++){
      const k=(j+1)%n,A=last[j],B=last[k],C=ring[k],D=ring[j];
      b.tri(A[0],B[0],C[0],c,A[1],B[1],C[1]);b.tri(A[0],C[0],D[0],c,A[1],C[1],D[1]);
    }
    last=ring;
  }
}
const digits={'1':'bc','2':'abged','3':'abgcd','4':'fgbc','6':'afgecd','7':'abc','9':'abfgcd'};
const bars={a:[0,1,1.4,.34],b:[.56,.5,.34,1],c:[.56,-.5,.34,1],d:[0,-1,1.4,.34],e:[-.56,-.5,.34,1],f:[-.56,.5,.34,1],g:[0,0,1.4,.34]};
function numeral(b,at,k,y,z,size){
  for(const c of digits[k.number]){
    const [x,h,w,d]=bars[c];
    for(const border of [true,false]){
      const W=w/2+(border?.095:0),D=d/2+(border?.095:0);
      const point=(i,j)=>at((x+i*W)*size,y+(h+j*D)*size,z+(border?.002:0));
      b.quad(point(-1,-1),point(1,-1),point(1,1),point(-1,1),border?k.dark:k.stripe);
    }
  }
}
const meshes=new Map(),unit=[[1,0,0],[0,1,0],[0,0,1]],zero=[0,0,0];
function part(b,s,origin,axes,key,draw){
  const fire=fireLevel(s),id=s.team+'-'+s.id+'-'+key+(fire>=0?'-fire'+fire:'');
  if(!meshes.has(id)){
    const source=new Batch();draw(source);meshes.set(id,source.data.slice());
  }
  b.stamp(meshes.get(id),origin,axes);
}
export function sweater(b,s,origin,axes,lod=1){
  part(b,s,origin,axes,'body'+(lod<.8),mesh=>makeSweater(mesh,s,zero,unit,lod));
}
function makeSweater(b,s,origin,axes,lod){
  const k=kit(s),at=local(origin,axes),n=lod<.8?10:16;
  loft(b,at,axes,[
    [-.32,0,0,k.dark,-2],[-.315,.34,.223,k.dark,-.4],[-.28,.344,.227,k.jersey],
    [-.255,.344,.227,k.stripe],[-.206,.336,.225,k.trim],[-.194,.335,.225,k.dark],
    [-.12,.33,.225,k.jersey],[.146,.392,.25,k.jersey],[.22,.418,.246,k.jersey,.18],
    [.238,.412,.24,k.stripe,.35],[.287,.334,.206,k.helmet,.8],[.317,.15,.139,k.dark,2],
    [.317,0,0,k.dark,3]],n,.48);
  if(s.id==='REF'){
    for(let i=-3;i<=3;i++){
      const x=i*.096;
      b.box(at(x,0,.247-.033*Math.pow(i/3,4)),[.049,.45,.038],k.stripe,axes);
    }
    return;
  }
  numeral(b,at,k,.00,-.255,.133);
  const face=(x,y,z)=>at(x,y,.256+z);
  const line=(x,y,X,Y,w,c,z=.003)=>b.tube(face(x,y,z),face(X,Y,z),w,w,c,6);
  // A harbor anchor and an angular flame, with separate piping.
  for(const [radius,c,z] of [[.164,k.dark,0],[.147,k.trim,.002],[.130,k.helmet,.004]]){
    for(let i=0;i<12;i++){
      const q=j=>face(Math.cos(j*Math.PI/6)*radius,.03+Math.sin(j*Math.PI/6)*radius,z);
      b.tri(face(0,.03,z),q(i),q(i+1),c);
    }
  }
  if(!s.team){
    line(0,.125,0,-.066,.018,k.stripe,.018);line(-.066,.074,.066,.074,.014,k.stripe,.018);
    for(const a of [-1,1]){
      line(0,-.064,a*.082,-.022,.016,k.stripe,.018);
      b.tri(face(a*.105,.027,.028),face(a*.04,-.018,.028),face(a*.098,-.047,.028),k.stripe);
    }
  }else{
    for(const [scale,c,z] of [[1,k.stripe,.016],[.62,k.trim,.02]]){
      const points=[[-.095,.002],[-.026,.10],[-.025,.053],[.041,.15],[.09,.01],[.056,-.05],[0,-.08],[-.065,-.055]];
      const q=i=>face(points[i][0]*scale,points[i][1]*scale,z);
      for(let i=0;i<8;i++)b.tri(face(0,0,z),q(i),q((i+1)%8),c);
    }
  }
}
export function portrait(b,s,center,axes,time=0,happy=false,lod=1){
  const blink=!happy&&Math.sin(time*1.8+Number(kit(s).number))>.997;
  const bare=!!s.helmetOff;
  part(b,s,center,axes,'face'+(lod<.8)+happy+blink+(bare?'bare':''),mesh=>makeHead(mesh,s,zero,unit,blink,happy,lod,bare));
}
function makeHead(b,s,center,axes,blink,happy,lod,bare=false){
  const k=kit(s),at=local(center,axes),n=lod<.8?10:20;
  const oval=(x,y,z,w,h,d,c)=>b.ellipsoid(at(x,y,z),[w,h,d],c,lod<.8?6:14,lod<.8?4:8,axes);
  loft(b,at,axes,[[-.246,0,0,k.skin,-3],[-.233,.178,.158,k.skin,-1.4],[-.184,.245,.214,k.skin,-.65],
    [-.097,.273,.248,k.skin,-.1],[.112,.276,.248,k.skin],[.2,.23,.204,k.skin,.65]],n,.56);
  oval(0,-.021,-.166,.276,.19,.131,k.hair);

  for(const a of [-1,1]){
    oval(a*.273,-.018,.061,.043,.072,.054,k.skin);
    oval(a*.258,.025,.135,.03,.115,.05,k.hair);
    const x=a*.109;
    if(!blink){
      oval(x,.008,.24,.068,.087,.023,'#fff6df');
      oval(x-.004,.01,.256,.044,.071,.018,'#221523');
      if(lod>.7)oval(x+.009,.046,.274,.012,.016,.006,'#ffffff');
    }else b.tube(at(x-.048,0,.255),at(x+.048,0,.255),.01,.01,k.hair,5);
    b.tube(at(a*.046,.089,.251),at(a*.161,happy?.088:.11,.23),.013,.019,k.hair,6);
    if(s.id==='MORGAN'||s.id==='PARK')oval(a*.048,-.076,.257,.058,.019,.014,k.hair);
  }
  oval(0,-.122,.244,.084,happy?.057:.042,.013,'#511d29');
  oval(0,-.111,.255,.064,happy?.019:.011,.008,'#fff8e1');
  oval(0,happy?-.151:-.142,.254,.042,.009,.007,'#f78571');
  if(s.id==='MORGAN'||s.id==='VALE')oval(0,-.199,.204,.068,.026,.021,k.hair);
  if(bare){
    // Helmet knocked off: messy hair instead of the shell, ear flaps and number.
    loft(b,at,axes,[[.1,.285,.275,k.hair],[.19,.292,.282,k.hair,.4],[.262,.25,.232,k.hair,.9],
      [.305,.16,.15,k.hair,1.6],[.318,0,0,k.hair,6]],n);
    for(let i=0;i<5;i++)oval(-.16+i*.08,.27-Math.abs(i-2)*.015,.06+(i%2)*.05,.05,.07,.045,k.hair);
    return;
  }
  loft(b,at,axes,[[.11,.303,.295,k.dark],[.137,.324,.318,k.dark],[.168,.322,.31,k.helmet],
    [.241,.305,.285,k.helmet,.45],[.298,.243,.223,k.jersey,.9],[.321,.156,.148,k.jersey,1.65],[.333,0,0,k.jersey,6]],n);
  for(const a of [-1,1]){
    oval(a*.284,.063,-.025,.049,.163,.147,k.helmet);
    oval(a*.327,.03,.008,.01,.046,.043,k.dark);
    oval(a*.33,.03,.008,.009,.029,.028,k.trim);
    if(lod>=.8)for(let i=0;i<3;i++)oval(a*(.13+i*.036),.244-i*.01,-.255+i*.014,.011,.026,.012,k.dark);
  }
  const front=(x,y)=>at(x,y,.319);
  b.tri(front(-.049,.23),front(.049,.23),front(0,.16),k.stripe);
  numeral(b,at,k,.19,-.313,.043);
}
export function armGear(b,s,shoulder,elbow,hand,axes){
  const k=kit(s),along=t=>add(shoulder,mul(sub(elbow,shoulder),t));
  b.ellipsoid(shoulder,[.163,.158,.186],k.jersey,10,5,axes);
  b.tube(shoulder,elbow,.157,.125,k.jersey);
  b.tube(along(.48),along(.59),.15,.147,k.stripe);
  b.tube(along(.60),along(.78),.147,.141,k.trim);
  b.ellipsoid(elbow,[.128,.128,.13],k.jersey,8,5);
  b.tube(elbow,hand,.127,.091,k.jersey);
  b.tube(add(hand,mul(sub(elbow,hand),.42)),add(hand,mul(sub(elbow,hand),.16)),.129,.12,k.dark);
  b.ellipsoid(hand,[.148,.145,.162],k.helmet,12,7,axes);
  b.tube(add(hand,mul(sub(elbow,hand),.30)),add(hand,mul(sub(elbow,hand),.37)),.133,.131,k.stripe);
}
