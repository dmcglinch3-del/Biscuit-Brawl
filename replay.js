import {add,sub,mul,clamp,angleDelta} from './geometry.js';
import {RINK,constrainPoint} from './rink.js';

// Phase 2: cinematic replays. A recorder keeps the last few seconds of play as plain
// copies of what gets drawn. A plan picks a clip around one moment and a playback speed
// for each part of it: real time going in, slow motion through the moment, then a quick tail.
export const REPLAY_RATE=60,REPLAY_SECONDS=8;
const copy=v=>typeof structuredClone==='function'?structuredClone(v):JSON.parse(JSON.stringify(v));

export function captureFrame(sim){
  return copy({t:sim.time,player:sim.player,bots:sim.bots,goalies:sim.goalies,pucks:sim.pucks,
    props:sim.chaos?.props||[],nets:sim.chaos?.nets||[],hype:sim.chaos?.hype||0});
}
export class ReplayRecorder{
  constructor(seconds=REPLAY_SECONDS,rate=REPLAY_RATE){this.seconds=seconds;this.step=1/rate;this.frames=[];this.last=-Infinity}
  clear(){this.frames.length=0;this.last=-Infinity}
  record(sim){
    const t=sim.time;
    // The clock only runs backwards when a new match or drill starts.
    if(this.frames.length&&t<this.frames.at(-1).t-1e-6)this.clear();
    if(t-this.last<this.step-1e-9)return false;
    this.last=t;this.frames.push(captureFrame(sim));
    const cut=t-this.seconds;
    while(this.frames.length&&this.frames[0].t<cut)this.frames.shift();
    return true;
  }
  clip(from,to){return this.frames.filter(f=>f.t>=from-1e-6&&f.t<=to+1e-6)}
}
// Blend two frames field by field. Angles take the short way round; anything that
// can't be blended (a ragdoll appearing, a prop added) switches at the halfway point.
const ANGLES=new Set(['yaw','angle','look']);
export function blend(a,b,k,key=''){
  if(typeof a==='number'&&typeof b==='number'){
    return ANGLES.has(key)?a+angleDelta(a,b)*k:a+(b-a)*k;
  }
  if(Array.isArray(a)&&Array.isArray(b)){
    if(a.length!==b.length)return k<.5?a:b;
    return a.map((v,i)=>blend(v,b[i],k,key));
  }
  if(a&&b&&typeof a==='object'&&typeof b==='object'){
    if(a.id!==b.id)return k<.5?a:b;
    const out={};
    for(const name in b)out[name]=name in a?blend(a[name],b[name],k,name):b[name];
    return out;
  }
  return k<.5?a:b;
}
export function sampleClip(frames,t){
  if(!frames.length)return null;
  if(t<=frames[0].t)return frames[0];
  if(t>=frames.at(-1).t)return frames.at(-1);
  let lo=0,hi=frames.length-1;
  while(hi-lo>1){const mid=(lo+hi)>>1;if(frames[mid].t<=t)lo=mid;else hi=mid}
  const a=frames[lo],b=frames[hi],k=(t-a.t)/((b.t-a.t)||1);
  return blend(a,b,k);
}
// Seconds of play before and after the moment, for each kind of replay.
export const CLIPS={
  goal:{lead:2.6,tail:.5},hit:{lead:1.4,tail:1.5},save:{lead:1.6,tail:.9},trick:{lead:1.8,tail:1.1},
  glass:{lead:1.5,tail:2},goalie:{lead:1.5,tail:1.6},fight:{lead:2.4,tail:1.8},instant:{lead:5,tail:0}
};
export const SLOW=.3,LEAD_RATE=.8,TAIL_RATE=.6;
export function planReplay(kind,frames,focus,opts={}){
  if(!frames.length)return null;
  const clip=CLIPS[kind]||CLIPS.hit;
  const start=Math.max(frames[0].t,focus-clip.lead),end=Math.min(frames.at(-1).t,focus+clip.tail);
  if(!(end-start>.2))return null;
  const parts=opts.uniform?[[start,end,opts.uniform]]:[[start,focus-.7,LEAD_RATE],[focus-.7,focus+.35,SLOW],[focus+.35,end,TAIL_RATE]];
  const segments=[];
  for(const [a,b,rate] of parts){
    const from=clamp(a,start,end),to=clamp(b,start,end);
    if(to-from>1e-6)segments.push({from,to,rate,real:(to-from)/rate});
  }
  const duration=segments.reduce((n,s)=>n+s.real,0);
  return {kind,frames:frames.filter(f=>f.t>=start-.02&&f.t<=end+.02),start,end,focus,segments,duration,
    subject:opts.subject??null,label:opts.label||'',dir:opts.dir||0,elapsed:0};
}
// Play time to clip time, through the slow-motion segments.
export function replayTime(plan,elapsed){
  let left=Math.max(0,elapsed);
  for(const s of plan.segments){
    if(left<=s.real)return s.from+left*s.rate;
    left-=s.real;
  }
  return plan.end;
}
export const playbackRate=(plan,elapsed)=>{
  let left=Math.max(0,elapsed);
  for(const s of plan.segments){if(left<=s.real)return s.rate;left-=s.real}
  return plan.segments.at(-1)?.rate??1;
};
const actors=frame=>[frame.player,...frame.bots,...frame.goalies];
export function subjectPos(frame,id){
  const s=id!=null&&actors(frame).find(a=>a?.id===id);
  if(s)return s.ragdoll?.points?.[0]?[...s.ragdoll.points[0]]:[...s.pos];
  return [...(frame.pucks[0]?.pos||[0,0,0])];
}
// Two shots: a high broadcast angle from the stands while the play builds, then a low
// orbit around the subject through the slow-motion moment.
export function replayCamera(plan,frame,elapsed){
  const t=replayTime(plan,elapsed),puck=frame.pucks[0]?.pos||[0,0,0];
  const who=subjectPos(frame,plan.subject);
  if(t<plan.focus-.75&&plan.kind!=='instant'||plan.kind==='instant'&&elapsed<plan.duration*.55){
    // Play goes on around a fight, so the puck is usually somewhere else: frame the fighters.
    const fight=plan.kind==='fight';
    const at=fight?add(who,[0,.6,0]):add(mul(add(puck,who),.5),[0,.6,0]);
    const eye=fight?[at[0]*.94,3.8,at[2]+(at[2]>4?-7:7)]:[at[0]*.82,7.2,at[2]+(at[2]>4?-14:14)];
    return {eye,at,shot:'broadcast'};
  }
  if(plan.kind==='goal'&&plan.dir&&t<plan.focus+.2){
    // In the net: watch the puck come in from just behind the goal line.
    const side=puck[2]>0?-1:1;
    const eye=[plan.dir*(RINK.goal+2.3),1.45,side*1.6+puck[2]*.25];
    return {eye,at:[puck[0],Math.max(.35,puck[1]),puck[2]],shot:'net'};
  }
  const spin=.35+elapsed*.16+(plan.kind==='goal'?Math.PI*.5:0);
  const radius=plan.kind==='save'||plan.kind==='goal'?5.2:4.4;
  const at=add(who,[0,1.05,0]);
  const eye=add(at,[Math.cos(spin)*radius,.75,Math.sin(spin)*radius]);
  constrainPoint(eye,[0,0,0],.6,0);
  return {eye,at,shot:'orbit'};
}
// What a feed entry is worth replaying, and on which screen.
export function highlightFor(e){
  if(!e)return null;
  if(e.type==='goal')return {kind:'goal',subject:e.who,dir:e.dir,priority:5,label:e.trick?e.trick.toUpperCase():'GOAL',full:true};
  if(e.type==='glass')return {kind:'glass',subject:e.who,priority:4,label:'GLASS DOWN',full:true};
  if(e.type==='goalie')return {kind:'goalie',subject:e.who,priority:4,label:e.penalty?'GOALIE RUN':'GOALIE CRASH',full:true};
  // Phase 3: a knockout replays on the Jumbotron for the whole arena.
  if(e.type==='knockout')return {kind:'fight',subject:e.who,priority:4,label:'KNOCKOUT'};
  if(e.type==='fight')return {kind:'fight',subject:e.who,priority:1,label:'GLOVES OFF'};
  if(e.type==='bench')return {kind:'hit',subject:e.who,priority:3,label:'BENCH LAUNCH'};
  // Backyard rink: over the boards into the snow. Play goes on, so it plays in the inset.
  if(e.type==='snowbank')return {kind:'glass',subject:e.who,priority:3,label:'SNOWBANKED'};
  if(e.type==='drift')return {kind:'hit',subject:e.who,priority:3,label:'BURIED IN THE BANK'};
  if(e.type==='sinbin')return {kind:'hit',subject:e.who,priority:3,label:'INTO THE SIN BIN'};
  if(e.type==='injury'&&(e.power>=9||e.power>=7.5&&(e.who==='you'||e.by==='you')))
    return {kind:'hit',subject:e.who,priority:3,label:e.power>=12?'KNOCKOUT':'BIG HIT'};
  if(e.type==='save'&&(e.trick||e.kind==='Tornado'||e.kind==='Post hug'))
    return {kind:'save',subject:e.goalie,priority:2,label:e.trick?'ROBBED':'TORNADO SAVE'};
  if(e.type==='trick')return {kind:'trick',subject:e.who,priority:2,label:e.kind.toUpperCase()};
  return null;
}
// The Jumbotron queue: a highlight waits until its tail has been played and recorded,
// then plays while the game goes on. A bigger moment takes over the screen.
export class Jumbotron{
  constructor(){this.queue=[];this.plan=null}
  notice(h,t){
    if(!h)return;
    if(this.queue.some(q=>q.h.kind===h.kind&&Math.abs(q.t-t)<.6&&q.h.subject===h.subject))return;
    this.queue.push({h,t});this.queue.sort((a,b)=>b.h.priority-a.h.priority);
    this.queue.length=Math.min(this.queue.length,3);
  }
  clear(){this.queue.length=0;this.plan=null}
  // A goal replaces the smaller moments that led to it: the trick that scored was
  // going up on the screen during the celebration and then again in the goal replay.
  supersede(subject,t,within=3){
    const near=(who,at)=>who===subject&&Math.abs(at-t)<within;
    this.queue=this.queue.filter(q=>!(q.h.kind!=='goal'&&near(q.h.subject,q.t)));
    if(this.plan&&this.plan.kind!=='goal'&&near(this.plan.subject,this.plan.focus))this.plan=null;
  }
  // Put a replay straight up on the screen (fans in the stands see match replays here).
  play(plan){if(!plan)return;plan.elapsed=0;plan.priority=plan.priority??9;this.queue.length=0;this.plan=plan}
  update(recorder,now,dt){
    if(this.plan){
      this.plan.elapsed+=dt;
      if(this.plan.elapsed>=this.plan.duration)this.plan=null;
    }
    const next=this.queue[0];
    if(!next)return this.plan;
    const ready=now>=next.t+(CLIPS[next.h.kind]||CLIPS.hit).tail;
    if(ready&&(!this.plan||next.h.priority>this.plan.priority)){
      this.queue.shift();
      const plan=planReplay(next.h.kind,recorder.frames,next.t,next.h);
      if(plan){plan.priority=next.h.priority;this.plan=plan}
    }
    // Moments that never made it to the screen go stale.
    this.queue=this.queue.filter(q=>now-q.t<6);
    return this.plan;
  }
}
