import {add,sub,mul,dot,forward,right,clamp,angleDelta} from './geometry.js';
import {RINK,constrainPoint,BENCHES,BENCH_SIDE} from './rink.js';
import {chaos,feed,updateNets,updateProps} from './hits.js';

// Phase 4: the Zamboni. It comes out after every period and stays quick. On its own it
// runs one fast lap that spirals in. In a match you can take the wheel (E, controller A,
// touch DRIVE): the intermission waits while you drive, cleaning pays coins, and so does
// chaos (bowling over a net, rattling the boards, flinging gear, donuts). The fresh-ice
// grid, the coins and the chaos are plain data on sim.zamboni.
export const ZAMBONI={
  cols:40,rows:16,halfWidth:1.1,halfLength:2,
  // The conditioner at the back: cells whose centers fall inside it are clean.
  brushLat:1.25,brushLon:.95,
  autoLaps:1.5,autoShrink:.42,
  max:10,reverse:3.5,accel:6.5,brake:13,drag:.7,turn:1.9,
  limit:25,afterDrive:1.6,
  coins:30,bonus:10,bonusAt:.9,chaosCap:30,
  chaos:{net:6,boards:2,gear:1,donut:1},boardsSpeed:5,donutTurn:1.35,donutSpeed:5.5,donutEvery:1.5
};
const X0=-RINK.halfLength,Z0=-RINK.halfWidth;
const CW=2*RINK.halfLength/ZAMBONI.cols,CH=2*RINK.halfWidth/ZAMBONI.rows;
export const cellCenter=i=>[X0+(i%ZAMBONI.cols+.5)*CW,0,Z0+(Math.floor(i/ZAMBONI.cols)+.5)*CH];
// Cells whose centers are on the ice, inside the rounded corners.
const ICE=(()=>{
  const out=[];
  for(let i=0;i<ZAMBONI.cols*ZAMBONI.rows;i++){
    const c=cellCenter(i);if(!constrainPoint([...c],[0,0,0],.45))out.push(i);
  }
  return out;
})();
export const ICE_CELLS=ICE.length;
const onIce=new Set(ICE);

