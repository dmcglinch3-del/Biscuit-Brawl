import {add,sub,mul,dot,norm,clamp} from './geometry.js';
import {RINK,constrainPoint,STRAIGHT,BENCHES,BENCH_SIDE,BENCH_SEAT,STAND_FRONT,STAND_ROW,standFloor,benchAt,snowTop,sinBinAt,SNOW_PEAK,SNOW_HALF} from './rink.js';
import {createRagdoll,stepRagdoll} from './ragdoll.js';
import {bankHeight,DRIFT_LIMIT} from './pond.js';

// Phase 1: bigger hits. Injuries, glass, bench launches, goalie crashes and broken sticks
// all start from a knockdown, so they share one module and plain-data state on sim.chaos.
export const HIT={injury:5.8,helmet:10.5,stick:9,bench:7,glass:11,slapSnap:36,goalieCrash:6.2};
export const PANELS=18,PANEL_WIDTH=2*STRAIGHT/PANELS;

export function initChaos(sim){
  sim.chaos={glass:[],nets:[netState(-1),netState(1)],props:[],hype:0};
  sim.feed=[];
  return sim.chaos;
}
function netState(dir){return {dir,off:false,offset:[0,0,0],vel:[0,0,0],tilt:0,timer:0}}
export function chaos(sim){return sim.chaos||initChaos(sim)}
export function feed(sim,type,data={}){
  if(sim.replaying)return;
  (sim.feed||(sim.feed=[])).push({type,t:Math.round(sim.time*1000)/1000,...data});
  sim.feedCount=(sim.feedCount||0)+1;
  if(sim.feed.length>60)sim.feed.splice(0,sim.feed.length-60);
}
export function benchFor(team){return BENCHES.find(b=>b.team===team)}
export function panelAt(x,z){
  if(Math.abs(x)>=STRAIGHT||benchAt(x,z))return -1;
  const index=clamp(Math.floor((x+STRAIGHT)/PANEL_WIDTH),0,PANELS-1);
  return benchAt(panelX(index),z)?-1:index;
}
export function panelX(index){return -STRAIGHT+(index+.5)*PANEL_WIDTH}
export function glassBroken(sim,side,index){return chaos(sim).glass.some(g=>g.side===side&&g.index===index)}
export function netOff(sim,dir){return !!chaos(sim).nets.find(n=>n.dir===dir)?.off}

// Injury, 0 to 1. The slowdown fades over the injury's duration.
export function injuryLoad(s){
  const j=s.injury;if(!j||!(j.time>0))return 0;
  return j.severity*clamp(j.time/j.dur,0,1);
}
// Phase 4: a skater on fire (heat.js) skates 12% faster.
export function speedFactor(s){return (1-.42*injuryLoad(s))*(s.fire>0?1.12:1)}
export const dazed=s=>injuryLoad(s)>.32;
export const limping=s=>!!s.injury&&s.injury.time>0&&s.injury.limp;

