import {Batch,add,mul,cross} from './geometry.js';
import {RINK,STRAIGHT,BENCHES,BENCH_SIDE,benchAt} from './rink.js';
import {PANELS,PANEL_WIDTH} from './hits.js';
import {BOXES,BOX_SIDE} from './penalties.js';
import {CENTER_HUNG,END_SCREEN,END_WING,SCREEN_ASPECT} from './screens.js';
const rnd=i=>{const x=Math.sin(i*78.233+19.19)*43758.5453;return x-Math.floor(x)};
export function perimeter(hx,hz,r){
  const out=[];
  for(let q=0;q<4;q++){
    const cx=(q===0||q===3)?hx-r:-hx+r,cz=(q<2)?hz-r:-hz+r;
    for(let j=0;j<=16;j++){const a=q*Math.PI/2+j*Math.PI/32;out.push([cx+r*Math.cos(a),cz+r*Math.sin(a)])}
  }
  return out;
}
export function strip(b,path,y0,y1,col){
  for(let i=0;i<path.length;i++){
    const a=path[i],c=path[(i+1)%path.length];
    b.quad([a[0],y0,a[1]],[c[0],y0,c[1]],[c[0],y1,c[1]],[a[0],y1,a[1]],col);
  }
}
export function rail(b,path,y,r,col){
  for(let i=0;i<path.length;i++){const a=path[i],c=path[(i+1)%path.length];b.tube([a[0],y,a[1]],[c[0],y,c[1]],r,r,col,6)}
}
const glyph={
  R:['11110','10001','11110','10100','10010'],I:['111','010','010','010','111'],
  N:['10001','11001','10101','10011','10001'],K:['10001','10010','11100','10010','10001'],
  S:['11111','10000','11111','00001','11111'],D:['11110','10001','10001','10001','11110'],
  E:['11111','10000','11110','10000','11111'], ' ':['000','000','000','000','000'],
  A:['01110','10001','11111','10001','10001'],C:['11111','10000','10000','10000','11111'],
  L:['10000','10000','10000','10000','11111'],B:['11110','10001','11110','10001','11110'],
  H:['10001','10001','11111','10001','10001'],O:['01110','10001','10001','10001','01110'],
  U:['10001','10001','10001','10001','01110'],T:['11111','00100','00100','00100','00100'],
  V:['10001','10001','10001','01010','00100'],Y:['10001','10001','01010','00100','00100'],
  G:['11111','10000','10111','10001','11111'],P:['11110','10001','11110','10000','10000'],
  '0':['11111','10001','10001','10001','11111'],'1':['010','110','010','010','111'],
  '2':['11110','00001','11111','10000','11111'],'3':['11110','00001','01110','00001','11110'],
  '4':['10010','10010','11111','00010','00010'],'6':['11111','10000','11111','10001','11111'],
  Q:['01110','10001','10001','10011','01111'],F:['11111','10000','11100','10000','10000'],
  M:['10001','11011','10101','10001','10001'],W:['10001','10001','10101','11011','10001'],
  X:['10001','01010','00100','01010','10001'],
  '8':['11111','10001','11111','10001','11111'],
  Z:['11111','00010','00100','01000','11111'],J:['00111','00010','00010','10010','01100'],
  '5':['11111','10000','11110','00001','11110'],'7':['11111','00001','00010','00100','00100'],
  '9':['11111','10001','11111','00001','11111']
};
// A letter without a glyph used to draw as a blank (PLAZA read "PLA A"), so callers can check.
export const canDraw=txt=>[...txt].every(c=>c in glyph);
const glyphs=txt=>[...txt].map(c=>glyph[c]||glyph[' ']);
// Width of a sign in glyph cells, so callers can size text to its panel.
export const signWidth=txt=>glyphs(txt).reduce((a,g)=>a+g[0].length+1,0)-1;
// Largest scale up to `scale` that keeps the text within `maxWidth`.
export const fitScale=(txt,maxWidth,scale)=>Math.min(scale,maxWidth/signWidth(txt));
export function sign(b,txt,center,u,v,scale,col){
  const chars=glyphs(txt),width=signWidth(txt);
  let x=-width/2;const n=cross(u,v);
  for(const g of chars){
    for(let row=0;row<5;row++)for(let k=0;k<g[row].length;k++)if(g[row][k]==='1'){
      const p=add(center,add(mul(u,(x+k+.5)*scale),mul(v,(2-row)*scale)));
      b.box(p,[scale*.91,scale*.91,.018],col,[u,v,n]);
    }
    x+=g[0].length+1;
  }
}

