import {add,sub,mul,dot,norm,forward,right,clamp,angleDelta} from './geometry.js';
import {RINK,constrainPoint} from './rink.js';
import {goalieSave} from './goalies.js';
import {lengthXZ,limitVector,sweepCapsule,sweepMovingCapsule,movePuckOnRink} from './physics.js';
import {pondPuckDrag,pondBounce} from './pond.js';
import {recordMatchGoal} from './match.js';
import {maybeSnapOnShot,netOff,feed} from './hits.js';
import {trickPuck,shielded} from './tricks.js';
const flat=v=>[v[0],0,v[2]],speed=v=>Math.hypot(v[0],v[2]);
const TARGETS=[[-.83,.43],[-.83,1.23],[.83,.43],[.83,1.23]];
export function shoot(sim,s,p,direction,power,height=0,guided=false){
  if(!p||p.owner!==s.id||s.stickBroken)return false;
  const dir=norm(flat(direction));if(speed(dir)<.5)return false;
  // Phase 4: shots (not passes, which go flat and unguided) from a skater on fire go 12% harder.
  const fire=s.fire>0&&(guided||height>.5),base=power;
  if(fire)power*=1.12;
  p.owner=null;p.lastTouch=s.id;p.lock=.22;p.life=0;p.scored=0;p.passTarget=null;p.trick=null;p.fire=fire;
  if(!guided&&Math.hypot(...sub(p.pos,sim.blade(s)))>1.2)p.pos=sim.blade(s);
  p.pos[1]=.1;p.vel=guided?mul(dir,power+.3*dot(s.vel,dir)):add(mul(dir,power),mul(s.vel,.3));p.vel[1]=height;
  p.spin=clamp((s.stickSide||1)*power*.65,-40,40);p.pitchSpin=height>1?4:0;p.stickSlip=0;
  s.possessCooldown=.24;s.action=.3;
  if(s.id==='you')sim.shots++;
  maybeSnapOnShot(sim,s,p,base);
  return true;
}
// Target the closest eligible teammate in the viewing cone.
export function selectPassTarget(sim,s,viewYaw=s.yaw){
  const f=forward(viewYaw);let best=null,bestScore=Infinity;
  for(const t of sim.skaters){
    if(t===s||t.team!==s.team||t.ragdoll||t.fight||t.boxed)continue;
    const d=flat(sub(t.pos,s.pos)),dist=speed(d),alignment=dot(norm(d),f);
    if(dist<.6||dist>32||alignment<.12)continue;
    const score=dist+(1-alignment)*3;
    if(score<bestScore){best=t;bestScore=score}
  }
  return best;
}
export function shotDirection(sim,side=0,pitch=0){
  const s=sim.player,view=Number.isFinite(sim.viewYaw)?sim.viewYaw:s.yaw;
  const origin=sim.owned(s.id)?.pos||sim.blade(s);
  const attack=s.team===0?1:-1,gx=attack*RINK.goal;
  const input=clamp(side,-1,1),dx=gx-origin[0];
  const error=angleDelta(view,Math.atan2(dx,-origin[2]));
  if(dx*attack>.08&&Math.abs(error)<Math.PI/3){
    // Aim across the goal mouth. Bias an unaimed click toward the far post.
    const neutral=clamp(.79*s.side-s.pos[2]*attack*1.14,-.82,.82);
    const z=(neutral*(1-Math.abs(input))+.92*input)*attack;
    const offset=angleDelta(view,Math.atan2(dx,z-origin[2]));
    if(Math.abs(offset)<=Math.PI/3){
      return {dir:norm([dx,0,z-origin[2]]),target:[gx,shotLevel(pitch),z],height:shotLevel(pitch)};
    }
  }
  return {dir:forward(view-input*Math.PI/3),height:clamp(1.25+pitch*15,-.6,8)};
}
function shotLevel(pitch){return clamp(1.13+pitch*5.6,.2,1.37)}
export function shotHeight(sim,s,dir,pitch,power){
  const origin=sim.owned(s.id)?.pos||sim.blade(s);
  const gx=(s.team===0?1:-1)*RINK.goal,dx=gx-origin[0];
  const dist=dx/(dir[0]||.00001);
  const speed=power+.3*dot(s.vel,dir);
  if(dist>.05&&dist<speed*2&&Math.abs(origin[2]+dir[2]*dist)<3.5){
    // Invert horizontal air drag, then solve the vertical ballistic arc.
    const t=-Math.log1p(-.08*dist/speed)/.08;
    return clamp((shotLevel(pitch)-.1)/t+4.9*(t-1/120),0,15);
  }
  return clamp(1.25+pitch*15,-.6,8);
}
export function passPuck(sim,s,side=0,move=[0,0,0]){
  const p=sim.owned(s.id);if(!p)return false;
  const view=Number.isFinite(sim.viewYaw)?sim.viewYaw:s.yaw;
  const target=selectPassTarget(sim,s,view);
  let dir,power=17;
  if(target){
    const dist=speed(sub(target.pos,s.pos));power=clamp(dist*1.65,11,27);
    const travel=clamp(dist/power,.06,1.3);
    const lead=add(add(target.pos,mul(target.vel,travel*.85)),mul(right(view),clamp(side,-1,1)*2.8));
    dir=norm(flat(sub(lead,s.pos)));
  }else{
    dir=forward(view-clamp(side,-1,1)*Math.PI/3);
    if(speed(move)>.1&&s.id!=='you')dir=norm(flat(move));
  }
  const ok=shoot(sim,s,p,dir,power,0);
  if(ok){p.lock=.055;p.passTarget=target?.id??null}
  if(ok&&s.id==='you')sim.shots=Math.max(0,sim.shots-1);
  return ok;
}
export function tryPoke(sim,s){
  if(s.poke>0||s.ragdoll||s.stickBroken)return false;
  s.poke=.32;
  const blade=sim.blade(s),start=sub(blade,mul(forward(s.yaw),1.1)),p=sim.pucks.find(p=>{
    if(!p.owner||p.owner===s.id)return false;
    const owner=sim.skaters.find(t=>t.id===p.owner);
    return owner&&owner.team!==s.team&&p.pos[1]<.65&&!shielded(owner)&&
      sweepMovingCapsule(start,blade,p.pos,p.pos,p.pos,p.pos,.72)!==null;
  });
  if(!p)return false;
  p.owner=null;p.vel=add(mul(s.vel,.5),mul(forward(s.yaw),3));p.lock=.22;p.spin=12;p.stickSlip=0;
  if(s.id==='you'||p.lastTouch==='you')sim.emit('Poke check');
  return true;
}
export function tryCheck(sim,s,power=1){
  if(s.ragdoll||s.check>0||s.checkCooldown>0||s.stun>0)return false;
  s.check=.35;s.checkPower=clamp(power,.2,1);
  s.checkCooldown=.83;
  if(s===sim.player){
    const burst=1.9+2.5*s.checkPower;
    s.vel=limitVector(add(s.vel,mul(forward(s.yaw),burst)),15);
  }
  return true;
}
function frameCollision(sim,p,prev,dt){
  const lo=Math.min(prev[0],p.pos[0]),hi=Math.max(prev[0],p.pos[0]);
  if(![-RINK.goal,RINK.goal].some(x=>hi>=x-.17&&lo<=x+.17))return false;
  let first=null;
  for(const dir of [-1,1]){
    if(netOff(sim,dir))continue;
    const x=dir*RINK.goal,z=1.22,h=1.62;
    for(const [a,b] of [[[x,0,-z],[x,h,-z]],[[x,0,z],[x,h,z]],[[x,h,-z],[x,h,z]]]){
      const t=sweepCapsule(prev,p.pos,a,b,.17);
      if(t!==null&&(!first||t<first.t))first={t,a,b};
    }
  }
  if(!first)return false;
  const {t,a,b}=first,hit=add(prev,mul(sub(p.pos,prev),t)),ab=sub(b,a);
  const q=add(a,mul(ab,clamp(dot(sub(hit,a),ab)/dot(ab,ab),0,1)));
  const n=norm(sub(hit,q)),vn=dot(p.vel,n);
  if(vn>=0)return false;
  p.pos=add(q,mul(n,.171));p.vel=sub(p.vel,mul(n,1.58*vn));
  p.spin=clamp((p.spin||0)*.7,-40,40);
  p.pos=add(p.pos,mul(p.vel,dt*(1-t)));
  return true;
}
function closest(a,b,p){
  const d=sub(b,a),dd=dot(d,d);
  return add(a,mul(d,dd>1e-10?clamp(dot(sub(p,a),d)/dd,0,1):0));
}
function deflectBlade(p,prev,old,blade,axis,dt){
  const t=sweepMovingCapsule(prev,p.pos,sub(old,axis),add(old,axis),sub(blade,axis),add(blade,axis),.18);
  if(t===null)return false;
  const hit=add(prev,mul(sub(p.pos,prev),t)),center=add(old,mul(sub(blade,old),t));
  const q=closest(sub(center,axis),add(center,axis),hit),n=norm(flat(sub(hit,q)));
  const bv=limitVector(mul(sub(blade,old),1/dt),22),vn=dot(sub(p.vel,bv),n);
  if(vn>=0||lengthXZ(n)<.5)return false;
  p.vel=sub(p.vel,mul(n,1.5*vn));p.spin=clamp((p.spin||0)-vn*2,-40,40);
  p.pos=add(add(q,mul(n,.181)),mul(p.vel,dt*(1-t)));return true;
}
function receive(p,s){
  // The hands absorb most of the incoming velocity on a controlled catch.
  p.owner=s.id;p.lastTouch=s.id;p.passTarget=null;p.scored=0;p.stickSlip=0;p.trick=null;p.fire=false;
  p.vel=add(s.vel,mul(sub(p.vel,s.vel),.22));p.vel[1]=0;
}
function crossing(a,b,x,dir){
  if((a[0]-x)*dir>=0||(b[0]-x)*dir<0)return null;
  return add(a,mul(sub(b,a),(x-a[0])/(b[0]-a[0])));
}
function goalCollision(sim,p,prev){
  for(const dir of [-1,1]){
    if(netOff(sim,dir))continue;
    const gx=dir*RINK.goal,hit=crossing(prev,p.pos,gx,dir);
    if(!hit||Math.abs(hit[2])>1.2||hit[1]>1.62||hit[1]<0||p.scored===dir)continue;
    if(dir===1&&sim.mode==='targets'){
      if(TARGETS.some(([z,y])=>Math.hypot(hit[2]-z,hit[1]-y)<.24)){
        if(p.lastTouch==='you'){sim.targetHits++;sim.targetFlash=.6;sim.emit('Target hit!')}
        p.pos=[gx-dir*.08,hit[1],hit[2]];p.vel=[-p.vel[0]*.25,p.vel[1]*.15,p.vel[2]*.15];p.lock=.3;
        return true;
      }
    }
    // Phase 4 chaos overtime: once one puck has scored, a second one crossing before the
    // whistle counts for nothing (it just drops in the net).
    if(sim.mode==='match'&&!['play','attempt'].includes(sim.match?.phase)){
      p.scored=dir;p.pos=[gx+dir*.16,hit[1],hit[2]];p.vel=[p.vel[0]*.14,p.vel[1]*.15,p.vel[2]*.15];p.lock=.45;
      return true;
    }
    p.scored=dir;
    const goalSpeed=Math.round(Math.hypot(...p.vel)*2.23693629);
    feed(sim,'goal',{who:p.lastTouch,dir,trick:p.trick||null,speed:goalSpeed});
    if(sim.mode==='match'){
      sim.match.goalSpeed=goalSpeed;sim.match.trick=p.trick||null;
      recordMatchGoal(sim,dir,p.lastTouch);
    }
    else if(p.lastTouch==='you'&&dir===1){sim.score++;sim.emit('Goal!')}
    // The net absorbs a shot and leaves the puck behind the goal line.
    p.pos=[gx+dir*.16,hit[1],hit[2]];p.vel=[p.vel[0]*.14,p.vel[1]*.15,p.vel[2]*.15];p.lock=.45;
    return true;
  }
  return false;
}
// Signed distances to the tapered side, roof and back planes of each net.
// Keep outside shots outside and already-scored pucks inside the mesh.
function netCollision(sim,p,prev){
  const dir=Math.sign(p.pos[0]),x=dir*p.pos[0]-RINK.goal;
  if(netOff(sim,dir))return false;
  if(x<0||x>1.6||Math.abs(p.pos[2])>1.8||p.pos[1]>2.1)return false;
  const planes=[[[dir,0,0],1.05],[[.21*dir,0,1],1.22],[[.21*dir,0,-1],1.22],[[.27*dir,1,0],1.62]];
  const inside=p.scored===dir;
  let time=inside?1:0,end=1,normal=null;
  for(const [n,limit] of planes){
    const d=pt=>dot(n,pt)-n[0]*dir*RINK.goal-limit;
    const a=d(prev),b=d(p.pos);
    if(a>0&&b>0)return false;
    if(a<=0&&b<=0)continue;
    const t=a/(a-b);
    if(inside&&b>0&&t<=time){time=t;normal=norm(n)}
    if(!inside&&a>0&&t>=time){time=t;normal=norm(n)}
    if(!inside&&b>0)end=Math.min(end,t);
  }
  if(!normal||time>end)return false;
  const hit=add(prev,mul(sub(p.pos,prev),time));
  if(dir*hit[0]<RINK.goal)return false;
  p.pos=add(hit,mul(normal,inside?-.008:.008));
  p.vel=sub(p.vel,mul(normal,1.24*dot(p.vel,normal)));
  p.lock=.16;return true;
}
function goalArea(sim,p,prev,dt){
  if(Math.max(Math.abs(prev[0]),Math.abs(p.pos[0]))<RINK.goal-1.25)return false;
  const frame=frameCollision(sim,p,prev,dt);
  if(goalieSave(sim,p,prev)||goalCollision(sim,p,prev)||netCollision(sim,p,prev)||frame){
    p.owner=null;p.passTarget=null;
    if(frame)p.lock=Math.max(.12,p.lock);
    return true;
  }
  return false;
}
export function updatePucks(sim,dt){
  for(const p of sim.pucks){
    p.lock=Math.max(0,p.lock-dt);p.life+=dt;
    p.angle=((p.angle||0)+(p.spin||0)*dt)%(Math.PI*2);
    if(p.pos[1]>.15){
      p.tilt=(p.tilt||0)+(p.pitchSpin||0)*dt;
    }else{
      p.tilt=(p.tilt||0)*Math.exp(-dt*18);p.pitchSpin=(p.pitchSpin||0)*Math.exp(-dt*8);
    }
    if(p.owner){
      const s=sim.skaters.find(t=>t.id===p.owner);
      if(!s||s.ragdoll){p.owner=null;continue}
      const held=trickPuck(sim,s);
      if(held){
        // A trick holds the puck in a set spot: spinning, between the skates, lifted or juggled.
        const prev=[...p.pos];p.pos=held;p.vel=[...s.vel];p.stickSlip=0;
        goalArea(sim,p,prev,dt);continue;
      }
      const prev=[...p.pos],blade=sim.blade(s),d=flat(sub(blade,p.pos));
      const bv=s.bladePrev?limitVector(mul(sub(blade,s.bladePrev),1/dt),22):s.vel;
      // A bounded damped spring gives the blade assistance while allowing slip.
      const accel=limitVector(add(mul(d,105),mul(flat(sub(bv,p.vel)),19)),105);
      p.vel=add(p.vel,mul(accel,dt));p.vel[1]=0;
      p.pos=add(p.pos,mul(p.vel,dt));p.pos[1]=.1;
      if(goalArea(sim,p,prev,dt))continue;
      p.stickSlip=lengthXZ(d)>1.25?(p.stickSlip||0)+dt:Math.max(0,(p.stickSlip||0)-dt*2);
      if(p.stickSlip>.12||lengthXZ(d)>2.1){
        p.owner=null;p.lock=.3;p.stickSlip=0;
        if(s.id==='you')sim.emit('Puck slipped off the blade');
      }
      continue;
    }
    const prev=[...p.pos];p.pos=add(p.pos,mul(p.vel,dt));
    if(p.pos[1]>.1||p.vel[1]>.1)p.vel[1]-=9.8*dt;
    if(p.pos[1]<=.1){p.pos[1]=.1;p.vel[1]=Math.abs(p.vel[1])>1.1?Math.abs(p.vel[1])*.32:0}
    const friction=Math.exp(-(p.pos[1]>.15?.08:.30)*dt);p.vel[0]*=friction;p.vel[2]*=friction;
    p.spin=(p.spin||0)*Math.exp(-dt*.45);
    // Resolve the first board impact along the path, including its remaining time.
    const nextY=p.pos[1],nextVy=p.vel[1];p.pos=[...prev];p.pos[1]=nextY;
    // At the frozen pond the edge is a snowbank: it slows the puck and barely sends it back (pond.js).
    // A puck sliding through the snow doesn't hop either.
    const pond=sim.arena?.edge==='snow',inSnow=pond&&pondPuckDrag(p,dt)>0;
    movePuckOnRink(p,dt,pond?pondBounce:1.78);p.pos[1]=nextY;p.vel[1]=inSnow?Math.min(0,nextVy):nextVy;
    if(goalArea(sim,p,prev,dt))continue;
    if(p.scored&&Math.abs(p.pos[0])<RINK.goal-1.5)p.scored=0;
    if(p.lock>0||p.pos[1]>.65&&prev[1]>.65)continue;
    for(const s of sim.skaters){
      if(s.ragdoll||s.stun>0||s.possessCooldown>0||s.stickBroken||s.fight||s.boxed||sim.owned(s.id))continue;
      const blade=sim.blade(s),near=closest(prev,p.pos,blade);
      const old=s.bladePrev||blade,axis=mul(right(s.yaw),.17);
      const touch=sweepMovingCapsule(prev,p.pos,sub(old,axis),add(old,axis),sub(blade,axis),add(blade,axis),.62);
      if(p.passTarget===s.id){
        const body=closest(prev,p.pos,s.pos),from=flat(sub(body,s.pos));
        if(body[1]<.65&&speed(from)<1.25&&dot(norm(from),forward(s.yaw))>-.15){
          receive(p,s);break;
        }
      }
      if(touch===null||near[1]>.75)continue;
      const from=flat(sub(near,s.pos));
      if(speed(from)>1.65||dot(norm(from),forward(s.yaw))<.05||speed(p.vel)>27){
        if(deflectBlade(p,prev,old,blade,axis,dt))break;
        continue;
      }
      receive(p,s);break;
    }
  }
}

