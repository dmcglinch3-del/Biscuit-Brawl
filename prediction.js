import {clamp} from './geometry.js';
import {initChaos} from './hits.js';
import {arenaById} from './arenas.js';

const FIELDS=['time','spectating','mode','match','player','bots','goalies','pucks','rng','viewYaw','score','shots',
  'targetHits','targetFlash','savesFaced','stationTimer','shootDown','chargeTime','shotCharge',
  'lastEvent','eventTime','chaos','feed','feedCount','fights',
  'zamboni','feedSeen','rivals','rivalCool'];
const copy=v=>typeof structuredClone==='function'?structuredClone(v):JSON.parse(JSON.stringify(v));
// Plain data only. Rendering, audio, input devices and fan inventory stay outside the simulation.
export function captureState(sim){
  const state={version:1};
  for(const key of FIELDS)if(sim[key]!==undefined)state[key]=sim[key];
  // The arena decides what a hit at the boards does, so a snapshot carries it (by name).
  if(sim.arena)state.arena=sim.arena.id;
  return copy(state);
}
export function restoreState(sim,state){
  if(!state||state.version!==1||!state.player||!Array.isArray(state.bots)||
    !Array.isArray(state.goalies)||!Array.isArray(state.pucks))throw Error('Invalid simulation snapshot');
  const next=copy(state);
  for(const key of FIELDS){if(key in next)sim[key]=next[key];else delete sim[key]}
  // Snapshots from before arenas keep the receiver's arena.
  if(next.arena)sim.arena=arenaById(next.arena);
  // Snapshots from before Phase 1 have no arena state; start from an intact arena
  // so the renderer never reads a missing sim.chaos.
  if(!sim.chaos){const feed=sim.feed;initChaos(sim);if(feed)sim.feed=feed}
  // Effects still queued from the predicted steps belong to a timeline we just discarded.
  sim.goalie=sim.goalies[0];sim.impacts=[];sim.fanEvents=[];sim.shatters=[];
}
// Buffer fixed-tick inputs until a server acknowledges them. Transport is intentionally separate.
export class PredictionBuffer{
  constructor(step=1/120,capacity=512){
    this.step=step;this.capacity=capacity;this.next=0;this.pending=[];this.oldest=0;this.lastAck=-1;
  }
  predict(sim,input){
    const command={seq:this.next++,input:copy(input)};
    this.pending.push(command);
    if(this.pending.length>this.capacity){this.pending.shift();this.oldest=this.pending[0].seq}
    sim.step(this.step,command.input);return command.seq;
  }
  reconcile(sim,state,ack){
    if(!Number.isInteger(ack)||ack>=this.next||ack<this.lastAck)throw Error('Invalid input acknowledgement');
    if(ack<this.oldest-1)throw Error('Input history expired; full resync required');
    this.lastAck=ack;this.oldest=ack+1;
    this.pending=this.pending.filter(c=>c.seq>ack);
    restoreState(sim,state);
    sim.replaying=true;
    try{for(const c of this.pending)sim.step(this.step,c.input)}
    finally{sim.replaying=false;sim.impacts=[];sim.fanEvents=[];sim.shatters=[]}
    return this.pending.length;
  }
}
export function interpolatePosition(a,b,alpha){
  const t=clamp(alpha,0,1);return a.map((v,i)=>v+(b[i]-v)*t);
}
