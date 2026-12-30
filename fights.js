import {add,sub,mul,clamp,angleDelta} from './geometry.js';
import {RINK} from './rink.js';
import {knockDown} from './ragdoll.js';
import {feed,loseHelmet,spawnProp,chaos} from './hits.js';
import {callPenalty,PENALTY} from './penalties.js';

// Phase 3: hockey fights. After a big hit either skater can drop the gloves. Saying no
// costs a 10-second minor. Once the fight starts the only way out is a knockdown: the
// winner goes straight back to play and the loser sits 30 seconds. Play goes on around
// the fight. A dodge slows the fight down for both fighters; the rest of the rink keeps
// normal speed. Everything is plain data on sim.fights and on each fighter's s.fight.
export const FIGHT={bigHit:8,grudge:7,reach:11,answer:3.2,gap:1.24,cap:24,regen:.24,slowRate:.35,slowTime:.9,fireGrace:3};
export const MOVES={
  jab:{impact:.16,dur:.34,dmg:.075,extra:0,cost:.05},
  haymaker:{impact:.42,dur:.72,dmg:.13,extra:.17,cost:.12}
};
export const DODGE={dur:.42,window:.32,cd:.75,cost:.08};
export const GRAB={dur:1.3,cd:2.6,cost:.1,bonus:1.35};

