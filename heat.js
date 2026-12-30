import {add,mul,forward,right,clamp} from './geometry.js';
import {chaos,feed} from './hits.js';

// Phase 4: the heat meter. Hits, goals and skill plays fill it, read from the game event
// feed. A full meter sets the skater on fire for a few seconds: faster legs, harder shots
// and checks, no stamina drain, glowing gear and a flaming puck. Penalties and losing a
// fight cool you off. Every skater has one (s.heat 0 to 1, s.fire seconds left).
export const HEAT={
  goal:.5,trickGoal:.15,trick:.12,hit:.1,hitPerPower:.02,launch:.15,goalie:.1,knockout:.5,dodge:.05,
  knockedDown:.06,penalty:.5,decay:.012,
  fire:7,extend:2,maxFire:10,speed:1.12,shot:1.12,check:1.35
};
// Over the boards: glass and bench at Harbor Park, the snowbank and sin bins in the backyard,
// and buried in the bank at the frozen pond.
export const LAUNCHES=['glass','bench','snowbank','sinbin','drift'];
// Entries added to the feed since a reader last looked. Each reader keeps its own count.
export function freshFeed(sim,key){
  const seen=sim.feedSeen||(sim.feedSeen={});
  const count=sim.feedCount||0,feedList=sim.feed||[];
  const n=Math.min(Math.max(0,count-(seen[key]??count)),feedList.length);
  seen[key]=count;
  return n>0?feedList.slice(-n):[];
}
// Start every reader from now (a new match or drill).
export function markFeedRead(sim){
  const seen=sim.feedSeen||(sim.feedSeen={});
  for(const k of ['heat','rivals'])seen[k]=sim.feedCount||0;
}
export const onFire=s=>!!s&&(s.fire||0)>0;
const byId=(sim,id)=>sim.skaters.find(s=>s.id===id);
const scoringTeam=dir=>dir===1?0:1;
export function addHeat(sim,s,amount){
  if(!s||s.kind==='goalie'||!(amount>0))return false;
  if(onFire(s))return false;
  s.heat=clamp((s.heat||0)+amount,0,1);
  if(s.heat>=1)ignite(sim,s);
  return true;
}
export function coolDown(s,keep=0){
  if(!s)return;
  s.heat=clamp((s.heat||0)*keep,0,1);s.fire=0;
}
export function ignite(sim,s){
  s.fire=HEAT.fire;s.heat=1;s.litAt=sim.time;
  chaos(sim).hype=Math.max(chaos(sim).hype,3);
  feed(sim,'on-fire',{who:s.id});
  sim.emit((s.id==='you'?'#9 YOU':s.id)+(s.id==='you'?' are':' is')+' ON FIRE!');
}
export function clearHeat(sim){
  for(const s of sim.skaters){s.heat=0;s.fire=0}
}
// One step: read the feed, then burn down the fire and let the meter cool.
export function updateHeat(sim,dt){
  const launched={};
  for(const e of freshFeed(sim,'heat')){
    const who=byId(sim,e.who);
    if(e.type==='goal'){
      if(!who||who.team!==scoringTeam(e.dir))continue;
      if(onFire(who))who.fire=Math.min(HEAT.maxFire,who.fire+HEAT.extend);
      else addHeat(sim,who,HEAT.goal+(e.trick?HEAT.trickGoal:0));
    }else if(e.type==='trick')addHeat(sim,who,HEAT.trick);
    else if(e.type==='injury'){
      // A knockdown: heat for the hitter, a little cooling for whoever went down.
      const by=byId(sim,e.by);
      if(by&&who&&by.team!==who.team){
        addHeat(sim,by,HEAT.hit+HEAT.hitPerPower*clamp((e.power||0)-5.8,0,8));
        launched[e.who]=e.by;
      }
      if(who&&!onFire(who))who.heat=Math.max(0,(who.heat||0)-HEAT.knockedDown);
    }else if(LAUNCHES.includes(e.type))addHeat(sim,byId(sim,launched[e.who]),HEAT.launch);
    else if(e.type==='goalie'&&!e.penalty){
      const g=sim.goalies.find(k=>k.id===e.goalie);
      if(who&&g&&who.team!==g.team)addHeat(sim,who,HEAT.goalie);
    }
    else if(e.type==='knockout'){addHeat(sim,byId(sim,e.by),HEAT.knockout);coolDown(who,0)}
    else if(e.type==='dodge')addHeat(sim,who,HEAT.dodge);
    else if(e.type==='penalty'&&e.boxed)coolDown(who,1-HEAT.penalty);
  }
  for(const s of sim.skaters){
    if(onFire(s)){
      s.fire=Math.max(0,s.fire-dt);
      s.heat=s.fire>0?clamp(s.fire/HEAT.fire,0,1):0;
      if(s.boxed||s.fight)coolDown(s,0);
    }else if(s.heat>0)s.heat=Math.max(0,s.heat-HEAT.decay*dt);
  }
}
// Flames at the skates and embers rising off the shoulders.
export function drawHeatFlair(b,s,time){
  const [x,,z]=s.pos,f=forward(s.yaw),r=right(s.yaw);
  const pulse=.5+.5*Math.sin(time*11);
  b.ring(x,.05,z,.95+pulse*.12,.95+pulse*.12,.16,'#ff6a14',24);
  b.ring(x,.052,z,.7+pulse*.1,.7+pulse*.1,.1,'#ffd34a',24);
  for(let i=0;i<6;i++){
    const ph=(time*1.6+i/6)%1,a=i*1.047+time*.8;
    const p=add(s.pos,add(mul(r,Math.cos(a)*.42),add(mul(f,Math.sin(a)*.3),[0,.9+ph*1.3,0])));
    const size=.07*(1-ph)+.02;
    b.ellipsoid(p,[size,size*1.4,size],ph<.4?'#ffe15a':ph<.75?'#ff8a1a':'#d8401c',5,4);
  }
}
// A flaming puck: a short tail of fire behind a hard shot from a skater on fire.
export function drawPuckFire(b,p){
  const v=p.vel||[0,0,0],speed=Math.hypot(v[0],v[2]);
  if(!p.fire||speed<6)return;
  const d=[v[0]/speed,0,v[2]/speed];
  for(let i=1;i<=5;i++){
    const t=i/5,at=add(p.pos,mul(d,-t*clamp(speed*.05,.4,1.4)));
    const size=.12*(1-t*.7);
    b.ellipsoid([at[0],p.pos[1]+.03,at[2]],[size,size*.6,size],t<.4?'#fff06a':t<.7?'#ff9a2a':'#e2481c',6,4);
  }
}
// The HUD's view of a skater's heat.
export function heatState(s){
  return {heat:clamp(s?.heat||0,0,1),fire:Math.max(0,s?.fire||0),on:onFire(s)};
}
