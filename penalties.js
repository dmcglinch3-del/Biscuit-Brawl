import {add,sub,mul,angleDelta} from './geometry.js';
import {RINK,BENCH_SIDE} from './rink.js';
import {feed} from './hits.js';

// Phase 3: the penalty box and the referee's calls. The boxes sit across the ice from
// the benches, one per team. A penalized skater skates to their box door, sits out the
// time (which starts with the call and only runs during live play) and comes back on through the same door.
export const BOX_SIDE=-BENCH_SIDE;
export const BOXES=[{team:0,x0:-6.2,x1:-2.2},{team:1,x0:2.2,x1:6.2}];
export const PENALTY={box:30,minor:10,fightLoser:30,interference:30};
export const boxFor=team=>BOXES.find(b=>b.team===team);
const mid=b=>(b.x0+b.x1)/2;
// Just inside the boards at the box door, and the seat behind the boards.
export function boxDoor(team){return [mid(boxFor(team)),0,BOX_SIDE*(RINK.halfWidth-.85)]}
export function boxSeat(team,slot=0){
  const b=boxFor(team);
  return [mid(b)+(slot-.5)*1.3,0,BOX_SIDE*(RINK.halfWidth+1.15)];
}
// Out of play: in or heading to the box, or in a fight (fights.js).
export const boxed=s=>!!s?.boxed;
export const seated=s=>s?.boxed?.phase==='seated';
export const inPlay=s=>!!s&&!s.boxed&&!s.fight&&!s.outside;
function slotFor(sim,s){
  const taken=new Set(sim.skaters.filter(o=>o!==s&&o.team===s.team&&seated(o)).map(o=>o.boxed.slot));
  return taken.has(0)?1:0;
}
// The referee's call. In a match the skater goes to the box; anywhere else the call is only announced.
export function callPenalty(sim,s,call,seconds,{now=false}={}){
  if(!s||s.kind==='goalie')return false;
  const match=sim.mode==='match'&&sim.match;
  feed(sim,'penalty',{who:s.id,team:s.team,call,seconds,boxed:!!match});
  if(!match){sim.emit(call+'  /  '+seconds+' s in a match');return false}
  (match.penalties||(match.penalties=[])).push({team:s.team,player:s.id,call,seconds,period:match.period,
    clock:Math.round(match.clock),served:true});
  sim.emit('Penalty  /  '+(s.id==='you'?'#9 YOU':s.id)+'  /  '+call);
  sendToBox(sim,s,call,seconds,now);
  return true;
}
// Stacked calls add up; a skater already on the way keeps going.
export function sendToBox(sim,s,call,seconds,now=false){
  if(s.boxed){s.boxed.time+=seconds;s.boxed.total+=seconds;return}
  const p=sim.owned(s.id);if(p){p.owner=null;p.lock=.3}
  s.boxed={phase:'going',time:seconds,total:seconds,call,slot:0};
  s.quickRelease=null;s.check=s.poke=s.deke=0;
  if(now)seat(sim,s);
}
function seat(sim,s){
  s.boxed.phase='seated';s.boxed.slot=slotFor(sim,s);
  s.pos=boxSeat(s.team,s.boxed.slot);s.vel=[0,0,0];s.yaw=BOX_SIDE>0?Math.PI:0;
  s.ragdoll=null;s.outside=null;s.stun=.1;
}
function release(sim,s){
  s.boxed=null;s.pos=boxDoor(s.team);s.vel=[0,0,-BOX_SIDE*3];s.yaw=BOX_SIDE>0?Math.PI:0;
  s.stun=0;s.recovery=Math.max(s.recovery||0,.8);s.possessCooldown=.3;
  feed(sim,'box-out',{who:s.id});
  if(s.id==='you')sim.emit('Out of the box!');
}
export function clearPenalties(sim){
  for(const s of sim.skaters)if(s.boxed){s.boxed=null;s.stun=0}
}
// Goaltender interference and other calls made at a stoppage land on the penalty sheet
// (match.js); anything not yet served goes straight to the box.
function serveSheet(sim){
  for(const pen of sim.match.penalties||[]){
    if(pen.served)continue;
    pen.served=true;pen.seconds=pen.seconds||PENALTY.interference;
    const s=sim.skaters.find(k=>k.id===pen.player);
    if(s){feed(sim,'penalty',{who:s.id,team:s.team,call:pen.call,seconds:pen.seconds,boxed:true});sendToBox(sim,s,pen.call,pen.seconds,true)}
  }
}
// Called every step of a match, live or not. live: the match clock is running.
export function updatePenalties(sim,dt,live){
  const m=sim.match;if(!m)return;
  if(m.phase==='shootout'||m.phase==='attempt'||m.phase==='final'){clearPenalties(sim);return}
  serveSheet(sim);
  for(const s of sim.skaters){
    const b=s.boxed;if(!b)continue;
    if(b.phase==='going'){
      // The box clock starts with the call: getting up and skating over count as time served.
      if(live)b.time=Math.max(0,b.time-dt);
      if(b.time<=0&&!s.ragdoll&&!s.outside){release(sim,s);continue}
      // Down on the ice: wait to get up. Play stopped: skip the skate over.
      if(s.ragdoll||s.outside)continue;
      if(!live){seat(sim,s);continue}
      const door=boxDoor(s.team),d=sub(door,s.pos);d[1]=0;
      const len=Math.hypot(d[0],d[2]);
      if(len<.7){seat(sim,s);continue}
      const want=mul(d,Math.min(8.5,len*3)/len),dv=sub(want,s.vel);
      s.vel=add(s.vel,mul(dv,Math.min(1,10*dt)));s.pos=add(s.pos,mul(s.vel,dt));s.pos[1]=0;
      s.yaw+=angleDelta(s.yaw,Math.atan2(d[0],d[2]))*(1-Math.exp(-dt*8));
      s.stride=(s.stride||0)+dt*(3+Math.hypot(s.vel[0],s.vel[2])*.85);
      s.stun=Math.max(s.stun||0,.05);
      continue;
    }
    s.pos=boxSeat(s.team,b.slot);s.vel=[0,0,0];s.stun=Math.max(s.stun||0,.1);
    if(live)b.time=Math.max(0,b.time-dt);
    if(b.time<=0)release(sim,s);
  }
}
// Who takes the faceoff for a team: the first skater who isn't boxed or fighting.
export function faceoffCenter(sim,team){
  const ready=sim.skaters.filter(s=>s.team===team&&!s.boxed&&!s.fight);
  return ready[0]||null;
}
// How many skaters each team has on the ice, for the power-play display.
export function strength(sim){
  return [0,1].map(t=>sim.skaters.filter(s=>s.team===t&&!s.boxed).length);
}
// Whether you take the draw yourself: in the box or in a fight, a teammate takes it.
export const takesDraw=sim=>faceoffCenter(sim,0)===sim.player;
export const boxTime=s=>s?.boxed?Math.ceil(s.boxed.time):0;
