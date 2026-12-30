import {clamp} from './geometry.js';
import {RINK} from './rink.js';
import {feed} from './hits.js';
import {trickRead} from './tricks.js';

export function resetKeeper(g,full=false){
  if(full){g.stops=0;g.level=1}
  Object.assign(g,{lastShot:null,reaction:0,butterfly:0,reach:0,saveSide:1,
    saveFlash:0,saveKind:null,saveHeight:1,anticipate:0,saveAge:2,leveled:false});
}
// Stand on the line from the middle of the net to the puck, so the goalie
// covers both posts instead of leaning toward the near one.
export function squareUp(dir,puck){
  const out=(RINK.goal-puck[0]*dir);
  if(out<=SAVE_DEPTH+.25)return clamp(puck[2],-1,1);
  return clamp(puck[2]*SAVE_DEPTH/out,-1.07,1.07);
}
export const SAVE_DEPTH=1.17;
export function updateGoalies(sim,dt){
  for(const g of sim.goalies){
    if(!g.level)resetKeeper(g,true);
    if(g.ragdoll)continue;
    const dir=g.goalDir,gx=dir*(RINK.goal-SAVE_DEPTH),rank=g.level-1;
    g.saveAge+=dt;g.saveFlash=Math.max(0,g.saveFlash-dt);
    const threats=sim.pucks.filter(p=>!p.owner&&p.vel[0]*dir>3&&
      (gx-p.pos[0])*dir>0).map(p=>({p,t:(gx-p.pos[0])/p.vel[0]}))
      .filter(o=>o.t<1.25&&Math.abs(o.p.pos[2]+o.p.vel[2]*o.t)<2.5)
      .sort((a,b)=>a.t-b.t);
    const shot=threats[0];
    const carrier=sim.skaters.filter(s=>s.team!==g.team&&sim.owned(s.id))
      .sort((a,b)=>Math.abs(gx-a.pos[0])-Math.abs(gx-b.pos[0]))[0];
    const held=carrier&&sim.owned(carrier.id);
    const z=shot?shot.p.pos[2]+shot.p.vel[2]*shot.t:held?squareUp(dir,held.pos):0;
    const y=shot?Math.max(.1,shot.p.pos[1]+shot.p.vel[1]*shot.t-4.9*shot.t*shot.t):1;
    g.reaction=Math.max(0,g.reaction-dt);
    const key=shot?sim.pucks.indexOf(shot.p):null;
    if(shot&&g.lastShot!==key)g.reaction=.15-rank*.019+trickRead(shot.p);
    g.lastShot=key;
    const target=clamp(z,-1.07,1.07),cap=4.65+.55*rank;
    const desired=g.reaction>0?0:clamp((target-g.pos[2])*(7+rank),-cap,cap);
    g.vel[2]+=(desired-g.vel[2])*(1-Math.exp(-dt*22));
    g.pos[2]=clamp(g.pos[2]+g.vel[2]*dt,-1.1,1.1);
    const active=shot&&shot.t<.34;
    g.butterfly+=((active&&y<.78?1:.08)-g.butterfly)*(1-Math.exp(-dt*17));
    g.reach+=((active?clamp(1-shot.t*3,0,1):0)-g.reach)*(1-Math.exp(-dt*27));
    if(active||g.saveAge>.55){
      if(active){g.saveSide=Math.sign(z-g.pos[2])||1;g.saveHeight=y}
      g.anticipate=active?clamp((.28-shot.t)*4,0,1):0;
    }
  }
}
export function goalieSave(sim,p,prev){
  for(const g of sim.goalies){
    const dir=g.goalDir,plane=dir*(RINK.goal-1.17);
    if(sim.mode==='targets'&&dir===1||g.ragdoll)continue;
    // A Michigan is stopped by the post hug in tricks.js or not at all.
    if(p.trick==='Michigan')continue;
    if(p.vel[0]*dir<=0||(plane-prev[0])*dir<0||(p.pos[0]-plane)*dir<0)continue;
    const t=(plane-prev[0])/(p.pos[0]-prev[0]),z=prev[2]+(p.pos[2]-prev[2])*t,y=prev[1]+(p.pos[1]-prev[1])*t;
    const dz=z-g.pos[2],lateral=Math.abs(dz),rank=(g.level||1)-1;
    const read=g.reach||0;
    // Set pads cover the five-hole. A read buys a little extra reach. The goalie
    // squares up to the puck, so a big read bonus would leave no corner open.
    // Pad and glove reach, and the reaction time in updateGoalies, were eased after a live playtest: a firm
    // corner shot from the slot now scores. Over 40 bot matches saves went from 93.0% to 92.2%
    // and goals from 0.53 to 0.59 a minute. Before Phase 0 it was 88%.
    const pad=y<.69&&lateral<.60+read*.085+rank*.045;
    const body=y<1.54&&lateral<.41+rank*.02;
    const stretch=.62+read*.085+rank*.05;
    const glove=y>=.51&&y<=1.49+rank*.055&&lateral<stretch;
    const kind=pad?'pad':body?'body':glove?'glove':null;
    if(!kind)continue;
    p.pos=[plane-dir*.06,Math.max(.1,y),z];
    g.stops=(g.stops||0)+1;
    const level=Math.min(3,1+Math.floor(g.stops/3));
    g.leveled=level>(g.level||1);g.level=level;
    g.saveKind=g.stops%3===0?'Tornado':pad?'Kick':lateral>.35?'Swoop':'Snag';
    g.saveAge=0;g.saveSide=Math.sign(dz)||g.saveSide||1;g.saveHeight=y;g.saveFlash=.85;
    const kick=pad?.55:.34;
    p.vel=[-p.vel[0]*kick,Math.max(.55,p.vel[1]*.24),p.vel[2]*.28+g.saveSide*(pad?6:3.5)];
    p.spin=(p.spin||0)*-.5;p.lock=.25;p.passTarget=null;
    if(p.lastTouch==='you')sim.savesFaced++;
    feed(sim,'save',{goalie:g.id,kind:g.saveKind,shooter:p.lastTouch,trick:p.trick||null});
    p.trick=null;
    sim.emit('Goalie save');
    return true;
  }
  return false;
}