// Everyone heads for the benches while the ice is cleaned; skaters in the box stay put,
// and a fight that's still going keeps going where it is.
function clearIce(sim){
  for(const team of [0,1]){
    const b=BENCHES.find(q=>q.team===team);
    const people=[...sim.skaters.filter(s=>s.team===team&&!s.boxed&&!s.fight),...sim.goalies.filter(g=>g.team===team)];
    people.forEach((s,i)=>{
      const x=b.x0+(i+.5)*(b.x1-b.x0)/people.length;
      s.pos=[x,0,BENCH_SIDE*(RINK.halfWidth+.95)];s.vel=[0,0,0];s.yaw=BENCH_SIDE<0?0:Math.PI;
      s.ragdoll=null;s.outside=null;s.stun=0;
    });
  }
  for(const p of sim.pucks){p.owner=null;p.vel=[0,0,0];p.lock=1}
  sim.pucks=sim.pucks.slice(0,1);
  if(sim.pucks[0])sim.pucks[0].pos=[0,.1,0];
}
// The automatic lap: an oval around the rink that tightens toward center ice.
function autoPose(z){
  const k=clamp(z.t/z.duration,0,1),turns=ZAMBONI.autoLaps*2*Math.PI;
  const a=RINK.halfLength-4.4,b=RINK.halfWidth-2.7,r=1-ZAMBONI.autoShrink*k;
  const th=Math.PI+turns*k;
  return {pos:[a*r*Math.cos(th),0,b*r*Math.sin(th)],th,a,b,r};
}
export function startZamboni(sim,duration=5){
  clearIce(sim);
  const z=sim.zamboni={driver:'auto',t:0,duration,clean:new Array(ZAMBONI.cols*ZAMBONI.rows).fill(0),
    pos:[0,0,0],yaw:0,speed:0,turnRate:0,drive:0,coins:0,chaos:0,chaosLog:[],boardsCool:0,donut:0,done:false,exit:0};
  const p=autoPose(z);z.pos=p.pos;z.yaw=Math.PI;
  return z;
}
export function stopZamboni(sim){sim.zamboni=null}
export const zamboniFor=sim=>sim.mode==='match'&&sim.match?.phase==='intermission'?sim.zamboni:null;
// Clean fraction of the ice, 0 to 1.
export function cleanShare(z){
  if(!z)return 0;
  let n=0;for(const i of ICE)n+=z.clean[i]?1:0;
  return n/ICE_CELLS;
}
const corners=z=>{
  const f=forward(z.yaw);
  return {f,r:right(z.yaw),front:add(z.pos,mul(f,ZAMBONI.halfLength-.4)),rear:add(z.pos,mul(f,-(ZAMBONI.halfLength-.4)))};
};
function cellsNear(p,reach){
  const c0=clamp(Math.floor((p[0]-reach-X0)/CW),0,ZAMBONI.cols-1),c1=clamp(Math.floor((p[0]+reach-X0)/CW),0,ZAMBONI.cols-1);
  const r0=clamp(Math.floor((p[2]-reach-Z0)/CH),0,ZAMBONI.rows-1),r1=clamp(Math.floor((p[2]+reach-Z0)/CH),0,ZAMBONI.rows-1);
  const out=[];
  for(let r=r0;r<=r1;r++)for(let c=c0;c<=c1;c++){const i=r*ZAMBONI.cols+c;if(onIce.has(i))out.push(i)}
  return out;
}
// Mark the cells under a strip across the machine: the conditioner cleans, donuts scuff.
function sweep(z,at,value){
  const {f,r}=corners(z);
  for(const i of cellsNear(at,2.2)){
    const d=sub(cellCenter(i),at);
    if(Math.abs(dot(d,r))<ZAMBONI.brushLat&&Math.abs(dot(d,f))<ZAMBONI.brushLon)z.clean[i]=value;
  }
}
function addChaos(sim,z,kind,why){
  const n=Math.min(ZAMBONI.chaos[kind],ZAMBONI.chaosCap-z.chaos);
  const c=chaos(sim);c.hype=Math.max(c.hype,kind==='net'?3:1.6);
  z.chaosLog.push(kind);
  if(n<=0)return 0;
  z.chaos+=n;
  sim.emit('Zamboni chaos!  '+why+'  +'+n);
  return n;
}
function knockNet(sim,z,net){
  const {f}=corners(z);
  net.off=true;net.timer=99;
  net.vel=[f[0]*Math.max(2,Math.abs(z.speed))*.45,0,f[2]*Math.max(2,Math.abs(z.speed))*.45+(sim.random()-.5)];
  net.spin=(sim.random()<.5?-1:1)*(.6+sim.random()*.6);
  addChaos(sim,z,'net','Net bowled over');
}
// Your driving: throttle and brake on forward and back, steering on left and right.
function drive(sim,z,dt,input){
  const [steer,throttle]=input.drive||[0,0];
  const want=throttle>0?ZAMBONI.max*throttle:throttle<0?-ZAMBONI.reverse*-throttle:0;
  const rate=throttle&&Math.sign(want)!==Math.sign(z.speed)&&Math.abs(z.speed)>.3?ZAMBONI.brake:throttle?ZAMBONI.accel:ZAMBONI.drag;
  z.speed+=clamp(want-z.speed,-rate*dt,rate*dt);
  // Steering bites with speed, and reverses when backing up, like a real cart. Holding the
  // throttle gives the wheels some bite even when the machine isn't moving, so a nose
  // pushed into the boards can turn away instead of being stuck until you back up.
  const grip=Math.max(clamp(Math.abs(z.speed)/4,0,1),.5*Math.abs(throttle))*Math.sign(z.speed||throttle||1);
  z.turnRate+=(-clamp(steer,-1,1)*ZAMBONI.turn*grip-z.turnRate)*(1-Math.exp(-dt*7));
  z.yaw+=z.turnRate*dt;
  z.pos=add(z.pos,mul(forward(z.yaw),z.speed*dt));
  // Keep both ends inside the boards. The boards stop the part of the motion that goes
  // into them, so a glancing hit slides along; hitting them hard rattles the glass.
  const {front,rear}=corners(z),fwd=forward(z.yaw),fv=mul(fwd,z.speed),rv=mul(fwd,z.speed);
  const hitFront=constrainPoint(front,fv,ZAMBONI.halfWidth+.3,0),hitRear=constrainPoint(rear,rv,ZAMBONI.halfWidth+.3,0);
  if(hitFront||hitRear){
    z.pos=mul(add(front,rear),.5);
    const along=sub(front,rear);
    if(Math.hypot(along[0],along[2])>.5)z.yaw=Math.atan2(along[0],along[2]);
    const v=hitFront&&hitRear?mul(add(fv,rv),.5):hitFront?fv:rv;
    const kept=dot(v,forward(z.yaw)),impact=Math.abs(z.speed-kept);
    if(impact>ZAMBONI.boardsSpeed&&z.boardsCool<=0){addChaos(sim,z,'boards','Boards rattled');z.boardsCool=1}
    z.speed=kept;
  }
  z.boardsCool=Math.max(0,z.boardsCool-dt);
  // Nets come off their pegs.
  for(const net of chaos(sim).nets){
    if(net.off)continue;
    const at=[net.dir*(RINK.goal+.55),0,0];
    if(Math.hypot(front[0]-at[0],front[2]-at[2])<1.75||Math.hypot(z.pos[0]-at[0],z.pos[2]-at[2])<1.9)knockNet(sim,z,net);
  }
  // Gear left on the ice gets flung.
  for(const q of chaos(sim).props){
    if(q.zam||Math.abs(z.speed)<2||q.pos[1]>.5)continue;
    if(Math.hypot(front[0]-q.pos[0],front[2]-q.pos[2])>1.5)continue;
    const f=forward(z.yaw);q.vel=add(mul(f,Math.abs(z.speed)*1.3),[0,3.2,0]);q.spin=(sim.random()-.5)*20;q.zam=true;
    addChaos(sim,z,'gear','Gear flung');
  }
  // Donuts: tight turns at speed scuff the ice back up, and the crowd loves it.
  if(Math.abs(z.turnRate)>ZAMBONI.donutTurn&&Math.abs(z.speed)>ZAMBONI.donutSpeed){
    z.donut+=dt;sweep(z,front,0);
    if(z.donut>=ZAMBONI.donutEvery){z.donut=0;addChaos(sim,z,'donut','Donuts')}
  }else z.donut=Math.max(0,z.donut-dt*.5);
  sweep(z,rear,1);
}
// Pay out and hand the ice back. The intermission runs out a short beat after.
export function finishDrive(sim,z=sim.zamboni){
  if(!z||z.driver!=='you')return null;
  const share=cleanShare(z),pct=Math.round(share*100);
  const clean=Math.floor(share*ZAMBONI.coins)+(share>=ZAMBONI.bonusAt?ZAMBONI.bonus:0);
  z.coins=clean;z.driver='done';z.exit=0;z.done=true;
  const rewards=(sim.fanEvents||(sim.fanEvents=[]));
  if(clean>0)rewards.push({n:clean,why:'Zamboni: '+pct+'% clean'});
  if(z.chaos>0)rewards.push({n:z.chaos,why:'Zamboni chaos'});
  feed(sim,'zamboni',{who:'you',clean:pct,coins:clean,chaos:z.chaos});
  sim.emit('Zamboni done  /  '+pct+'% clean  /  +'+(clean+z.chaos)+' coins');
  if(sim.match)sim.match.timer=Math.min(sim.match.timer,ZAMBONI.afterDrive);
  return {pct,clean,chaos:z.chaos};
}
// One step of the intermission. Called by the simulation while play is stopped.
export function updateZamboni(sim,dt,input={}){
  const z=zamboniFor(sim);if(!z)return;
  const human=!sim.spectating;
  if(z.driver==='auto'){
    z.t+=dt;
    if(input.interact&&human){z.driver='you';z.t=0;z.speed=Math.min(6,z.speed);sim.emit('You have the wheel!  Clean the ice for coins');return}
    const prev=z.pos,p=autoPose(z);
    z.pos=p.pos;const d=sub(z.pos,prev);
    if(Math.hypot(d[0],d[2])>1e-5){z.yaw+=angleDelta(z.yaw,Math.atan2(d[0],d[2]));z.speed=Math.hypot(d[0],d[2])/dt}
    sweep(z,corners(z).rear,1);
  }else if(z.driver==='you'){
    z.t+=dt;
    if(input.interact||z.t>=ZAMBONI.limit||cleanShare(z)>=.995){finishDrive(sim,z);return}
    drive(sim,z,dt,input);
  }else{
    // Done: it rolls off toward the gate behind the benches' end of the rink.
    z.exit+=dt;z.speed=Math.min(ZAMBONI.max,Math.max(3,z.speed+6*dt));
    z.pos=add(z.pos,mul(forward(z.yaw),z.speed*dt));
    constrainPoint(z.pos,[0,0,0],ZAMBONI.halfWidth+.3,0);
  }
  const c=chaos(sim);c.hype=Math.max(0,c.hype-dt);
  updateNets(sim,dt);updateProps(sim,dt);
}
export function canDrive(sim){
  const z=zamboniFor(sim);return !!z&&z.driver==='auto'&&!sim.spectating;
}
export const driving=sim=>zamboniFor(sim)?.driver==='you';
export const driveTimeLeft=z=>z?.driver==='you'?Math.max(0,ZAMBONI.limit-z.t):0;
// A chase camera behind the machine while you drive; a broadcast angle while it laps on its own.
export function zamboniCamera(z){
  const f=forward(z.yaw);
  if(z.driver==='you')return {eye:add(z.pos,add(mul(f,-9),[0,5.6,0])),at:add(z.pos,add(mul(f,5),[0,.8,0]))};
  return {eye:[z.pos[0]*.55,9.5,-RINK.halfWidth-9],at:[z.pos[0],.6,z.pos[2]]};
}

