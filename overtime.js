import {feed,chaos} from './hits.js';

// Phase 4: sudden-death chaos. An optional arcade overtime (on by default; the pause menu
// switches it) where extra pucks drop in from above as overtime goes on, using the same
// multi-puck support as the old practice drills. The first goal with any puck wins.
// A stoppage resets to one puck at the faceoff, and the dropped pucks come back after it.
export const CHAOS_OT={every:10,max:6,spacing:1.2,height:7,area:[12,6.5]};
export const chaosOvertime=sim=>sim.mode==='match'&&!!sim.match?.chaosOT&&sim.match.period===4;
// How many pucks should be in play this far into overtime.
export const wantedPucks=elapsed=>Math.min(CHAOS_OT.max,1+Math.floor(Math.max(0,elapsed)/CHAOS_OT.every));
export function dropPuck(sim){
  const [ax,az]=CHAOS_OT.area;
  const x=(sim.random()*2-1)*ax,z=(sim.random()*2-1)*az;
  const p={pos:[x,CHAOS_OT.height,z],vel:[(sim.random()-.5)*2,-1,(sim.random()-.5)*2],owner:null,lock:.9,life:0,
    lastTouch:null,spin:(sim.random()-.5)*20,pitchSpin:6,dropped:true};
  sim.pucks.push(p);
  chaos(sim).hype=Math.max(chaos(sim).hype,2);
  feed(sim,'puck-drop',{count:sim.pucks.length,x:Math.round(x*10)/10,z:Math.round(z*10)/10});
  sim.emit('PUCK DROP!  '+sim.pucks.length+' pucks on the ice');
  return p;
}
// Live overtime only: count the time and drop the next puck when it's due.
export function updateOvertime(sim,dt){
  if(!chaosOvertime(sim)||sim.match.phase!=='play')return;
  const ot=sim.match.ot||(sim.match.ot={elapsed:0,cool:0});
  ot.elapsed+=dt;ot.cool=Math.max(0,ot.cool-dt);
  if(sim.pucks.length<wantedPucks(ot.elapsed)&&ot.cool<=0){dropPuck(sim);ot.cool=CHAOS_OT.spacing}
}
