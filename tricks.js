import {add,sub,mul,dot,norm,forward,right,clamp} from './geometry.js';
import {RINK} from './rink.js';
import {feed} from './hits.js';

// Phase 2: trick shots. Every trick starts from the deke key while you carry
// the puck; the direction you hold picks which one.
//   Deke + left or right, while skating: spin-o-rama. Shoot during the spin for a spinning backhand.
//   Deke + forward, while skating: pull the puck between your skates. Shoot quickly for a between-the-legs shot.
//   Deke + back (or deke in backward stance): lacrosse lift onto the blade. Shoot beside the net for a Michigan.
//   Deke with no direction, gliding slowly, and keep holding it: juggle the puck. Shoot while it's up to bat it.
// Trick state is plain data on the skater (s.trick) and the shot puck (p.trick), so
// snapshots, prediction and replays carry it.
export const TRICK_SHOTS={
  'Spinning backhand':{read:.03},
  'Between the legs':{read:.07},
  'Michigan':{read:.06},
  'Lacrosse shot':{read:.025},
  'Batted puck':{read:.03}
};
export const SPIN_TIME=.62,TWEEN_WINDOW=.42,CRADLE_TIME=4,JUGGLE_TIME=6,JUGGLE_PERIOD=.52;
const CRADLE_LIFT=.55,SPIN_RELEASE=.84;
const smooth=t=>t*t*(3-2*t);
const flatSpeed=v=>Math.hypot(v[0],v[2]);

// Extra delay before a goalie reacts to a trick shot. Deception is the point of a trick.
export function trickRead(p){return TRICK_SHOTS[p?.trick]?.read||0}
// A spinning carrier turns the puck away from poke checks.
export const shielded=s=>s?.trick?.kind==='spin';
function endTrick(s){s.trick=null;s.spinYaw=0;s.trickLift=0;s.trickTween=0}
export function clearTrick(s){endTrick(s)}