function injure(sim,s,power,hitter=null){
  const severity=clamp((power-HIT.injury)/9,.12,1),dur=1.8+severity*4.2;
  const old=injuryLoad(s);
  if(severity>=old)s.injury={severity,time:dur,dur,limp:severity>.3,seed:sim.random()*6.28};
  // Phase 2 replays read the hit's power and the hitter from this entry.
  feed(sim,'injury',{who:s.id,severity:Math.round(severity*100)/100,by:hitter?.id??null,power:Math.round(power*10)/10});
}
export function spawnProp(sim,kind,pos,vel,team=0){
  const props=chaos(sim).props;
  props.push({kind,pos:[...pos],vel:[...vel],yaw:sim.random()*6.28,spin:(sim.random()-.5)*18,
    roll:0,rollSpin:(sim.random()-.5)*14,life:0,team});
  if(props.length>24)props.splice(0,props.length-24);
}
export function loseHelmet(sim,s,dir){
  if(s.helmetOff)return false;
  s.helmetOff=true;
  spawnProp(sim,'helmet',add(s.pos,[0,1.75,0]),add(mul(dir,3.5+sim.random()*2),[0,3.6,0]),s.team);
  feed(sim,'helmet',{who:s.id});
  if(s.id==='you')sim.emit('Helmet off!');
  return true;
}
export function breakStick(sim,s,dir=[0,0,1]){
  if(s.stickBroken)return false;
  s.stickBroken=true;s.quickRelease=null;
  const p=sim.owned(s.id);if(p){p.owner=null;p.lock=.3}
  const at=add(s.pos,[0,.7,0]);
  spawnProp(sim,'blade',at,add(mul(dir,4),[sim.random()*2-1,3.2,sim.random()*2-1]),s.team);
  spawnProp(sim,'shaft',add(at,[0,.4,0]),add(mul(dir,2),[sim.random()*2-1,2.4,sim.random()*2-1]),s.team);
  feed(sim,'stick',{who:s.id});
  if(s.id==='you')sim.emit('Stick snapped!  Get a new one at your bench');
  return true;
}
// A full slapshot can snap the stick. The puck then dribbles off the blade.
export function maybeSnapOnShot(sim,s,p,power){
  if(!(power>=HIT.slapSnap)||s.stickBroken)return false;
  const chance=.1+.15*clamp((power-HIT.slapSnap)/4,0,1);
  if(sim.random()>=chance)return false;
  p.vel=[p.vel[0]*.32+(sim.random()-.5)*3,Math.min(p.vel[1],1)*.3,p.vel[2]*.32+(sim.random()-.5)*3];
  breakStick(sim,s,norm([p.vel[0],0,p.vel[2]]));
  return true;
}
// Give the ragdoll extra velocity (position-based bodies store it in prev).
function launchRagdoll(s,dv,flip=0){
  const rag=s.ragdoll,dt=1/120,hip=rag.points[0][1];
  rag.points.forEach((p,i)=>{
    const lift=flip*clamp(hip-p[1],-1,1);
    rag.prev[i]=sub(rag.prev[i],mul(add(dv,[0,lift,0]),dt));
  });
}
// event: the feed entry's type, when it differs from the kind of landing (a sin-bin launch lands like a bench one).
function launch(sim,s,kind,side,dir,power,event=kind){
  const rag=s.ragdoll;if(!rag)return;
  const glass=kind==='glass',snow=kind==='snowbank',drift=kind==='drift',extra=clamp(power-HIT.glass,0,6);
  // Glass sends the skater over the walkway into the first two rows of seats; the backyard
  // boards have nothing on top, so the skater flips over them into the snowbank behind.
  // At the frozen pond there's nothing to flip over: the skater plows low into the bank.
  rag.escape={kind,side,limit:glass?STAND_FRONT+2*STAND_ROW:snow?SNOW_PEAK+SNOW_HALF*.75:drift?DRIFT_LIMIT:BENCH_SEAT+.65};
  rag.maxAge=glass?3.4:snow?3:drift?2.6:2.8;
  const out=glass?6.2+extra*.25:snow?5+extra*.2:drift?3.6+extra*.15:4.4;
  launchRagdoll(s,[dir[0]*1.2,glass?4.6:snow?4.2:drift?2.4:3.6,side*out],glass?4.5:snow?4:drift?2.2:3.2);
  feed(sim,event,{who:s.id,x:Math.round(s.pos[0]*10)/10});
}
export function shatterGlass(sim,side,index,pos,dir,power){
  const c=chaos(sim);
  c.glass.push({side,index,timer:6});
  c.hype=Math.max(c.hype,4);
  if(!sim.replaying)(sim.shatters||(sim.shatters=[])).push({side,index,pos:[panelX(index),2.1,side*RINK.halfWidth],dir:[...dir],power});
  sim.emit('Glass shattered!');
  if(sim.mode==='match'&&sim.match?.phase==='play'&&!sim.match.stop)sim.match.stop={reason:'glass',delay:1.8};
}
// Called for every knockdown from a hit.
export function onKnockdown(sim,victim,hitter,power,dir){
  injure(sim,victim,power,hitter);
  const sev=victim.injury?.severity||0;
  if(power>=HIT.helmet&&sim.random()<.35+.4*sev)loseHelmet(sim,victim,dir);
  if(power>=HIT.stick&&sim.random()<.3)breakStick(sim,victim,dir);
  const side=Math.sign(victim.pos[2])||1;
  if(Math.abs(victim.pos[2])<RINK.halfWidth-2.6||dir[2]*side<.38||Math.abs(victim.pos[0])>STRAIGHT-.4)return;
  const bench=benchAt(victim.pos[0],victim.pos[2]);
  if(bench){
    if(power>=HIT.bench){launch(sim,victim,'bench',side,dir,power);chaos(sim).hype=Math.max(chaos(sim).hype,2.5)}
    return;
  }
  const index=panelAt(victim.pos[0],victim.pos[2]);
  if(index<0||power<HIT.glass)return;
  // The frozen pond has no boards at all: the skater is buried in the snowbank, or at a sin bin
  // tumbles over the log onto the stumps. Play goes on.
  if(sim.arena?.edge==='snow'){
    const bin=sinBinAt(victim.pos[0],victim.pos[2]);
    launch(sim,victim,bin?'bench':'drift',side,dir,power,bin?'sinbin':'drift');
    chaos(sim).hype=Math.max(chaos(sim).hype,3);
    sim.emit(bin?'Into the sin bin!':'Buried in the snowbank!');
    return;
  }
  // An arena without glass (the backyard rink): over the boards and into the snow. Play goes on.
  // In front of a sin bin there's no snow: the skater lands in the lawn chairs instead.
  if(sim.arena?.glass===false){
    const bin=sinBinAt(victim.pos[0],victim.pos[2]);
    launch(sim,victim,bin?'bench':'snowbank',side,dir,power,bin?'sinbin':'snowbank');
    chaos(sim).hype=Math.max(chaos(sim).hype,3);
    sim.emit(bin?'Into the sin bin!':'Into the snowbank!');
    return;
  }
  if(glassBroken(sim,side,index))return;
  shatterGlass(sim,side,index,victim.pos,dir,power);
  launch(sim,victim,'glass',side,dir,power);
}
function landingSpot(s){
  const side=s.outside.side;
  return [clamp(s.pos[0],-STRAIGHT+1.5,STRAIGHT-1.5),0,side*(RINK.halfWidth-1.1)];
}
// The ragdoll module reports recovery; a launched skater then climbs back over the boards.
export function onRecover(sim,s,rag){
  if(!rag.escape)return;
  const side=rag.escape.side;
  s.outside={kind:rag.escape.kind,side,t:0,from:[...s.pos]};
  s.pos[2]=side*Math.max(Math.abs(s.pos[2]),RINK.halfWidth+.9);
  // Through the glass they end up standing on a seat, not under the stands; in the backyard, on the snow.
  const kind=rag.escape.kind;
  s.pos[1]=kind==='glass'?standFloor(Math.abs(s.pos[2])):kind==='snowbank'?snowTop(s.pos[0],s.pos[2]):kind==='drift'?bankHeight(s.pos[0],s.pos[2]):0;
  s.outside.from=[...s.pos];
  s.vel=[0,0,0];s.stun=9;
}
const CLIMB=1.3;
function updateOutside(sim,s,dt){
  const o=s.outside;
  const wait=o.kind==='glass'?.9:o.kind==='snowbank'||o.kind==='drift'?.6:.25;
  o.t+=dt;s.vel=[0,0,0];s.stun=Math.max(s.stun||0,.1);
  if(sim.mode==='match'&&o.kind==='glass')return; // play stops; the next faceoff brings everyone back
  if(o.t<wait)return;
  const k=clamp((o.t-wait)/CLIMB,0,1),to=landingSpot(s);
  s.pos=add(o.from,mul(sub(to,o.from),k));s.pos[1]=o.from[1]*(1-k)+Math.sin(k*Math.PI)*1.45;
  s.yaw=o.side>0?Math.PI:0;
  if(k>=1){s.pos=to;s.outside=null;s.stun=.25;s.recovery=1;if(s.id==='you')sim.emit('Back on the ice')}
}
export function clearHitState(s){
  s.outside=null;s.helmetOff=false;s.stickBroken=false;if(s.pos)s.pos[1]=0;
}
export function repairArena(sim){
  const c=chaos(sim);c.glass.length=0;
  for(const n of c.nets)Object.assign(n,netState(n.dir));
}
// Goalie crashes: a fast skater, or a sliding body, through the crease.
function crashGoalie(sim,g,s,closing,n){
  const c=chaos(sim),net=c.nets.find(q=>q.dir===g.goalDir);
  g.ragdoll=createRagdoll(g,add(mul(n,Math.min(5.5,closing*.55)),[0,1.8,0]),g.goalDir);
  g.ragdoll.maxAge=2.6;g.downTimer=4;
  for(const [kind,up] of [['glove',3.6],['blocker',3.1],['gstick',2.6],['mask',4.2]]){
    const a=sim.random()*6.28;
    spawnProp(sim,kind,add(g.pos,[0,1.1,0]),[Math.cos(a)*3+n[0]*2,up,Math.sin(a)*3+n[2]*2],g.team);
  }
  if(net&&!net.off){
    net.off=true;net.timer=4;
    net.vel=[g.goalDir*clamp(closing*.32,1.4,3.6),0,n[2]*closing*.18+(sim.random()-.5)];
    net.spin=(sim.random()<.5?-1:1)*(.6+sim.random()*.6);
  }
  c.hype=Math.max(c.hype,3);
  const attacker=s.team!==g.team;
  const penalty=attacker&&!s.ragdoll&&(s.check>0||closing>8.4);
  feed(sim,'goalie',{who:s.id,goalie:g.id,penalty});
  sim.emit(penalty?'Goaltender interference':'Goalie down!');
  if(sim.mode==='match'&&sim.match?.phase==='play'){
    // One whistle covers everything before it, but every call still goes on the sheet.
    const m=sim.match,call=penalty?{team:s.team,player:s.id,call:'Goaltender interference'}:null;
    if(!m.stop)m.stop={reason:'net',delay:.9,penalty:call};
    else if(call&&!m.stop.penalty)m.stop.penalty=call;
    if(call)(m.stop.penalties||(m.stop.penalties=[])).push(call);
  }
}
function checkGoalies(sim){
  for(const g of sim.goalies){
    if(g.ragdoll||netOff(sim,g.goalDir)&&g.downTimer>0)continue;
    for(const s of sim.skaters){
      if(s.outside||s.fight||s.boxed)continue;
      const at=s.ragdoll?s.ragdoll.points[0]:s.pos;
      const d=[g.pos[0]-at[0],0,g.pos[2]-at[2]],dist=Math.hypot(d[0],d[2]);
      if(dist>(s.ragdoll?.85:.98)||dist<1e-4)continue;
      const n=mul(d,1/dist),closing=dot(sub(s.vel,g.vel||[0,0,0]),n);
      if(closing<(s.ragdoll?3.6:HIT.goalieCrash))continue;
      crashGoalie(sim,g,s,closing,n);
      if(!s.ragdoll)s.vel=mul(s.vel,.35);
      break;
    }
  }
}
export function updateNets(sim,dt){
  for(const n of chaos(sim).nets){
    if(!n.off)continue;
    n.offset=add(n.offset,mul(n.vel,dt));n.vel=mul(n.vel,Math.exp(-2.6*dt));
    n.tilt+=((n.spin||0)*.45-n.tilt)*(1-Math.exp(-dt*5));
    // Keep the net frame between the goal line and the end boards.
    n.offset[0]=clamp(n.offset[0]*n.dir,-.6,2.1)*n.dir;n.offset[2]=clamp(n.offset[2],-3,3);
  }
}
export function updateProps(sim,dt){
  const c=chaos(sim);
  for(const q of c.props){
    q.life+=dt;q.vel[1]-=9.8*dt;q.pos=add(q.pos,mul(q.vel,dt));q.yaw+=q.spin*dt;q.roll+=q.rollSpin*dt;
    if(q.pos[1]<.06){
      q.pos[1]=.06;q.vel[1]=Math.abs(q.vel[1])>1.2?-q.vel[1]*.3:0;
      q.vel[0]*=Math.exp(-1.6*dt);q.vel[2]*=Math.exp(-1.6*dt);q.spin*=Math.exp(-3*dt);q.rollSpin*=Math.exp(-6*dt);
      q.roll+=(Math.round(q.roll/Math.PI)*Math.PI-q.roll)*(1-Math.exp(-dt*8));
    }
    const v=[...q.vel];constrainPoint(q.pos,v,.08,.3);q.vel=v;
  }
  c.props=c.props.filter(q=>q.life<14);
}
// One step after contacts: daze, outside climbs, goalie crashes, benches and repairs.
export function updateHits(sim,dt){
  const c=chaos(sim);
  c.hype=Math.max(0,c.hype-dt);
  for(const s of sim.skaters){
    if(s.outside){updateOutside(sim,s,dt);continue}
    const j=s.injury;
    if(j&&j.time>0&&!s.ragdoll){
      j.time=Math.max(0,j.time-dt);
      if(dazed(s)&&!(s.stun>0)){
        // Dazed skaters drift off their line a little.
        const w=Math.sin(sim.time*6.3+j.seed)*injuryLoad(s)*2.2;
        s.vel=add(s.vel,mul([Math.cos(s.yaw),0,-Math.sin(s.yaw)],w*dt));
      }
      if(j.time<=0)s.injury=null;
    }
    if(s.stickBroken&&!s.ragdoll){
      const b=benchFor(s.team);
      if(Math.sign(s.pos[2])===BENCH_SIDE&&Math.abs(s.pos[2])>RINK.halfWidth-1.6&&s.pos[0]>b.x0-.6&&s.pos[0]<b.x1+.6){
        s.stickBroken=false;feed(sim,'new-stick',{who:s.id});
        if(s.id==='you')sim.emit('New stick');
      }
    }
  }
  checkGoalies(sim);
  for(const g of sim.goalies){
    if(g.ragdoll){
      const rag=g.ragdoll;
      if(stepRagdoll(g,dt)||!g.ragdoll){g.pos=[g.goalDir*(RINK.goal-.9),0,clamp(g.pos[2],-1,1)];g.vel=[0,0,0];g.saveAge=2}
      else if(rag.age>(rag.maxAge||2.4)){g.ragdoll=null;g.pos=[g.goalDir*(RINK.goal-.9),0,0];g.vel=[0,0,0]}
    }
    g.downTimer=Math.max(0,(g.downTimer||0)-dt);
  }
  updateNets(sim,dt);updateProps(sim,dt);
  if(sim.mode!=='match'){
    for(const g of c.glass)g.timer-=dt;
    if(c.glass.some(g=>g.timer<=0)){c.glass=c.glass.filter(g=>g.timer>0);sim.emit('Glass replaced')}
    for(const n of c.nets)if(n.off&&(n.timer-=dt)<=0)Object.assign(n,netState(n.dir));
  }
}
// Bot steering helper: a skater with a broken stick heads to its bench.
export function benchTarget(s){
  const b=benchFor(s.team);
  return [clamp(s.pos[0],b.x0+.8,b.x1-.8),0,BENCH_SIDE*(RINK.halfWidth-.9)];
}