// Drawing. The machine is boxes: the white body, the blue snow tank, the cab with its
// driver, and the conditioner dragging behind with a wet shine.
export function drawZamboni(b,z,time=0){
  const f=forward(z.yaw),r=right(z.yaw),up=[0,1,0],axes=[r,up,f];
  const at=(x,y,w)=>add(z.pos,add(mul(r,x),add(mul(up,y),mul(f,w))));
  b.box(at(0,.55,0),[2.15,.8,3.4],'#f3f6f4',axes);
  b.box(at(0,.18,0),[2.25,.22,3.6],'#273444',axes);
  b.box(at(0,1.35,-.55),[1.9,.95,1.9],'#2f7fd0',axes);
  b.box(at(0,1.86,-.55),[1.96,.08,1.96],'#f5c445',axes);
  b.box(at(0,1.08,.95),[1.5,.36,.9],'#e8eef0',axes);
  b.box(at(.45,1.75,.95),[.06,1.05,.06],'#3a4552',axes);b.box(at(-.45,1.75,.95),[.06,1.05,.06],'#3a4552',axes);
  b.box(at(0,2.3,.95),[1.15,.06,1.1],'#3a4552',axes);
  // The driver: a jacket, a head and a cap.
  b.box(at(0,1.55,.85),[.55,.55,.38],z.driver==='you'?'#1554da':'#2c3a4f',axes);
  b.ellipsoid(at(0,2.0,.85),[.17,.19,.17],'#c98a5c',8,6,axes);
  b.box(at(0,2.17,.89),[.36,.07,.38],'#f5c445',axes);
  b.box(at(0,.32,-1.95),[2.3,.32,.5],'#5a6875',axes);
  b.box(at(0,.045,-2.6),[2.3,.02,1.1],'#e9fbff',axes);
  for(const x of [-.9,.9])for(const w of [-1.1,1.15])b.ellipsoid(at(x,.3,w),[.15,.3,.3],'#151b24',8,6,axes);
  // A flashing amber beacon.
  if(Math.sin(time*9)>0)b.ellipsoid(at(.7,2.42,.95),[.09,.08,.09],'#ffb21f',6,4,axes);
}
// Scuffed ice still waiting for the Zamboni, drawn as runs of cells along each row.
export function drawIceWear(b,z){
  for(let row=0;row<ZAMBONI.rows;row++){
    let start=-1;
    for(let c=0;c<=ZAMBONI.cols;c++){
      const i=row*ZAMBONI.cols+c,dirty=c<ZAMBONI.cols&&onIce.has(i)&&!z.clean[i];
      if(dirty&&start<0)start=c;
      if(!dirty&&start>=0){
        const x0=X0+start*CW,x1=X0+c*CW,z0=Z0+row*CH+.12,z1=Z0+(row+1)*CH-.12;
        b.quad([x0,.036,z0],[x0,.036,z1],[x1,.036,z1],[x1,.036,z0],(row+start)%2?'#cbdde4':'#c6d9e1',[0,1,0]);
        start=-1;
      }
    }
  }
}