export function initFights(sim){return sim.fights={grudges:[],challenge:null,bouts:[]}}
export function fights(sim){return sim.fights||initFights(sim)}
const byId=(sim,id)=>sim.skaters.find(s=>s.id===id);
const dist=(a,b)=>Math.hypot(a.pos[0]-b.pos[0],a.pos[2]-b.pos[2]);
const live=sim=>sim.mode!=='match'||sim.match?.phase==='play';
export const human=(sim,s)=>s===sim.player&&!sim.spectating;
// A skater who just caught fire (heat.js sets s.litAt) gets a few seconds before a computer
// skater may challenge them, so a rival can't put the fire out the moment it starts.
export const fireGrace=(sim,s)=>!!s&&s.fire>0&&s.litAt!=null&&sim.time-s.litAt<FIGHT.fireGrace;
export function canFight(s){
  return !!s&&s.kind!=='goalie'&&!s.ragdoll&&!s.boxed&&!s.fight&&!s.outside;
}
// A big hit between opponents starts a grudge: for a few seconds either one can challenge.
export function noteBigHit(sim,victim,hitter,power){
  if(!(power>=FIGHT.bigHit)||!victim||!hitter||victim.team===hitter.team)return null;
  if(victim.kind==='goalie'||hitter.kind==='goalie')return null;
  const f=fights(sim);
  f.grudges=f.grudges.filter(g=>!pair(g,victim.id,hitter.id));
  const g={hitter:hitter.id,victim:victim.id,until:sim.time+FIGHT.grudge,wait:.5+sim.random()*.7,rolled:false};
  f.grudges.push(g);
  return g;
}
// How much a holds against b (rivalries.js writes sim.rivals; read here without an import).
export const grudge=(sim,a,b)=>sim.rivals?.[a.id]?.[b.id]||0;
const pair=(g,a,b)=>g.hitter===a&&g.victim===b||g.hitter===b&&g.victim===a;
const other=(g,id)=>g.hitter===id?g.victim:g.hitter;
// The skater s could challenge right now, if anyone.
export function rival(sim,s){
  if(!canFight(s)||!live(sim))return null;
  for(const g of fights(sim).grudges){
    if(g.hitter!==s.id&&g.victim!==s.id)continue;
    const o=byId(sim,other(g,s.id));
    if(canFight(o)&&dist(s,o)<FIGHT.reach)return o;
  }
  return null;
}
export function challenge(sim,from,to){
  const f=fights(sim);
  if(f.challenge||!canFight(from)||!canFight(to)||!live(sim))return false;
  if(!human(sim,from)&&fireGrace(sim,to))return false;
  f.grudges=f.grudges.filter(g=>!pair(g,from.id,to.id));
  f.challenge={from:from.id,to:to.id,timer:FIGHT.answer,decide:FIGHT.answer-(.7+sim.random()*.6)};
  from.challenging=to.challenging=true;
  feed(sim,'challenge',{who:from.id,to:to.id});
  sim.emit(from.id==='you'?'Gloves off?  Waiting on '+to.id:to.id==='you'?from.id+' wants to fight!':from.id+' challenges '+to.id);
  return true;
}
function endChallenge(sim){
  const f=fights(sim),c=f.challenge;f.challenge=null;
  if(c)for(const id of [c.from,c.to]){const s=byId(sim,id);if(s)s.challenging=false}
  return c;
}
function squareUp(s,o,dt){
  const d=[o.pos[0]-s.pos[0],0,o.pos[2]-s.pos[2]],len=Math.hypot(d[0],d[2])||1;
  const want=mul(d,Math.max(0,len-1.6)*2/len);
  s.vel=add(s.vel,mul(sub(want,s.vel),Math.min(1,8*dt)));
  s.pos=add(s.pos,mul(s.vel,dt));s.pos[1]=0;
  s.yaw+=angleDelta(s.yaw,Math.atan2(d[0],d[2]))*(1-Math.exp(-dt*8));
}
export function answer(sim,accept){
  const c=endChallenge(sim);if(!c)return false;
  const from=byId(sim,c.from),to=byId(sim,c.to);
  if(accept)return startFight(sim,from,to);
  feed(sim,'decline',{who:c.to,to:c.from});
  callPenalty(sim,to,'Declined a fight',PENALTY.minor);
  return false;
}
function fighter(side){
  return {side,balance:1,wind:1,move:null,dodge:0,dodgeCd:0,grab:0,grabCd:0,grabbedBy:null,
    flinch:0,think:.4,dodgeAt:null,circle:0,shootHeld:false};
}
export function startFight(sim,a,b){
  if(!canFight(a)||!canFight(b))return false;
  const f=fights(sim);
  const lim=[RINK.goal-3,RINK.halfWidth-2.2];
  const center=[clamp((a.pos[0]+b.pos[0])/2,-lim[0],lim[0]),0,clamp((a.pos[2]+b.pos[2])/2,-lim[1],lim[1])];
  const angle=Math.atan2(b.pos[2]-a.pos[2],b.pos[0]-a.pos[0]);
  f.bouts.push({a:a.id,b:b.id,center,angle,t:0,slow:0,seed:sim.random()*6.28});
  for(const [s,side] of [[a,-1],[b,1]]){
    const p=sim.owned(s.id);if(p){p.owner=null;p.lock=.35}
    s.fight=fighter(side);s.fight.with=side<0?b.id:a.id;
    s.sprint=false;s.check=s.poke=s.deke=s.action=0;s.quickRelease=null;s.stun=0;s.dekeReturn=0;
    // Drop the gloves.
    for(const k of [-1,1])spawnProp(sim,'mitt',add(s.pos,[k*.3,1.1,0]),[k*1.4+(sim.random()-.5),1.6,(sim.random()-.5)*1.4],s.team);
  }
  f.grudges=f.grudges.filter(g=>!pair(g,a.id,b.id));
  chaos(sim).hype=Math.max(chaos(sim).hype,2.5);
  feed(sim,'fight',{who:a.id,with:b.id});
  sim.emit('Gloves off!  '+(a.id==='you'?'#9':a.id)+' vs '+(b.id==='you'?'#9':b.id));
  return true;
}
export function boutFor(sim,s){return fights(sim).bouts.find(b=>b.a===s.id||b.b===s.id)||null}
function endBout(sim,bout){
  const f=fights(sim);f.bouts=f.bouts.filter(b=>b!==bout);
  for(const id of [bout.a,bout.b]){const s=byId(sim,id);if(s)s.fight=null}
}
// Clear everything, for a new match or drill.
export function clearFights(sim){
  for(const s of sim.skaters){s.fight=null;s.challenging=false}
  initFights(sim);
}
// The fight is over only when someone goes down.
export function knockout(sim,bout,loser,winner,dir=[1,0,0],power=1){
  endBout(sim,bout);
  const f=fights(sim);f.grudges=f.grudges.filter(g=>!pair(g,loser.id,winner.id));
  loser.stun=0;loser.recovery=0;
  knockDown(sim,loser,add(mul(dir,3+power*1.6),[0,1.7,0]),sim.random()<.5?1:-1);
  if(loser.ragdoll)loser.ragdoll.maxAge=2.6;
  loser.injury={severity:.7,time:4.5,dur:4.5,limp:false,seed:sim.random()*6.28};
  if(sim.random()<.55)loseHelmet(sim,loser,dir);
  winner.vel=[0,0,0];winner.recovery=Math.max(winner.recovery||0,.6);winner.possessCooldown=.3;
  chaos(sim).hype=Math.max(chaos(sim).hype,4);
  feed(sim,'knockout',{who:loser.id,by:winner.id,power:Math.round(power*100)/100,secs:Math.round(bout.t*10)/10});
  callPenalty(sim,loser,'Fighting',PENALTY.fightLoser);
  sim.emit('KNOCKOUT!  '+(winner.id==='you'?'#9 YOU':winner.id)+' wins the fight');
  return true;
}
// Start a move if the fighter is free and has the wind for it.
export function act(sim,s,kind,power=1){
  const f=s.fight;if(!f)return false;
  const o=byId(sim,f.with),of=o?.fight;if(!of)return false;
  if(kind==='grab'){
    if(f.grabbedBy){
      // Break free: both let go.
      f.grabbedBy=null;of.grab=0;of.grabCd=GRAB.cd;f.grabCd=Math.max(f.grabCd,.6);
      feed(sim,'break-free',{who:s.id});return true;
    }
    if(f.grab>0||f.grabCd>0||f.wind<GRAB.cost||f.flinch>0)return false;
    f.grab=GRAB.dur;f.grabCd=GRAB.cd+GRAB.dur;f.wind-=GRAB.cost;of.grabbedBy=s.id;of.dodge=0;
    return true;
  }
  if(kind==='dodge'){
    if(f.dodgeCd>0||f.grabbedBy||f.wind<DODGE.cost||f.move&&f.move.t<MOVES[f.move.kind].impact)return false;
    f.dodge=DODGE.dur;f.dodgeCd=DODGE.cd;f.wind-=DODGE.cost;f.dodgeDir=(f.dodgeDir||1)*-1;
    return true;
  }
  const m=MOVES[kind];if(!m)return false;
  power=clamp(power,.42,1);
  const cost=m.cost+(kind==='haymaker'?.08*power:0);
  if(f.move||f.flinch>0||f.dodge>0||f.wind<Math.min(cost,.03+(kind==='jab'?0:cost)))return false;
  f.wind=Math.max(0,f.wind-cost);
  // A winded fighter throws slower.
  const slow=1+(1-f.wind)*.35;
  f.move={kind,t:0,impact:m.impact*slow,dur:m.dur*slow,power,done:false,read:false};
  return true;
}
const dodging=f=>f.dodge>DODGE.dur-DODGE.window&&!f.grabbedBy;
function land(sim,bout,att,def){
  const f=att.fight,move=f.move,m=MOVES[move.kind],df=def.fight;
  move.done=true;
  const dir=[def.pos[0]-att.pos[0],0,def.pos[2]-att.pos[2]],len=Math.hypot(dir[0],dir[2])||1;
  const n=[dir[0]/len,0,dir[2]/len];
  if(dodging(df)){
    // A whiff leaves the puncher open a little longer, and both fighters see it slowed down.
    move.dur+=.2;bout.slow=FIGHT.slowTime;
    feed(sim,'dodge',{who:def.id,by:att.id,kind:move.kind});
    if(def.id==='you')sim.emit('Dodged!');else if(att.id==='you')sim.emit('Whiffed!');
    return;
  }
  const grabbed=df.grabbedBy===att.id?GRAB.bonus:1;
  const mass=clamp((att.mass||85)/(def.mass||85),.93,1.07);
  const dmg=(m.dmg+m.extra*move.power)*grabbed*mass*(.8+.2*Math.min(1,f.wind*2));
  df.balance=Math.max(0,df.balance-dmg);
  df.flinch=.14+(move.kind==='haymaker'?.1:0);
  // A clean hit stops a haymaker that hasn't landed yet.
  if(df.move&&!df.move.done&&df.move.t<df.move.impact)df.move=null;
  df.dodge=0;
  const power=move.kind==='haymaker'?6+move.power*5:3.6;
  sim.impacts?.push({pos:[...def.pos],dir:n,power,hitter:att.id,victim:def.id,fight:true});
  if(move.kind==='haymaker')feed(sim,'punch',{who:att.id,to:def.id,kind:move.kind,dmg:Math.round(dmg*100)/100});
  if(df.balance<=0)knockout(sim,bout,def,att,n,move.kind==='haymaker'?move.power:.5);
}
// Computer fighters: read the opponent's wind-up, dodge some haymakers, mix jabs,
// haymakers and grabs, and try to break a grab. Against you they go a little easier
// (fewer haymakers, fewer dodges, a beat slower, and they hang on in a grab longer);
// two computer skaters fight each other at full strength.
export const AI={
  full:{dodgeHay:.5,dodgeJab:.15,think:.3,thinkSpread:.4,grab:.14,haymaker:.42,breakFree:.45},
  vsYou:{dodgeHay:.36,dodgeJab:.1,think:.4,thinkSpread:.45,grab:.1,haymaker:.3,breakFree:.25}
};
function brain(sim,s,o,bout,dt){
  const f=s.fight,of=o.fight,ai=human(sim,o)?AI.vsYou:AI.full;
  f.circle=Math.sin(bout.t*.7+bout.seed+f.side)*.45;
  if(of.move&&!of.move.read&&!of.move.done){
    of.move.read=true;
    const chance=(of.move.kind==='haymaker'?ai.dodgeHay:ai.dodgeJab)*(.6+.4*f.wind);
    if(f.dodgeCd<=0&&!f.grabbedBy&&sim.random()<chance)f.dodgeAt=Math.max(0,of.move.impact-of.move.t-.13);
  }
  if(f.dodgeAt!==null){f.dodgeAt-=dt;if(f.dodgeAt<=0){f.dodgeAt=null;act(sim,s,'dodge')}}
  f.think-=dt;
  if(f.think>0||f.move||f.flinch>0||f.dodge>0)return;
  f.think=ai.think+sim.random()*ai.thinkSpread+(1-f.wind)*.35;
  const r=sim.random();
  if(f.grabbedBy){if(r<ai.breakFree)act(sim,s,'grab');else act(sim,s,'jab');return}
  if(r<ai.grab&&f.grabCd<=0)act(sim,s,'grab');
  else if(r<ai.haymaker)act(sim,s,'haymaker',.55+sim.random()*.45);
  else act(sim,s,'jab');
}
// The player's buttons in a fight: shoot jabs, a held and released check is a haymaker,
// deke dodges and pass grabs. Moving left or right circles.
function controls(sim,s,input,bout){
  const f=s.fight,o=byId(sim,f.with);
  const jab=!!input.shoot&&!f.shootHeld;f.shootHeld=!!input.shoot;
  if(input.checkRelease)act(sim,s,'haymaker',input.checkPower??1);
  else if(jab)act(sim,s,'jab');
  if(input.deke)act(sim,s,'dodge');
  if(input.pass)act(sim,s,'grab');
  // Moving sideways circles around the opponent.
  const m=input.move||[0,0,0],axis=[Math.cos(bout.angle),0,Math.sin(bout.angle)];
  if(o)f.circle=clamp(f.side*(m[2]*axis[0]-m[0]*axis[2]),-1,1);
}
function stepBout(sim,bout,dt,input){
  const a=byId(sim,bout.a),b=byId(sim,bout.b);
  if(!a?.fight||!b?.fight){endBout(sim,bout);return}
  // Slow motion after a dodge: the fight runs slower, the rest of the rink doesn't.
  const fdt=bout.slow>0?dt*FIGHT.slowRate:dt;
  bout.slow=Math.max(0,bout.slow-dt);bout.t+=fdt;
  for(const [s,o] of [[a,b],[b,a]]){
    const f=s.fight;
    for(const k of ['dodge','dodgeCd','grabCd','flinch'])f[k]=Math.max(0,f[k]-fdt);
    if(f.grab>0){f.grab=Math.max(0,f.grab-fdt);if(f.grab<=0&&o.fight?.grabbedBy===s.id)o.fight.grabbedBy=null}
    f.wind=Math.min(1,f.wind+FIGHT.regen*fdt*(f.move?.4:1));
    if(human(sim,s))controls(sim,s,input,bout);else brain(sim,s,o,bout,fdt);
  }
  bout.angle+=((a.fight.circle||0)+(b.fight.circle||0))*.55*fdt;
  const axis=[Math.cos(bout.angle),0,Math.sin(bout.angle)];
  for(const [s,o] of [[a,b],[b,a]]){
    const f=s.fight;
    const sway=f.dodge>0?Math.sin(f.dodge/DODGE.dur*Math.PI)*.3*(f.dodgeDir||1):0;
    const want=add(bout.center,add(mul(axis,f.side*FIGHT.gap/2),mul([-axis[2],0,axis[0]],sway)));
    const k=1-Math.exp(-dt*9);
    const next=add(s.pos,mul(sub(want,s.pos),k));
    s.vel=mul(sub(next,s.pos),1/dt);s.pos=next;s.pos[1]=0;
    s.yaw+=angleDelta(s.yaw,Math.atan2(o.pos[0]-s.pos[0],o.pos[2]-s.pos[2]))*(1-Math.exp(-dt*12));
    s.stride=(s.stride||0)+dt*1.2;s.possessCooldown=Math.max(s.possessCooldown||0,.3);
  }
  for(const [s,o] of [[a,b],[b,a]]){
    const f=s.fight;if(!f||!o.fight)return;
    if(!f.move)continue;
    f.move.t+=fdt;
    if(!f.move.done&&f.move.t>=f.move.impact){land(sim,bout,s,o);if(!fights(sim).bouts.includes(bout))return}
    if(f.move&&f.move.t>=f.move.dur)f.move=null;
  }
  // Nobody gets to dance forever: past the cap, the fighter who's worse off goes down.
  if(bout.t>FIGHT.cap){
    const loser=a.fight.balance<b.fight.balance?a:b.fight.balance<a.fight.balance?b:(sim.random()<.5?a:b);
    const winner=loser===a?b:a;
    knockout(sim,bout,loser,winner,[winner===a?axis[0]:-axis[0],0,winner===a?axis[2]:-axis[2]],.4);
  }
}
// Challenges are only offered and answered during live play. Fights, once started,
// keep going through stoppages: the only way out is a knockdown.
export function updateFights(sim,dt,input={},isLive=live(sim)){
  const f=fights(sim);
  if(sim.mode==='match'&&['shootout','attempt','final'].includes(sim.match?.phase)){
    if(f.bouts.length||f.challenge)clearFights(sim);
    return;
  }
  for(const bout of [...f.bouts])stepBout(sim,bout,dt,input);
  if(!isLive)return;
  // A grudge's few seconds don't run while either skater is still down: a big hit slides
  // the other skater a long way, and the chance to drop the gloves starts once both are up.
  for(const g of f.grudges){
    const h=byId(sim,g.hitter),v=byId(sim,g.victim);
    if(h?.ragdoll||h?.outside||v?.ragdoll||v?.outside)g.until+=dt;
  }
  f.grudges=f.grudges.filter(g=>g.until>sim.time);
  const me=sim.player;
  const c=f.challenge;
  if(c){
    const from=byId(sim,c.from),to=byId(sim,c.to);
    if(!canFight(from)||!canFight(to)){endChallenge(sim)}
    else{
      // Computer skaters square up while the challenge stands; skating away is saying no.
      for(const [s,o] of [[from,to],[to,from]])if(!human(sim,s))squareUp(s,o,dt);
      c.timer-=dt;
      if(human(sim,to)){
        if(input.fight){answer(sim,true);return}
        if(c.timer<=0)answer(sim,false);
      }else if(c.timer<=c.decide){
        answer(sim,sim.random()<.7);
      }
    }
    return;
  }
  if(input.fight&&human(sim,me)){
    const o=rival(sim,me);
    if(o){challenge(sim,me,o);return}
  }
  // Computer skaters decide once per grudge, a moment after both are back up.
  for(const g of f.grudges){
    if(g.rolled)continue;
    const h=byId(sim,g.hitter),v=byId(sim,g.victim);
    if(!canFight(h)||!canFight(v)||dist(h,v)>FIGHT.reach)continue;
    // The roll waits out a fresh fire instead of being spent on it.
    if(fireGrace(sim,h)||fireGrace(sim,v))continue;
    g.wait-=dt;if(g.wait>0)continue;
    g.rolled=true;
    // Phase 4 rivalries (rivalries.js): a grudge makes dropping the gloves likelier.
    if(!human(sim,v)&&sim.random()<Math.min(.85,.32+.16*grudge(sim,v,h))){challenge(sim,v,h);return}
    if(!human(sim,h)&&sim.random()<Math.min(.85,.12+.16*grudge(sim,h,v))){challenge(sim,h,v);return}
  }
}
// What the HUD should show the player about fights right now.
export function fightPrompt(sim){
  const f=fights(sim),me=sim.player;
  if(me.fight){
    const o=byId(sim,me.fight.with),bout=boutFor(sim,me);
    return {kind:'fighting',other:o?.id,me:me.fight,them:o?.fight,slow:(bout?.slow||0)>0};
  }
  const c=f.challenge;
  if(c&&c.to===me.id)return {kind:'incoming',other:c.from,timer:Math.max(0,c.timer)};
  if(c&&c.from===me.id)return {kind:'outgoing',other:c.to,timer:Math.max(0,c.timer)};
  if(human(sim,me)){const o=rival(sim,me);if(o)return {kind:'offer',other:o.id}}
  return null;
}