// Called on a deke press while carrying the puck. Returns true when a trick takes the press.
export function startTrick(sim,s,input={}){
  const p=sim.owned(s.id);
  if(!p||s.ragdoll||s.stickBroken||s.outside)return false;
  if(s.trick){
    // A second press sets a lifted or juggled puck back down.
    if(s.trick.kind==='cradle'||s.trick.kind==='juggle'){endTrick(s);p.pos[1]=.1;return true}
    return s.trick.kind==='spin';
  }
  const f=forward(s.yaw),r=right(s.yaw),move=input.move||[0,0,0];
  const ahead=dot(move,f),side=dot(move,r),speed=flatSpeed(s.vel),still=Math.hypot(move[0],move[2])<.2;
  let trick=null;
  if(input.back||ahead<-.5)trick={kind:'cradle'};
  else if(Math.abs(side)>.55&&speed>2.5)trick={kind:'spin',dir:Math.sign(side)};
  else if(ahead>.5&&speed>2)trick={kind:'tween'};
  else if(still&&speed<4.5)trick={kind:'juggle',bounces:0,phase:0};
  if(!trick)return false;
  s.trick={...trick,t:0};
  // Lifting with S shouldn't carry you backward out of Michigan range: drop the backward glide.
  if(trick.kind==='cradle'&&!input.back){const a=dot(s.vel,f);if(a<0)s.vel=sub(s.vel,mul(f,a))}
  if(trick.kind==='cradle')sim.emit('Lacrosse lift');
  else if(trick.kind==='spin')sim.emit('Spin-o-rama!');
  else if(trick.kind==='juggle')sim.emit('Juggling');
  return true;
}
// While the puck is up on the blade, the S that started the lift doesn't skate you backward.
// Backward stance (Shift) still skates backward as usual.
export function trickMove(s,input={}){
  if(s?.trick?.kind!=='cradle'||input.back||!input.move)return input;
  const f=forward(s.yaw),a=dot(input.move,f);
  return a<0?{...input,move:sub(input.move,mul(f,a))}:input;
}
// Where the stick holds the puck during a trick, or null for normal stickhandling.
export function trickPuck(sim,s){
  const t=s.trick;if(!t)return null;
  const yaw=s.yaw+(s.spinYaw||0),f=forward(yaw),r=right(yaw),side=s.stickSide??s.side??1;
  const at=(x,y,z)=>add(s.pos,add(mul(r,x),add([0,y,0],mul(f,z))));
  if(t.kind==='spin')return at(side*.48,.1,.9);
  if(t.kind==='tween')return at(0,.1,.04);
  if(t.kind==='cradle'){
    // Matches the raised blade drawn with a stick lift of trickLift.
    const L=s.trickLift||0;
    return at(side*(.48+L*.29),.1+L*1.67,.9-L*1.15);
  }
  if(t.kind==='juggle'){
    const q=t.phase/JUGGLE_PERIOD;
    return at(side*.48,.1+.85*4*q*(1-q),.88);
  }
  return null;
}
// One step of the active trick, after skating and before the pucks move.
export function updateTrick(sim,s,dt,input={}){
  const t=s.trick;if(!t)return;
  const p=sim.owned(s.id);
  if(!p||s.ragdoll||s.stun>0||s.stickBroken||s.outside){
    // Lose the puck mid-trick and it falls from wherever the stick had it.
    endTrick(s);return;
  }
  t.t+=dt;
  if(t.kind==='spin'){
    const k=clamp(t.t/SPIN_TIME,0,1);
    s.spinYaw=t.dir*Math.PI*2*smooth(k);
    if(t.queued&&k>=SPIN_RELEASE){const q=t.queued;t.queued=null;fireSpin(sim,s,p,q);return}
    if(k>=1)endTrick(s);
  }else if(t.kind==='tween'){
    s.trickTween=clamp(t.t/.12,0,1);
    if(t.t>TWEEN_WINDOW)endTrick(s);
  }else if(t.kind==='cradle'){
    s.trickLift=CRADLE_LIFT*smooth(clamp(t.t/.3,0,1));
    if(t.t>CRADLE_TIME){endTrick(s);p.pos[1]=.1}
  }else if(t.kind==='juggle'){
    const before=t.phase;t.phase=(t.phase+dt)%JUGGLE_PERIOD;
    if(t.phase<before){
      t.bounces++;
      if(t.bounces>=3&&t.bounces%3===0&&s.id==='you')sim.emit('Juggling  x'+t.bounces);
      // Let go of the deke key and the puck settles back on the blade at the next touch.
      if(!input.dekeHeld||t.t>JUGGLE_TIME){endTrick(s);return}
    }
    const q=t.phase/JUGGLE_PERIOD;s.trickLift=.06*(1-Math.min(1,q*6));
  }
}
function aimAt(sim,s,release){
  const a=sim.shotDirection(release.side||0,release.pitch||0);
  return {dir:a.dir,target:a.target||null};
}
// Vertical speed that carries the puck from its height to the target height.
function loft(from,target,speed){
  const d=Math.hypot(target[0]-from[0],target[2]-from[2]),time=clamp(d/speed,.05,1.6);
  return clamp((target[1]-from[1])/time+4.9*time,-2,14);
}
function launch(sim,s,p,dir,power,height,name){
  const from=[...p.pos];
  if(!sim.shoot(s,p,dir,power,height,true))return false;
  p.pos=from;p.trick=name;
  endTrick(s);
  feed(sim,'trick',{who:s.id,kind:name});
  sim.emit(name+'!');
  return true;
}
function fireSpin(sim,s,p,release){
  const aim=aimAt(sim,s,release),power=Math.min(release.power,34)*.94;
  // Coming out of a full turn the aim is rougher.
  const wobble=(sim.random()-.5)*.5,target=aim.target&&[aim.target[0],aim.target[1],aim.target[2]+wobble];
  const dir=target?norm([target[0]-p.pos[0],0,target[2]-p.pos[2]]):aim.dir;
  const height=target?loft(p.pos,target,power):clamp(1.25+(release.pitch||0)*15,-.6,8);
  // The backhand comes off the other side of the blade.
  s.side=-(s.side||1);s.stickSide=s.side;
  return launch(sim,s,p,dir,power,height,'Spinning backhand');
}
// The defending goalie: the one guarding the net this skater attacks.
const keeperFor=(sim,s)=>sim.goalies.find(g=>g.goalDir===(s.team===0?1:-1));
export function michiganZone(s,pos){
  const attack=s.team===0?1:-1,depth=(RINK.goal-pos[0]*attack);
  return depth>.7&&depth<3.2&&Math.abs(pos[2])>.85&&Math.abs(pos[2])<3.4;
}
// A goalie already hugging the near post can still smother a Michigan.
function postSave(sim,g,p,side){
  if(!g||g.ragdoll||g.pos[2]*side<.72)return false;
  if(sim.random()>=.42+.1*((g.level||1)-1))return false;
  g.stops=(g.stops||0)+1;g.level=Math.min(3,1+Math.floor(g.stops/3));
  g.saveKind='Post hug';g.saveAge=0;g.saveSide=side;g.saveHeight=p.pos[1];g.saveFlash=.85;
  p.vel=[-g.goalDir*3,1.2,side*4];p.lock=.3;
  feed(sim,'save',{goalie:g.id,kind:'Post hug',shooter:p.lastTouch,trick:'Michigan'});
  if(p.lastTouch==='you')sim.savesFaced=(sim.savesFaced||0)+1;
  sim.emit('Goalie save');
  p.trick=null;
  return true;
}
// A shot released during a trick. Returns true if the trick handled it.
export function trickShot(sim,s,release){
  const t=s.trick,p=sim.owned(s.id);if(!t||!p)return false;
  if(t.kind==='spin'){
    if(clamp(t.t/SPIN_TIME,0,1)<SPIN_RELEASE){t.queued={...release};return true}
    return fireSpin(sim,s,p,release);
  }
  if(t.kind==='tween'){
    const {dir,target}=aimAt(sim,s,release),power=Math.min(release.power,33)*.86;
    const height=target?loft(p.pos,target,power):clamp(.9+(release.pitch||0)*12,-.6,6);
    return launch(sim,s,p,dir,power,height,'Between the legs');
  }
  if(t.kind==='cradle'){
    if(michiganZone(s,p.pos)){
      const attack=s.team===0?1:-1,side=Math.sign(p.pos[2])||1;
      // Tuck it under the bar on the near side: cross the goal line just inside the post.
      const target=[attack*RINK.goal,1.25,side*.35],from=[...p.pos],power=19;
      const dir=norm([target[0]-from[0],0,target[2]-from[2]]);
      const ok=launch(sim,s,p,dir,power,loft(from,target,power),'Michigan');
      // The tuck comes in around the post, so only a goalie already hugging that post can
      // stop it, from either side of the net. goalieSave lets a Michigan through: its usual
      // save plane read the near-side tuck as a shot into the glove, and that side never scored.
      if(ok)postSave(sim,keeperFor(sim,s),p,side);
      return ok;
    }
    const {dir,target}=aimAt(sim,s,release),power=Math.min(release.power,32);
    const height=target?loft(p.pos,target,power):clamp(.6+(release.pitch||0)*12,-.6,6);
    return launch(sim,s,p,dir,power,height,'Lacrosse shot');
  }
  if(t.kind==='juggle'){
    if(p.pos[1]<.38)return false;
    const {dir,target}=aimAt(sim,s,release),power=Math.min(44,release.power+6);
    const height=target?loft(p.pos,target,power):clamp(.8+(release.pitch||0)*12,-.6,7);
    return launch(sim,s,p,dir,power,height,'Batted puck');
  }
  return false;
}