function arc(b,x,z,r,a0,a1,col,width,y=.018){
  for(let i=0;i<40;i++){
    const a=a0+(a1-a0)*i/40,c=a0+(a1-a0)*(i+1)/40;
    b.line([x+r*Math.cos(a),y,z+r*Math.sin(a)],[x+r*Math.cos(c),y,z+r*Math.sin(c)],width,col);
  }
}
export function crease(b,x,dir){
  // The entire goal and the ice behind it remain inside the boards.
  b.disc(x,.012,0,1.28,1.58,'#84c5df');
  arc(b,x,0,1.58,dir>0?Math.PI/2:-Math.PI/2,dir>0?Math.PI*1.5:Math.PI/2,'#c34b4d',.08);
}
// The net frame is its own mesh so a crash can knock it off its pegs.
function netFrame(batch,x,dir,xf=p=>p){
  const b={tube:(a,c,ra,rb,col,seg)=>batch.tube(xf(a),xf(c),ra,rb,col,seg)};
  const red='#d64743',net='#92b2c1',z=1.22,h=1.62,back=x+dir*1.05;
  for(const s of [-1,1]){
    b.tube([x,.04,s*z],[x,h,s*z],.055,.055,red,10);
    b.tube([x,h,s*z],[back,1.35,s*z*.82],.035,.035,red,8);
    b.tube([back,1.35,s*z*.82],[back,.04,s*z*.82],.03,.03,red,8);
    b.tube([x,.04,s*z],[back,.04,s*z*.82],.035,.035,red,8);
    for(let j=1;j<8;j++){const y=j*1.35/8;b.tube([x,y,s*z],[back,y,s*z*.82],.009,.009,net,4)}
    for(let j=1;j<6;j++){
      const t=j/6,px=x+(back-x)*t,pz=s*z*(1-.18*t);
      b.tube([px,.05,pz],[px,h-(h-1.35)*t,pz],.009,.009,net,4);
    }
  }
  b.tube([x,h,-z],[x,h,z],.055,.055,red,10);
  b.tube([back,1.35,-z*.82],[back,1.35,z*.82],.03,.03,red,8);
  for(let j=0;j<=18;j++){
    const zz=-z*.82+2*z*.82*j/18;
    b.tube([back,.04,zz],[back,1.35,zz],.009,.009,net,4);
    b.tube([x,h,zz/.82],[back,1.35,zz],.009,.009,net,4);
  }
  for(let j=1;j<9;j++)b.tube([back,j*1.35/9,-z*.82],[back,j*1.35/9,z*.82],.009,.009,net,4);
}
export function buildNet(dir){
  const b=new Batch();netFrame(b,dir*RINK.goal,dir);return b;
}
// A dislodged net slides back and twists about its mouth.
export function drawLooseNet(b,net){
  const dir=net.dir,x=dir*RINK.goal,c=Math.cos(net.tilt),s=Math.sin(net.tilt),lean=Math.min(.5,Math.abs(net.tilt)*.5);
  netFrame(b,x,dir,p=>{
    const dx=p[0]-x,dz=p[2];
    const rx=dx*c-dz*s,rz=dx*s+dz*c,y=p[1]*Math.cos(lean)+Math.abs(rx)*Math.sin(lean)*.25;
    return [x+rx+net.offset[0],y,rz+net.offset[2]];
  });
}
export const stations=[
  {id:'targets',label:'TARGET SHOOTING',pos:[17,0,9],col:'#eab758'},
  {id:'goalie',label:'GOALIE DRILL',pos:[17,0,-9],col:'#e56a60'},
  {id:'passing',label:'PASSING DRILL',pos:[-17,0,9],col:'#43b9d0'},
  {id:'defense',label:'DEFENSE DRILL',pos:[-17,0,-9],col:'#a294e8'}
];
// A few moving arms bring the stands to life without rebuilding the crowd mesh.
export function drawCrowdMotion(b,time,goal=false){
  for(const side of [-1,1])for(let row=1;row<4;row++)for(let i=0;i<61;i++){
    const x=(i-30)*1.03;
    if(Math.abs(x)<1.3||rnd(i*13+row*21+side*8)<=.10)continue;
    if(goal&&rnd(i*31+row*7+side*9)<.75)continue;
    if(!goal&&rnd(i*23+row*9+side*3)<.91)continue;
    const y=.28+row*.48,z=side*(16.3+row*1.5);
    const skin=['#b87c57','#e1a983','#87583f','#d1946c'][Math.floor(rnd(i*17+row)*4)];
    const wave=Math.sin(time*5+i*1.7+row)*.12;
    for(const arm of [-1,1]){
      const shoulder=[x+arm*.16,y+.68,z-side*.08];
      const hand=[x+arm*(.29+wave),y+(goal?1.32:1.08)+wave,z-side*.18];
      b.tube(shoulder,hand,.055,.045,skin,4);
    }
  }
}
export function spectator(b,x,y,z,i,side){
  const coat=['#ff5945','#327eaf','#fdb344','#47aa89','#ac6298','#fff6cf'][Math.floor(rnd(i+12)*6)];
  const skin=['#b87c57','#e1a983','#87583f','#d1946c'][Math.floor(rnd(i*13)*4)];
  b.ellipsoid([x,y+.64,z],[.27,.34,.28],coat,6,4);
  b.ellipsoid([x-side*.085,y+1.06,z],[.18,.195,.18],skin,6,4);
  b.ellipsoid([x-side*.045,y+1.17,z],[.19,.12,.19],i%3?'#36233a':coat,6,3);
}
// Glass runs around the corners and ends, and in panels along the sides.
// Benches have no glass, and broken panels stay open until play stops.
export function buildGlass(broken=[]){
  const g=new Batch(),hx=RINK.halfLength,hz=RINK.halfWidth,path=perimeter(hx,hz,RINK.corner),col='#75a9bf';
  for(let i=0;i<path.length;i++){
    const a=path[i],c=path[(i+1)%path.length];
    if(Math.abs(Math.abs(a[1])-hz)<1e-6&&Math.abs(Math.abs(c[1])-hz)<1e-6)continue;
    g.quad([a[0],1.28,a[1]],[c[0],1.28,c[1]],[c[0],3.03,c[1]],[a[0],3.03,a[1]],col);
  }
  for(const side of [-1,1])for(let i=0;i<PANELS;i++){
    const x0=-STRAIGHT+i*PANEL_WIDTH,x1=x0+PANEL_WIDTH,z=side*hz;
    if(benchAt((x0+x1)/2,side)||broken.some(p=>p.side===side&&p.index===i))continue;
    const [a,c]=side>0?[x1,x0]:[x0,x1];
    g.quad([a,1.28,z],[c,1.28,z],[c,3.03,z],[a,3.03,z],col);
  }
  return g;
}
function benches(b){
  const hz=RINK.halfWidth,z=BENCH_SIDE;
  for(const bench of BENCHES){
    const w=bench.x1-bench.x0,cx=(bench.x0+bench.x1)/2,team=bench.team?'#c62525':'#103eb2';
    b.box([cx,-.02,z*(hz+1.25)],[w,.08,2.3],'#2c3a46');
    b.box([cx,.45,z*(hz+1.35)],[w-.2,.1,.5],'#b48a58');
    b.box([cx,.22,z*(hz+1.35)],[w-.2,.44,.4],'#3c4b57');
    b.box([cx,.6,z*(hz+2.05)],[w+.2,1.2,.14],team);
    b.box([cx,1.23,z*(hz+2.05)],[w+.2,.06,.2],'#edbb56');
    for(const x of [bench.x0,bench.x1])b.box([x,.6,z*(hz+1.1)],[.14,1.2,2.1],team);
    sign(b,bench.team?'EMBER':'HARBOR',[cx,.62,z*(hz+1.97)],[-z,0,0],[0,1,0],.1,'#fff6da');
  }
}
// Phase 3: the penalty boxes, behind the boards across from the benches.
function penaltyBoxes(b){
  const hz=RINK.halfWidth,z=BOX_SIDE;
  for(const box of BOXES){
    const w=box.x1-box.x0,cx=(box.x0+box.x1)/2,team=box.team?'#c62525':'#103eb2';
    b.box([cx,-.02,z*(hz+1.2)],[w,.08,2.4],'#2a2f3a');
    b.box([cx,.45,z*(hz+1.75)],[w-.3,.1,.5],'#b48a58');
    b.box([cx,.22,z*(hz+1.75)],[w-.3,.44,.4],'#3c4b57');
    b.box([cx,.85,z*(hz+2.38)],[w+.2,1.7,.14],'#1d2633');
    b.box([cx,1.73,z*(hz+2.38)],[w+.2,.07,.22],team);
    for(const x of [box.x0,box.x1])b.box([x,.85,z*(hz+1.2)],[.14,1.7,2.4],team);
    sign(b,'PENALTY',[cx,1.25,z*(hz+2.3)],[-z,0,0],[0,1,0],.07,'#ffcf5a');
    sign(b,box.team?'EMBER':'HARBOR',[cx,.75,z*(hz+2.3)],[-z,0,0],[0,1,0],.06,'#fff6da');
    // The door in the boards, outlined in gold.
    for(const x of [cx-.55,cx+.55])b.box([x,.6,z*(hz+.03)],[.05,1.15,.05],'#edbb56');
    b.box([cx,1.17,z*(hz+.03)],[1.15,.05,.05],'#edbb56');
  }
}
// The ice and its markings, shared by every arena (they all use the same surface).
// crest: Harbor Park's shield at center ice; scratches: how worn the ice looks.
export function iceSurface(b,{crest:withCrest=true,ice='#b9dce7',scratches=580}={}){
  const hx=RINK.halfLength,hz=RINK.halfWidth,path=perimeter(hx,hz,RINK.corner);
  const white='#e6f2f4',blue='#286a9b',red='#c34b4d';
  for(let i=0;i<path.length;i++){
    const a=path[i],c=path[(i+1)%path.length];
    b.tri([0,0,0],[a[0],0,a[1]],[c[0],0,c[1]],ice,[0,1,0],[0,1,0],[0,1,0]);
  }
  for(const x of [-RINK.blue,RINK.blue])b.line([x,.008,-hz+.1],[x,.008,hz-.1],.24,blue);
  b.line([0,.009,-hz+.1],[0,.009,hz-.1],.23,red);
  for(const x of [-RINK.goal,RINK.goal]){
    const dx=Math.max(0,Math.abs(x)-(hx-RINK.corner));
    const extent=hz-RINK.corner+Math.sqrt(RINK.corner**2-dx**2);
    b.line([x,.01,-extent],[x,.01,extent],.1,red);
  }
  b.ring(0,.012,0,4.57,4.57,.10,blue);b.disc(0,.014,0,.22,.22,blue);
  if(withCrest){
    const crest=(u,v,y=.024)=>[v,y,u],shield=[[-1.45,1.55],[1.45,1.55],[1.32,-.55],[0,-1.85],[-1.32,-.55]];
    for(let i=0;i<shield.length;i++){
      const a=shield[i],c=shield[(i+1)%shield.length];
      b.tri(crest(0,0),crest(...a),crest(...c),'#346785',[0,1,0],[0,1,0],[0,1,0]);
      b.line(crest(...a,.028),crest(...c,.028),.10,'#d5ae64');
    }
    const rs=[[-.7,-.88],[-.7,.98],[.32,.98],[.68,.63],[.62,.14],[-.64,.14]];
    for(let i=1;i<rs.length;i++)b.line(crest(...rs[i-1],.031),crest(...rs[i],.031),.22,white);
    b.line(crest(-.04,.14,.031),crest(.77,-.89,.031),.23,white);
  }
  for(const x of [-RINK.faceX,RINK.faceX])for(const z of [-RINK.faceZ,RINK.faceZ]){
    b.ring(x,.015,z,4.57,4.57,.095,red);b.disc(x,.016,z,.22,.22,red);
    for(const sx of [-1,1])for(const sz of [-1,1]){
      b.line([x+sx*.7,.018,z+sz*1.5],[x+sx*.7,.018,z+sz*2.2],.085,red);
      b.line([x+sx*1.4,.018,z+sz*1.5],[x+sx*1.4,.018,z+sz*2.2],.085,red);
    }
  }
  for(const x of [-5.64,5.64])for(const z of [-RINK.faceZ,RINK.faceZ])b.disc(x,.014,z,.22,.22,red);
  for(let i=0;i<scratches;i++){
    const x=(rnd(i*4+1)-.5)*54,z=(rnd(i*4+2)-.5)*23,a=rnd(i*4+3)*Math.PI,l=.12+rnd(i*4+4)*.9;
    b.line([x,.003,z],[x+Math.cos(a)*l,.003,z+Math.sin(a)*l],.012,'#c5e2e9');
  }
}
// The practice station markers on the ice.
export function buildCones(){
  const white='#e6f2f4';
  const cones=new Batch();
  for(const st of stations){
    cones.ring(st.pos[0],.023,st.pos[2],1.32,1.32,.10,st.col);
    cones.disc(st.pos[0],.02,st.pos[2],.28,.28,st.col);
    for(const d of [-1,1]){
      const x=st.pos[0]+d*1.55,z=st.pos[2];
      cones.tube([x,.02,z],[x,.44,z],.15,.035,st.col,8);
      cones.tube([x,.19,z],[x,.25,z],.1,.08,white,8);
    }
  }
  return cones;
}
export function buildArena(){
  const b=new Batch();
  const hx=RINK.halfLength,hz=RINK.halfWidth,path=perimeter(hx,hz,RINK.corner);
  const ice='#b9dce7',white='#e6f2f4',navy='#18374f',steel='#365773',blue='#286a9b',red='#c34b4d',gold='#edbb56';
  b.box([0,-.5,0],[94,.85,64],'#30475a');
  iceSurface(b);
  strip(b,path,0,.19,gold);strip(b,path,.19,1.18,white);
  strip(b,path,1.18,1.27,blue);rail(b,path,1.28,.055,blue);
  rail(b,path,3.04,.045,'#809dae');
  for(const side of [-1,1])for(let i=0;i<=PANELS;i++){
    const x=-STRAIGHT+i*PANEL_WIDTH;
    if(!benchAt(x-.01,side)||!benchAt(x+.01,side))b.tube([x,1.22,side*hz],[x,3.05,side*hz],.03,.03,'#66869c',5);
  }
  for(let i=0;i<path.length;i+=3){const [x,z]=path[i];b.tube([x,1.22,z],[x,3.05,z],.036,.036,'#66869c',6)}
  crease(b,-RINK.goal,-1);crease(b,RINK.goal,1);
  benches(b);penaltyBoxes(b);
  // Local rink seating, structure, and fascia.
  for(const side of [-1,1]){
    for(const end of [-1,1]){
      b.box([end*25.5,1.2,side*32],[43,4.4,.6],navy);
      b.box([side*47,1.2,end*18],[.6,4.4,28],navy);
    }
    for(let row=0;row<4;row++){
      const z=side*(16.3+row*1.5),y=.28+row*.48;
      for(const d of [-1,1])b.box([d*17.24,y-.18,z],[31.52,.36,1.5],row%2?'#456175':'#3c576c');
      for(let i=0;i<61;i++){
        const x=(i-30)*1.03;if(Math.abs(x)<1.3)continue;
        const seat=rnd(i*7+row*41+side*19)>.78?'#b77740':'#276080';
        b.box([x,y+.13,z],[.74,.17,.75],seat);b.box([x,y+.43,z+side*.34],[.74,.52,.12],seat);
        if(row>0&&rnd(i*13+row*21+side*8)>.10){
          const coat=['#dc654e','#327eaf','#e6ad48','#55a89a','#ac6298','#e4d7bd'][Math.floor(rnd(i*11+row)*6)];
          b.ellipsoid([x,y+.57,z-side*.04],[.21,.29,.27],coat,6,4);
          const skin=['#b87c57','#e1a983','#87583f','#d1946c'][Math.floor(rnd(i*17+row)*4)];
          b.ellipsoid([x,y+.94,z-side*.10],[.16,.18,.16],skin,6,4);
          for(const d of [-1,1]){
            b.tube([x+d*.10,y+.38,z],[x+d*.14,y+.29,z-side*.42],.105,.088,'#253454',5);
            b.ellipsoid([x+d*.065,y+.95,z-side*.252],[.022,.043,.023],'#171c31',5,4);
            b.tube([x+d*.18,y+.71,z],[x+d*.215,y+.44,z-side*.18],.082,.074,coat,5);
          }
          b.ellipsoid([x,y+1.055,z-side*.085],[.18,.11,.18],i%3?'#3b2224':coat,6,3);
        }
      }
    }
    for(const end of [-1,1]){
      b.box([end*17,2.15,side*22],[30.8,.18,.18],'#7894a7');
      b.box([end*25.5,3.4,side*31.6],[43,.22,.25],blue);
    }
    for(let x=-40;x<=40;x+=8){
      if(x===0)continue;
      b.box([x,5,side*31.5],[.3,9,.5],steel);
      b.tube([x,6,side*31],[x,9.2,side*17],.095,.095,steel,6);
      b.box([x,9.25,side*17],[2.7,.15,.83],'#263e52');b.box([x,9.14,side*17],[2.4,.07,.64],'#f4e6b7');
    }
    // The public plaza and its vendors are built alongside this mesh.
    for(let x=-20;x<=20;x+=8){
      b.box([x,.7,side*(hz-.025)],[5,.55,.025],x%16===0?'#22597a':'#52768a');
      const txt=x%16===0?'BISCUIT BRAWL':'HOCKEY';
      sign(b,txt,[x,.7,side*(hz-.05)],[-side,0,0],[0,1,0],fitScale(txt,4.3,.075),white);
    }
    for(let row=0;row<4;row++){
      const x=side*(34+row*1.7),y=.18+row*.48;
      b.box([x,y-.18,0],[1.7,.36,28],row%2?'#425e70':'#354e61');
      for(let j=-12;j<=12;j++){
        if(Math.abs(j)<2)continue;
        spectator(b,x-side*.12,y,j*1.03,row*79+j*3+side,side);
        const seat=rnd(j+row*37+side*11)>.81?'#c4904c':'#285977';
        b.box([x,y+.14,j*1.03],[.78,.16,.75],seat);
        b.box([x+side*.33,y+.43,j*1.03],[.12,.51,.75],seat);
      }
    }
    for(const d of [-1,1]){
      for(let row=0;row<4;row++)for(let seat=0;seat<6;seat++){
        const a=(seat+.5)*Math.PI/12,rad=12+row*1.55;
        const cx=side*(hx-RINK.corner+rad*Math.cos(a)),cz=d*(hz-RINK.corner+rad*Math.sin(a));
        b.box([cx,row*.48-.08,cz],[2.4,.56,2.4],navy);
        spectator(b,cx,.24+row*.48,cz,seat*29+row*5+side,side);
      }
      const x=side*39,z=d*10;
      for(const leg of [-1,1])b.box([x,5.6,z+leg*.53],[.13,11.2,.13],navy);
      for(let j=0;j<4;j++)b.tube([x,3+j*1.9,z-.53],[x,4.9+j*1.9,z+.53],.065,.065,navy,4);
      b.box([x,11,z],[.32,1.85,4.8],navy);
      for(let row=0;row<3;row++)for(let k=-4;k<=4;k++)b.box([x-side*.2,10.43+row*.55,z+k*.51],[.1,.42,.42],'#fffffc');
    }
    b.box([side*46.6,5.45,0],[.14,2.55,19],navy);
    b.box([side*46.48,4.18,0],[.09,.11,19],blue);
    // The end screen sits in the middle of the banner, facing the ice (screens.js), with the
    // name split either side of it. Between replays it shows LIVE.
    const sx=side*(END_SCREEN.x+.07),sw=END_SCREEN.width,sh=sw/SCREEN_ASPECT;
    b.box([sx,END_SCREEN.y,0],[.03,sh+.12,sw+.12],'#0a2235');
    sign(b,'LIVE',[side*(END_SCREEN.x+.04),END_SCREEN.y,0],[0,0,side],[0,1,0],.2,'#9ce8f7');
    for(const [txt,at] of [['BISCUIT',-1],['BRAWL',1]]){
      sign(b,txt,[side*46.42,5.5,side*at*END_WING.center],[0,0,side],[0,1,0],fitScale(txt,END_WING.room,.36),'#c0eaf4');
    }
  }
  // Original skyline beyond the open-air rink, visible from either end.
  for(const side of [-1,1]){
    for(let i=0;i<22;i++){
      const x=-70+i*6.6,h=5+rnd(i*9+side*7)*15,z=side*(48+rnd(i*5)*10);
      b.box([x,h/2-2,z],[4.5+rnd(i*3)*2,h,4.5],i%3===0?'#735d76':'#505c77');
      for(let y=2;y<h-2;y+=2.2)for(let k=-1;k<=1;k++){
        if(rnd(i*37+y*11+k*5)>.38)b.box([x+k*1.2,y, z-side*2.28],[.66,.82,.05],'#e8ad72');
      }
    }
    for(let i=0;i<12;i++){
      const z=-39+i*7,h=6+rnd(i*7)*14;
      b.box([side*61,h/2-2,z],[5,h,5.5],i%2?'#555c78':'#786079');
    }
  }
  // The center-hung scoreboard: a screen on all four faces (screens.js has where they hang).
  const c=CENTER_HUNG,box=c.half*2,sh=c.screenWidth/SCREEN_ASPECT;
  b.box([0,c.y,0],[box,c.height,box],navy);b.box([0,c.y+c.height/2+.07,0],[box+.25,.14,box+.25],blue);
  for(const [nx,nz] of [[0,1],[0,-1],[1,0],[-1,0]]){
    const along=[nz,0,-nx],thin=nx?[.035,sh+.1,c.screenWidth+.1]:[c.screenWidth+.1,sh+.1,.035];
    b.box([nx*(c.half+.015),c.y,nz*(c.half+.015)],thin,'#0a2235');
    sign(b,'LIVE',[nx*(c.half+.03),c.y,nz*(c.half+.03)],along,[0,1,0],.14,'#9ce8f7');
  }
  return {solid:b,glass:buildGlass(),nets:[buildNet(-1),buildNet(1)],cones:buildCones()};
}

