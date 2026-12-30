import {Batch,norm,cross,add,mul} from './geometry.js';
import {RINK,STRAIGHT,BENCHES,BENCH_SIDE,SNOW_PEAK,SNOW_HALF,SNOW_HEIGHT,snowTop} from './rink.js';
import {BOXES,BOX_SIDE} from './penalties.js';
import {buildArena,buildNet,buildCones,iceSurface,perimeter,strip,crease,sign,fitScale,spectator} from './arena.js';
import {buildPlaza} from './concourse.js';
import {buildPond} from './pondscene.js';

// Phase 7: the backyard rink, the default arena. Same ice as Harbor Park, but the boards are
// painted plywood with nothing on top, snowbanks sit behind them, and the rink lives in a
// snowy yard: the house and its deck at one end, a fence, pine trees, floodlights and string lights.
const rnd=i=>{const x=Math.sin(i*91.71+7.37)*43758.5453;return x-Math.floor(x)};
export const BOARD_TOP=1.05;
// The team name on the fence behind each bench: its bottom row clears the boards.
export const BENCH_NAME_Y=1.28,BENCH_NAME_SCALE=.085;
const SNOW='#eef3f8',SNOW_SHADE='#d9e3ee',WOOD='#a8744a',DARK_WOOD='#6f4b31',PINE='#2b5a45',PINE_DARK='#21473a';

