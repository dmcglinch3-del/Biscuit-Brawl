import {clamp} from './geometry.js';
import {RINK} from './rink.js';
import {feed} from './hits.js';
import {freshFeed,LAUNCHES} from './heat.js';
import {FIGHT,canFight,challenge,human,fights} from './fights.js';

// Phase 4: rivalries. Computer skaters remember who embarrassed them: scoring on them,
// laying them out, putting them through the glass or knocking them out in a fight. A
// grudge of 2 or more makes a rival: rivals drop the gloves more often after a big hit
// (fights.js reads the level), call you out when you skate close, and at 3 or more they
// hunt you down for a hit. Winning a fight against the one you hold a grudge with settles
// it. Plain data: sim.rivals[holder][target] = level, from 0 to RIVAL.max.
export const RIVAL={max:4,goal:1,trickGoal:.5,hit:.6,bigHit:1,bigHitPower:9,launch:.5,knockout:1.2,
  rival:2,hunt:3,decay:1/60,callOut:.12,callOutReach:FIGHT.reach,think:1,cooldown:18,huntReach:11};
export function rivals(sim){return sim.rivals||(sim.rivals={})}
export function rivalryLevel(sim,holder,target){
  const h=typeof holder==='string'?holder:holder?.id,t=typeof target==='string'?target:target?.id;
  return rivals(sim)[h]?.[t]||0;
}
const byId=(sim,id)=>sim.skaters.find(s=>s.id===id);
// Only computer skaters hold grudges (you decide your own fights).
function holds(sim,s){return !!s&&s.kind!=='goalie'&&!human(sim,s)}
export function embarrass(sim,holder,target,amount){
  if(!holds(sim,holder)||!target||target.team===holder.team||target.kind==='goalie'||!(amount>0))return 0;
  const map=rivals(sim),row=map[holder.id]||(map[holder.id]={});
  const was=row[target.id]||0,now=Math.round(clamp(was+amount,0,RIVAL.max)*100)/100;
  row[target.id]=now;
  if(was<RIVAL.rival&&now>=RIVAL.rival){
    feed(sim,'rivalry',{who:holder.id,target:target.id,level:row[target.id]});
    sim.emit(holder.id+' has a score to settle with '+(target.id==='you'?'#9 YOU':target.id));
  }
  return row[target.id];
}
export function settle(sim,holder,target){
  const row=rivals(sim)[holder?.id];
  if(row&&target&&row[target.id]){delete row[target.id];return true}
  return false;
}
export function clearRivals(sim){sim.rivals={};sim.rivalCool={}}
// The defender a goal went past: the opponent nearest the net that was scored on.
function beaten(sim,e){
  const team=e.dir===1?1:0,net=[e.dir*RINK.goal,0,0];
  return sim.skaters.filter(s=>s.team===team&&!s.boxed)
    .sort((a,b)=>Math.hypot(a.pos[0]-net[0],a.pos[2])-Math.hypot(b.pos[0]-net[0],b.pos[2]))[0]||null;
}
// The rival a computer skater would most like to see, if any, and how much.
export function topRival(sim,s){
  const row=rivals(sim)[s.id];if(!row)return null;
  let best=null;
  for(const [id,level] of Object.entries(row)){
    if(level<RIVAL.rival)continue;
    const t=byId(sim,id);
    if(t&&(!best||level>best.level))best={target:t,level};
  }
  return best;
}
// Who a hunting rival is chasing: someone they hold a big grudge with, close by and up.
export function huntTarget(sim,s){
  const r=topRival(sim,s);
  if(!r||r.level<RIVAL.hunt||!canFight(r.target))return null;
  return Math.hypot(r.target.pos[0]-s.pos[0],r.target.pos[2]-s.pos[2])<RIVAL.huntReach?r.target:null;
}
export function updateRivalries(sim,dt){
  if(sim.mode!=='match')return;
  // Grudges fade slowly.
  for(const row of Object.values(rivals(sim)))for(const id of Object.keys(row)){
    row[id]=Math.max(0,row[id]-RIVAL.decay*dt);
    if(row[id]<=0)delete row[id];
  }
  const launched={};
  for(const e of freshFeed(sim,'rivals')){
    const who=byId(sim,e.who);
    if(e.type==='goal'){
      const scorer=who;if(!scorer||scorer.team!==(e.dir===1?0:1))continue;
      embarrass(sim,beaten(sim,e),scorer,RIVAL.goal+(e.trick?RIVAL.trickGoal:0));
    }else if(e.type==='injury'){
      const by=byId(sim,e.by);if(!by)continue;
      embarrass(sim,who,by,(e.power||0)>=RIVAL.bigHitPower?RIVAL.bigHit:RIVAL.hit);
      launched[e.who]=e.by;
    }else if(LAUNCHES.includes(e.type))embarrass(sim,who,byId(sim,launched[e.who]),RIVAL.launch);
    else if(e.type==='knockout'){
      const winner=byId(sim,e.by);
      // Revenge settles it; losing only makes it worse.
      settle(sim,winner,who);
      embarrass(sim,who,winner,RIVAL.knockout);
    }
  }
  if(sim.match?.phase!=='play')return;
  // Rivals call you out: close by, both free, nobody else's fight going, now and then.
  const f=fights(sim),cool=sim.rivalCool||(sim.rivalCool={});
  if(f.challenge)return;
  for(const s of sim.skaters){
    if(!holds(sim,s))continue;
    cool[s.id]=(cool[s.id]??RIVAL.think)-dt;
    if(cool[s.id]>0)continue;
    cool[s.id]=RIVAL.think;
    const r=topRival(sim,s);
    if(!r||!canFight(s)||!canFight(r.target))continue;
    if(Math.hypot(r.target.pos[0]-s.pos[0],r.target.pos[2]-s.pos[2])>RIVAL.callOutReach)continue;
    if(sim.random()>=RIVAL.callOut*(r.level-1))continue;
    if(challenge(sim,s,r.target)){
      cool[s.id]=RIVAL.cooldown;
      feed(sim,'call-out',{who:s.id,target:r.target.id,level:Math.round(r.level*100)/100});
      return;
    }
  }
}