function pine(b,x,z,h,seed){
  b.tube([x,-.05,z],[x,h*.3,z],h*.045,h*.035,'#5b3a26',6);
  const tiers=4;
  for(let t=0;t<tiers;t++){
    const y0=h*(.18+t*.19),y1=y0+h*.34,r=h*(.34-t*.065)*(.9+rnd(seed+t)*.2);
    b.tube([x,y0,z],[x,y1,z],r,.04,t%2?PINE:PINE_DARK,8);
    // A dusting of snow on each tier.
    b.tube([x,y0+h*.1,z],[x,y1-h*.02,z],r*.62,.03,SNOW,8);
  }
}
function snowman(b,x,z){
  b.ellipsoid([x,.55,z],[.75,.62,.75],SNOW,10,7);
  b.ellipsoid([x,1.45,z],[.52,.46,.52],SNOW,10,7);
  b.ellipsoid([x,2.12,z],[.36,.34,.36],SNOW,10,7);
  b.tube([x,2.12,z+.32],[x,2.1,z+.68],.07,.01,'#f07b25',6);
  for(const s of [-1,1]){
    b.ellipsoid([x+s*.13,2.24,z+.31],[.04,.04,.03],'#1e2228',5,4);
    b.tube([x+s*.45,1.55,z],[x+s*1.25,2.05,z+.1],.03,.02,DARK_WOOD,5);
  }
  b.tube([x,1.86,z],[x,1.92,z],.38,.38,'#c4363a',10);
  b.tube([x+.2,1.88,z+.3],[x+.28,1.4,z+.42],.07,.06,'#c4363a',5);
  b.tube([x,2.38,z],[x,2.42,z],.42,.42,'#1e2228',10);
  b.tube([x,2.42,z],[x,2.82,z],.26,.25,'#1e2228',10);
}
// A folding lawn chair facing the ice (toward -side in z).
function lawnChair(b,x,z,side,col){
  const back=[x,.82,z+side*.32],u=[1,0,0],v=norm([0,1,side*.32]),n=norm([0,-side*.32,1]);
  b.box([x,.46,z],[.62,.06,.58],col);
  b.box(back,[.62,.66,.05],col,[u,v,n]);
  for(const sx of [-1,1]){
    b.box([x+sx*.33,.66,z],[.06,.05,.6],'#d7dde2');
    b.tube([x+sx*.31,0,z-side*.3],[x+sx*.31,.44,z+side*.24],.022,.022,'#d7dde2',5);
    b.tube([x+sx*.31,0,z+side*.3],[x+sx*.31,.44,z-side*.24],.022,.022,'#d7dde2',5);
  }
}
function cooler(b,x,z,col){
  b.box([x,.22,z],[.62,.42,.42],col);b.box([x,.45,z],[.66,.06,.46],'#f4f4ef');
  b.box([x,.5,z],[.34,.04,.06],'#f4f4ef');
}
function shovel(b,x,z,lean){
  const top=[x+lean,1.25,z],foot=[x,.35,z];
  b.tube(foot,top,.025,.025,DARK_WOOD,5);
  b.box([x+lean*1.12,1.32,z],[.18,.05,.05],'#1e2228');
  b.box([x-lean*.08,.2,z],[.42,.5,.05],'#2f6fb8');
}
// The plywood boards: painted white with a dark kick plate and a wooden cap, staked from behind.
function boards(b){
  const hx=RINK.halfLength,hz=RINK.halfWidth,path=perimeter(hx,hz,RINK.corner);
  strip(b,path,0,.2,'#29435a');strip(b,path,.2,BOARD_TOP,'#f4f0e6');
  for(let i=0;i<path.length;i++){
    const a=path[i],c=path[(i+1)%path.length];
    b.tube([a[0],BOARD_TOP+.03,a[1]],[c[0],BOARD_TOP+.03,c[1]],.065,.065,WOOD,4);
  }
  // Stakes on the outside face, every few metres around the curve and along the sides.
  const stake=(x,z,nx,nz)=>{
    b.box([x+nx*.1,.55,z+nz*.1],[Math.abs(nz)>.5?.09:.14,1.1,Math.abs(nz)>.5?.14:.09],DARK_WOOD);
    b.tube([x+nx*.12,.75,z+nz*.12],[x+nx*.85,-.02,z+nz*.85],.04,.04,DARK_WOOD,4);
  };
  for(let i=0;i<path.length;i+=4){
    const [x,z]=path[i],[x2,z2]=path[(i+1)%path.length],d=norm([x2-x,0,z2-z]);
    // Outward normal: the path runs counterclockwise seen from above.
    stake(x,z,d[2],-d[0]);
  }
  for(let x=-STRAIGHT+2.4;x<STRAIGHT;x+=2.4)for(const side of [-1,1])stake(x,side*hz,0,side);
  // Spray-painted names on the boards, and Harbor's and Ember's doors outlined at the sin bins.
  for(const side of [-1,1])for(const x of [-16,16]){
    const txt=x*side>0?'BISCUIT BRAWL':'HOME ICE';
    sign(b,txt,[x,.62,side*(hz-.03)],[-side,0,0],[0,1,0],fitScale(txt,5,.075),side>0?'#c4363a':'#2a5f99');
  }
  for(const box of BOXES){
    const cx=(box.x0+box.x1)/2,z=BOX_SIDE*(hz-.03);
    for(const x of [cx-.55,cx+.55])b.box([x,.55,z],[.05,1,.05],'#edbb56');
    b.box([cx,1.03,z],[1.15,.05,.05],'#edbb56');
  }
  crease(b,-RINK.goal,-1);crease(b,RINK.goal,1);
}
// Snowbanks pushed up behind the side boards: where a big hit sends a skater.
function snowbanks(b){
  for(const side of [-1,1]){
    for(let x=-STRAIGHT+.8;x<=STRAIGHT-.8;x+=1.3){
      if(snowTop(x,side*SNOW_PEAK)<=0)continue;
      const h=SNOW_HEIGHT*(.9+rnd(x*7+side)*.2);
      b.ellipsoid([x,0,side*SNOW_PEAK],[1.05,h,SNOW_HALF],rnd(x*3+side*5)>.5?SNOW:SNOW_SHADE,10,6);
    }
  }
  // Piles at the corners and ends, where the ice was shoveled off.
  for(const sx of [-1,1])for(const sz of [-1,1]){
    for(let k=0;k<5;k++){
      const a=k*Math.PI/10,r=RINK.corner+2.2;
      const x=sx*(RINK.halfLength-RINK.corner+r*Math.cos(a)),z=sz*(RINK.halfWidth-RINK.corner+r*Math.sin(a));
      b.ellipsoid([x,0,z],[1.5,.85+rnd(k+sx*3+sz*7)*.4,1.5],k%2?SNOW:SNOW_SHADE,10,6);
    }
  }
}
// Behind each net, a backstop of netting on tall posts keeps pucks out of the neighbor's yard.
function backstops(b){
  const hx=RINK.halfLength,hz=RINK.halfWidth,r=RINK.corner,top=3.4;
  for(const end of [-1,1]){
    const pts=[];
    for(let j=0;j<=12;j++){
      const a=-Math.PI/2+j*Math.PI/12;
      const x=end*(hx-r+(r+.35)*Math.cos(a)),z=(hz-r+(r+.35))*Math.sin(a);
      pts.push([x,Math.max(-hz-.35,Math.min(hz+.35,z))]);
    }
    for(const [i,[x,z]] of pts.entries())if(i%2===0)b.tube([x,0,z],[x,top+.1,z],.055,.05,'#4b5560',6);
    for(let k=1;k<=7;k++){
      const y=BOARD_TOP+(top-BOARD_TOP)*k/7;
      for(let i=0;i<pts.length-1;i++)b.tube([pts[i][0],y,pts[i][1]],[pts[i+1][0],y,pts[i+1][1]],.011,.011,'#2c333b',3);
    }
    for(let i=0;i<pts.length-1;i++)for(let k=1;k<6;k++){
      const t=k/6,x=pts[i][0]+(pts[i+1][0]-pts[i][0])*t,z=pts[i][1]+(pts[i+1][1]-pts[i][1])*t;
      b.tube([x,BOARD_TOP,z],[x,top,z],.009,.009,'#2c333b',3);
    }
  }
}
// Team benches on the bench side: planks on cinder blocks, team blankets and a painted sign.
function benches(b){
  const hz=RINK.halfWidth,z=BENCH_SIDE;
  for(const bench of BENCHES){
    const w=bench.x1-bench.x0,cx=(bench.x0+bench.x1)/2,team=bench.team?'#c62525':'#103eb2';
    b.box([cx,-.01,z*(hz+1.3)],[w+.6,.06,2.4],'#c9d4df');
    for(const x of [bench.x0+.6,cx,bench.x1-.6])b.box([x,.2,z*(hz+1.35)],[.4,.4,.4],'#8d949b');
    b.box([cx,.45,z*(hz+1.35)],[w-.2,.1,.5],WOOD);
    b.box([cx,.51,z*(hz+1.35)],[w-1.6,.03,.54],team);
    // A pallet fence behind the bench with the team's name painted on. The name sits above
    // the boards (BOARD_TOP): lower down, the boards hid the bottom of the letters and from
    // the ice only their tops showed, which read like garbled or upside-down text.
    b.box([cx,.85,z*(hz+2.15)],[w+.2,1.7,.1],'#b99266');
    for(let x=bench.x0;x<=bench.x1+.01;x+=1)b.box([x,.85,z*(hz+2.22)],[.12,1.7,.06],DARK_WOOD);
    b.box([cx,1.6,z*(hz+2.09)],[w-.6,.18,.03],team);
    sign(b,bench.team?'EMBER':'HARBOR',[cx,BENCH_NAME_Y,z*(hz+2.08)],[-z,0,0],[0,1,0],BENCH_NAME_SCALE,'#fff6da');
    cooler(b,bench.x1-.7,z*(hz+.8),bench.team?'#c4363a':'#2a5f99');
    for(let k=0;k<4;k++)b.tube([bench.x0+.9+k*.35,.5,z*(hz+1.2)],[bench.x0+.9+k*.35,.76,z*(hz+1.2)],.04,.04,k%2?'#f2f2ea':team,6);
  }
}
// The sin bins across the ice: two lawn chairs per team, right where the penalty seats are.
function sinBins(b){
  const hz=RINK.halfWidth,z=BOX_SIDE;
  for(const box of BOXES){
    const cx=(box.x0+box.x1)/2,col=box.team?'#d0453a':'#2f63b5';
    b.box([cx,-.01,z*(hz+1.3)],[box.x1-box.x0+.5,.06,2.6],'#c9d4df');
    for(const slot of [0,1])lawnChair(b,cx+(slot-.5)*1.3,z*(hz+1.15),z,col);
    b.tube([cx+1.8,0,z*(hz+2.1)],[cx+1.8,1.9,z*(hz+2.1)],.04,.04,DARK_WOOD,5);
    b.box([cx+1.8,1.75,z*(hz+2.08)],[1.7,.62,.05],'#efe3c4');
    sign(b,'SIN BIN',[cx+1.8,1.84,z*(hz+2.05)],[-z,0,0],[0,1,0],.05,'#1e2228');
    sign(b,box.team?'EMBER':'HARBOR',[cx+1.8,1.6,z*(hz+2.05)],[-z,0,0],[0,1,0],.042,col);
  }
}
// Floodlight poles at the corners with string lights strung between them along the sides.
function lights(b){
  const poles=[];
  for(const sx of [-1,1])for(const sz of [-1,1]){
    const x=sx*23,z=sz*(RINK.halfWidth+5.2);poles.push([x,z]);
    b.tube([x,0,z],[x,7.6,z],.13,.1,'#4a5561',6);
    b.box([x,7.7,z],[1.6,.12,.18],'#4a5561');
    for(const k of [-1,1]){
      b.box([x+k*.5,7.55,z-sz*.12],[.48,.34,.3],'#2c333b');
      b.box([x+k*.5,7.5,z-sz*.28],[.4,.26,.03],'#fff4cf');
    }
  }
  const bulbs=['#ff5b4a','#ffcf4a','#59d68a','#4aa8ff','#ffffff'];
  for(const sz of [-1,1]){
    const a=[-23,6.9,sz*(RINK.halfWidth+5.2)],c=[23,6.9,sz*(RINK.halfWidth+5.2)];
    let prev=a;
    for(let i=1;i<=46;i++){
      const t=i/46,x=a[0]+(c[0]-a[0])*t,y=a[1]-Math.sin(t*Math.PI)*1.5,p=[x,y,a[2]];
      b.tube(prev,p,.012,.012,'#1e2228',3);prev=p;
      b.ellipsoid([x,y-.09,a[2]],[.07,.1,.07],bulbs[i%bulbs.length],5,4);
    }
  }
  // And across each end, pole to pole.
  for(const sx of [-1,1]){
    const z0=-(RINK.halfWidth+5.2),z1=RINK.halfWidth+5.2;let prev=[sx*23,6.9,z0];
    for(let i=1;i<=28;i++){
      const t=i/28,z=z0+(z1-z0)*t,y=6.9-Math.sin(t*Math.PI)*1.1,p=[sx*23,y,z];
      b.tube(prev,p,.012,.012,'#1e2228',3);prev=p;
      b.ellipsoid([sx*23,y-.09,z],[.07,.1,.07],bulbs[(i+2)%bulbs.length],5,4);
    }
  }
}
// The house at the +x end, its back deck facing the rink, with family watching from the rail.
function house(b){
  const x0=40.5,depth=10,w=18,h=6.4,cx=x0+depth/2,siding='#b6544a',trim='#f4efe4',roof='#3a3f4a';
  b.box([cx,h/2,0],[depth,h,w],siding);
  // Gable roof running along z, with snow on top.
  const top=h+3.2;
  for(const s of [-1,1]){
    const lo=[cx+s*(depth/2+.6),h-.1],dx=cx-lo[0],dy=top-lo[1],len=Math.hypot(dx,dy);
    const u=[0,0,1],v=[dx/len,dy/len,0],nrm=cross(u,v),out=s>0?mul(nrm,-1):nrm;
    const mid=[(lo[0]+cx)/2,(lo[1]+top)/2,0];
    b.box(mid,[w+.8,len,.24],roof,[u,v,nrm]);
    b.box(add(mid,mul(out,.15)),[w+.8,len*.86,.08],SNOW,[u,v,nrm]);
  }
  for(const s of [-1,1])b.tri([cx-depth/2,h,s*w/2],[cx+depth/2,h,s*w/2],[cx,top,s*w/2],siding,[0,0,s],[0,0,s],[0,0,s]);
  b.box([cx-depth/2-.3,top-1.2,3.5],[.9,2.6,.9],'#7d5a4a');
  // Lit windows on the rink side, upstairs and down, and a sliding door onto the deck.
  for(const z of [-6.5,-3.2,3.2,6.5]){
    b.box([x0-.03,4.6,z],[.06,1.3,1.4],trim);b.box([x0-.06,4.6,z],[.03,1.1,1.2],'#ffd88a');
  }
  for(const z of [-6.5,6]){b.box([x0-.03,1.9,z],[.06,1.3,1.8],trim);b.box([x0-.06,1.9,z],[.03,1.1,1.6],'#ffd88a')}
  b.box([x0-.03,1.55,0],[.06,2.5,3.2],trim);b.box([x0-.06,1.55,0],[.03,2.3,3],'#ffcf7a');
  sign(b,'BISCUIT BRAWL',[x0-.08,3.15,0],[0,0,1],[0,1,0],fitScale('BISCUIT BRAWL',4.2,.07),'#fff6da');
  // The deck: posts, boards, a rail and steps down to the yard.
  const dx0=x0-4.2,deckY=1.1;
  b.box([(dx0+x0)/2,deckY,0],[x0-dx0,.16,10],'#9b6a43');
  for(const z of [-5,-1.7,1.7,5])b.box([dx0+.15,deckY/2,z],[.18,deckY,.18],DARK_WOOD);
  for(const z of [-5,5])b.tube([dx0+.1,deckY+.95,z],[x0,deckY+.95,z],.05,.05,trim,5);
  b.tube([dx0+.1,deckY+.95,-5],[dx0+.1,deckY+.95,-1.3],.05,.05,trim,5);
  b.tube([dx0+.1,deckY+.95,1.3],[dx0+.1,deckY+.95,5],.05,.05,trim,5);
  for(let z=-5;z<=5.01;z+=.5)if(Math.abs(z)>1.3)b.box([dx0+.1,deckY+.5,z],[.05,.9,.05],trim);
  for(let k=0;k<4;k++)b.box([dx0-.35-k*.36,deckY-.28-k*.27,0],[.36,.1,2.4],'#9b6a43');
  for(const [i,z] of [-3.6,-2.6,2.9].entries())spectator(b,dx0+.8,deckY+.08,z,i*41+7,1);
  // Snow on the yard side of the house, and a detached garage off to one side.
  b.box([cx+2,4,-w/2-5.2],[8,4,6.5],'#c8beae');
  b.box([cx+2,4.15,-w/2-5.2],[8.4,.3,6.9],SNOW);
  b.box([cx-2.01,1.3,-w/2-5.2],[.05,2.4,4.6],'#e9e3d6');
}
function fence(b){
  const X=52,Z=30,h=1.8,col='#8b6a4b';
  const run=(a,c)=>{
    const len=Math.hypot(c[0]-a[0],c[1]-a[1]),n=Math.ceil(len/2.4);
    for(let i=0;i<=n;i++){
      const t=i/n,x=a[0]+(c[0]-a[0])*t,z=a[1]+(c[1]-a[1])*t;
      b.box([x,h/2+.1,z],[.16,h+.2,.16],DARK_WOOD);
      if(i<n){
        const t2=(i+.5)/n,mx=a[0]+(c[0]-a[0])*t2,mz=a[1]+(c[1]-a[1])*t2,along=Math.abs(c[0]-a[0])>Math.abs(c[1]-a[1]);
        b.box([mx,h/2,mz],along?[len/n-.04,h,.06]:[.06,h,len/n-.04],i%2?col:'#93714f');
        b.box([mx,h+.04,mz],along?[len/n,.08,.12]:[.12,.08,len/n],SNOW);
      }
    }
  };
  run([-X,-Z],[X,-Z]);run([-X,Z],[X,Z]);run([-X,-Z],[-X,Z]);
  run([X,-Z],[X,-12]);run([X,12],[X,Z]);
}
function yard(b){
  b.box([0,-.45,0],[160,.86,120],SNOW);
  // Trampled paths: from the deck steps to the rink, and around to the fire pit.
  b.box([36.5,-.012,0],[6,.02,2.6],SNOW_SHADE);
  b.box([-37,-.012,-19],[5,.02,5],SNOW_SHADE);
  // Fire pit with a couple of chairs, and a snowman guarding the far corner.
  for(let k=0;k<10;k++){const a=k*Math.PI/5;b.box([-37+Math.cos(a)*1,.12,-19+Math.sin(a)*1],[.42,.26,.42],'#7a7f86')}
  b.disc(-37,.06,-19,.75,.75,'#ff8a2a');b.disc(-37,.08,-19,.45,.45,'#ffd65a');
  for(const a of [0,1.2,2.3])b.tube([-37+Math.cos(a)*.6,.18,-19+Math.sin(a)*.6],[-37-Math.cos(a)*.6,.3,-19-Math.sin(a)*.6],.08,.08,'#4a3222',6);
  lawnChair(b,-39.5,-19,1,'#2a7a6a');lawnChair(b,-37,-21.6,1,'#d9a032');
  snowman(b,-36,20);
  shovel(b,-14,RINK.halfWidth+2.9,.25);shovel(b,19,-(RINK.halfWidth+3.1),-.22);
  // Sticks leaning on the fence, and a spare net by the garage.
  for(let k=0;k<4;k++)b.tube([30+k*.5,0,-29.7],[30.3+k*.5,1.6,-29.85],.03,.03,k%2?'#202833':'#d9b26a',5);
  // Pines: a few in the yard corners and a ring of them past the fence.
  const trees=[[-44,-24,7],[-46,22,8],[44,24,6.5],[-30,26,5.5],[30,-26,5]];
  for(let i=0;i<26;i++){
    const a=i/26*Math.PI*2,rx=60+rnd(i*3)*8,rz=38+rnd(i*5)*7;
    trees.push([Math.cos(a)*rx,Math.sin(a)*rz,7+rnd(i*7)*6]);
  }
  trees.forEach(([x,z,h],i)=>pine(b,x,z,h,i*13));
  // The neighbors' houses beyond the fence.
  for(const [x,z,w,col] of [[-64,-6,14,'#6e7f99'],[-62,18,11,'#a58f6a'],[10,-46,16,'#7a6a8a'],[-20,46,13,'#5f8a7a']]){
    const along=Math.abs(z)>Math.abs(x);
    b.box([x,3,z],along?[w,6,8]:[8,6,w],col);
    b.box([x,6.6,z],along?[w+.6,1.2,8.6]:[8.6,1.2,w+.6],'#3a3f4a');
    b.box([x,7.25,z],along?[w+.6,.15,8.6]:[8.6,.15,w+.6],SNOW);
    for(const k of [-1,1]){
      const p=along?[x+k*w*.25,3.8,z-Math.sign(z)*4.03]:[x-Math.sign(x)*4.03,3.8,z+k*w*.25];
      b.box(p,along?[1.3,1.1,.05]:[.05,1.1,1.3],'#ffd88a');
    }
  }
}
export function buildBackyard(){
  const b=new Batch();
  yard(b);
  iceSurface(b,{crest:false,ice:'#c9e3ec',scratches:900});
  // Plain ice at center: no crest in the backyard.
  boards(b);snowbanks(b);backstops(b);benches(b);sinBins(b);lights(b);house(b);fence(b);
  return {solid:b,glass:new Batch(),nets:[buildNet(-1),buildNet(1)],cones:buildCones()};
}
// The static meshes for an arena: Harbor Park with its plaza, the frozen pond, or the backyard rink.
export function buildScene(id){
  if(id==='harbor'){const a=buildArena();buildPlaza(a.solid);return a}
  if(id==='pond')return buildPond();
  return buildBackyard();
}
