import {add,sub,mul,norm,clamp,angleDelta} from './geometry.js';
import {faceoffCenter} from './penalties.js';
import {RINK} from './rink.js';

import {resetKeeper} from './goalies.js';
import {clearHitState,repairArena,chaos,speedFactor,benchTarget,netOff} from './hits.js';
import {clearTrick} from './tricks.js';
import {startZamboni,stopZamboni} from './zamboni.js';
import {huntTarget} from './rivalries.js';
const flat=v=>[v[0],0,v[2]];
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[2]-b[2]);
const positions=[
  [-1.29,0,0],[-5,0,4],[-9,0,-4],
  [1.29,0,0],[5,0,-4],[9,0,4]
];
export const FACEOFF_GRACE=1.2;
function resetFaceoff(sim){
  // Skaters in the penalty box or in a fight stay where they are; the rest line up,
  // center first, so a team a skater short still has someone on the dot.
  const all=[...sim.skaters].filter(s=>!s.boxed&&!s.fight).sort((a,b)=>a.team-b.team);
  const count=[0,0];
  for(const s of all){
    const i=s.team*3+Math.min(2,count[s.team]++);s.pos=[...positions[i]];s.home=[...positions[i]];
    s.vel=[0,0,0];s.yaw=s.team===0?Math.PI/2:-Math.PI/2;
    s.ragdoll=null;s.stun=0;s.possessCooldown=0;s.poke=0;s.check=0;s.action=0;
    s.stamina=1;s.exhausted=false;s.sprint=false;
    s.checkCooldown=s.recovery=s.steer=s.turnRate=s.strideWeight=s.aiHold=s.edge=s.deke=s.dekeReturn=0;
    s.side=s.stickSide=1;s.quickRelease=null;s.drive=0;s.skid=false;
    clearHitState(s);clearTrick(s);
  }
  const m=sim.match;
  stopZamboni(sim);
  // Stoppages give time to replace glass, re-peg the nets and hand out new sticks.
  m.stop=null;repairArena(sim);chaos(sim).props.length=0;
  m.draw={window:.36+sim.random()*.075,reaction:null,live:false};
  if(m.phase==='faceoff')m.timer=1.08+sim.random()*.46+m.draw.window;
  sim.viewYaw=sim.player.yaw;
  sim.pucks=[{pos:[0,1.07,0],vel:[0,0,0],owner:null,lock:.3,life:0,lastTouch:null}];
  sim.shootDown=false;sim.chargeTime=0;sim.shotCharge=0;
  for(const g of sim.goalies){g.pos=[g.goalDir*(RINK.goal-.9),0,0];g.vel=[0,0,0];g.ragdoll=null;g.downTimer=0;resetKeeper(g)}
}
// options.chaosOT: sudden-death chaos overtime with extra pucks (overtime.js), on unless set false.
export function beginMatch(sim,options={}){
  sim.mode='match';
  sim.match={phase:'faceoff',timer:2,period:1,clock:180,score:[0,0],pending:null,
    hits:0,shootout:null,winner:null,chaosOT:options.chaosOT!==false};
  resetFaceoff(sim);
}
// Return false while play is stopped. Match time advances only during live play.
export function advanceMatch(sim,dt,input={}){
  const m=sim.match;if(!m)return false;
  if(m.phase==='play'){
    // A broken pane or a dislodged net blows the whistle once the body has landed.
    // Play stops the simulation, so a skater still flying over the boards or onto
    // the bench would freeze in mid-air: hold the whistle until they come down.
    if(m.stop&&(m.stop.delay-=dt)<=0&&!sim.skaters.some(s=>s.ragdoll?.escape)){
      m.phase='stoppage';m.timer=m.stop.reason==='glass'?3.8:3;
      const calls=m.stop.penalties||(m.stop.penalty?[m.stop.penalty]:[]);
      for(const call of calls)(m.penalties||(m.penalties=[])).push({...call,period:m.period,clock:Math.round(m.clock)});
      return false;
    }
    m.clock=Math.max(0,m.clock-dt);
    if(m.clock>0)return true;
    // The Zamboni comes out after every period (zamboni.js).
    if(m.period<3){m.phase='intermission';m.timer=5;startZamboni(sim,m.timer)}
    else if(m.period===3&&m.score[0]===m.score[1]){
      m.period=4;m.clock=60;m.phase='intermission';m.timer=4;startZamboni(sim,m.timer);
    }else if(m.period===4&&m.score[0]===m.score[1]){
      m.phase='shootout';m.shootout={attempts:[0,0],goals:[0,0],team:0,active:false};m.timer=2;
    }else{m.phase='final';m.winner=m.score[0]>m.score[1]?0:1}
    return false;
  }
  if(m.phase==='attempt')return true;
  if(m.phase==='final')return false;
  // While you drive the Zamboni the intermission waits for you.
  if(m.phase==='intermission'&&sim.zamboni?.driver==='you')return false;
  if(m.phase==='faceoff'){
    const d=m.draw,puck=sim.pucks[0];
    // Only the first press counts, measured against the last visible cue.
    if(input.draw&&d.reaction===null)d.reaction=d.window-m.timer;
    m.timer=Math.max(0,m.timer-dt);
    const elapsed=Math.max(0,d.window-m.timer);
    d.live=m.timer<=d.window;
    puck.pos[1]=Math.max(.1,1.07-8.6*elapsed*elapsed);
    if(m.timer>0)return false;
    // With you in the box or a fight, a teammate takes the draw (a coin flip).
    const home=faceoffCenter(sim,0),away=faceoffCenter(sim,1),yours=home===sim.player;
    const won=!away||!!home&&(yours?d.reaction!==null&&d.reaction>=0:sim.random()<.5);
    const winner=won?home:away,loser=won?away:home;
    if(winner){
      Object.assign(puck,{pos:sim.blade(winner),owner:winner.id,lastTouch:winner.id,lock:0});
      winner.action=.18;
    }
    if(loser){loser.possessCooldown=.4;loser.vel=[Math.sign(loser.pos[0])*1.8,0,0]}
    // The centers start almost touching. Without a short grace the other
    // center skates straight through you the moment the puck drops.
    for(const s of sim.skaters)s.recovery=Math.max(s.recovery||0,FACEOFF_GRACE);
    if(loser)loser.checkCooldown=Math.max(loser.checkCooldown||0,FACEOFF_GRACE);
    m.phase='play';
    if(!yours){sim.emit((won?'Harbor':'Ember')+' wins the draw');return true}
    sim.emit(won?'Draw won  /  '+Math.round(d.reaction*1000)+' ms':d.reaction===null?'Draw lost  /  Too late':'Draw lost  /  Too early');
    return true;
  }
  m.timer=Math.max(0,m.timer-dt);
  if(m.timer>0)return false;
  if(m.phase==='goal'){
    if(m.period===4){m.phase='final';m.winner=m.lastScorer;return false}
    m.phase='faceoff';m.timer=2;resetFaceoff(sim);
  }else if(m.phase==='stoppage'){
    m.phase='faceoff';m.timer=2;resetFaceoff(sim);
  }else if(m.phase==='intermission'){
    if(m.period<4&&m.clock===0)m.period++;
    if(m.period<=3)m.clock=180;
    if(m.period===4&&m.clock===0){
      // A tied overtime goes to a three-shot shootout.
      stopZamboni(sim);m.phase='shootout';m.shootout={attempts:[0,0],goals:[0,0],team:0,active:false};m.timer=0;
    }else{m.phase='faceoff';m.timer=2;resetFaceoff(sim)}
  }else if(m.phase==='shootout'){
    startShootoutAttempt(sim);return true;
  }
  return m.phase==='play';
}
// Squared-up goalies cover the corners from close in, so shootout bots shoot
// from farther out and aim tighter to the posts.
const SHOOTOUT_RANGE=6;
function startShootoutAttempt(sim){
  const m=sim.match,so=m.shootout,team=so.team;
  resetFaceoff(sim);
  const shooter=team===0?sim.player:sim.bots.find(b=>b.team===1);
  const dir=team===0?1:-1;
  shooter.pos=[dir*(RINK.goal-12),0,0];shooter.yaw=dir*Math.PI/2;
  const p=sim.pucks[0];p.owner=shooter.id;p.lastTouch=shooter.id;p.pos=sim.blade(shooter);p.lock=0;
  so.active=true;so.shooter=shooter.id;m.phase='attempt';m.timer=10;
}
export function finishShootoutAttempt(sim,scored){
  const m=sim.match,so=m.shootout;if(!so?.active)return;
  const t=so.team;so.attempts[t]++;if(scored)so.goals[t]++;
  so.active=false;so.team=1-t;
  const [a,b]=so.attempts,[x,y]=so.goals;
  const decided=(a<=3&&b<=3&&(x>y+3-b||y>x+3-a))||(a>=3&&b>=3&&a===b&&x!==y);
  if(decided){m.phase='final';m.winner=x>y?0:1}
  else{m.phase='shootout';m.timer=2}
}
export function recordMatchGoal(sim,dir,scorer=null){
  const m=sim.match;if(!m)return;
  const team=dir===1?0:1;
  if(m.phase==='attempt'){finishShootoutAttempt(sim,team===m.shootout.team);return}
  if(m.phase!=='play')return;
  m.score[team]++;m.lastScorer=team;m.scorerId=scorer;m.phase='goal';m.timer=3;
  sim.emit('Goal!');
}
export function updateMatchBots(sim,dt){
  const m=sim.match,all=sim.skaters,p=sim.pucks[0];
  if(!p)return;
  if(m.phase==='attempt'){
    m.timer-=dt;
    const so=m.shootout,sh=all.find(s=>s.id===so.shooter);
    if((so.team===1||sim.spectating)&&sh&&p.owner===sh.id){
      const sign=so.team===1?-1:1;
      const lane=(so.attempts[so.team]+so.team)%2?1:-1;
      sh.side=-lane*sign;
      driveBot(sim,sh,[sign*(RINK.goal-2),0,lane*1.55],null,dt,6);
      if(sh.pos[0]*sign>RINK.goal-SHOOTOUT_RANGE){
        const corner=(sim.random()<.58?-lane:lane)*(.86+sim.random()*.12);
        const aim=norm(flat(sub([sign*RINK.goal,0,corner],p.pos)));
        const flight=(sign*RINK.goal-p.pos[0])/(aim[0]*31);
        sim.shoot(sh,p,aim,31,1.1/flight+4.9*flight);
      }
    }
    // Crashing the goalie knocks the net off, and an open net can't count a goal:
    // the attempt is over, no goal, instead of running out the clock at an empty net.
    const attacked=so.team===0?1:-1;
    if(m.timer<=0||(!p.owner&&p.life>1.5)||netOff(sim,attacked))finishShootoutAttempt(sim,false);
    return;
  }
  if(m.phase!=='play')return;
  // Phase 4 chaos overtime puts several pucks on the ice. For each puck, the nearest
  // free skater on each team goes after it. With one puck this is the same as before.
  const free=s=>!s.ragdoll&&!s.fight&&!s.boxed;
  const chase=sim.pucks.map(q=>({q,owner:all.find(s=>s.id===q.owner),nearest:[0,1].map(team=>all.filter(s=>s.team===team&&free(s))
    .sort((a,b)=>dist(a.pos,q.pos)-dist(b.pos,q.pos))[0])}));
  for(const bot of sim.spectating?all:sim.bots){
    if(bot.ragdoll||bot.stun>0||bot.fight||bot.boxed||bot.challenging)continue;
    const dir=bot.team===0?1:-1;
    // The puck this bot carries, else the closest puck it's the nearest to, else the closest puck.
    const mine=chase.find(c=>c.q.owner===bot.id);
    const duty=chase.filter(c=>c.nearest[bot.team]===bot&&(!c.owner||c.owner.team!==bot.team))
      .sort((a,b)=>dist(bot.pos,a.q.pos)-dist(bot.pos,b.q.pos))[0];
    const c=mine||duty||chase.slice().sort((a,b)=>dist(bot.pos,a.q.pos)-dist(bot.pos,b.q.pos))[0];
    const p=c.q,owner=c.owner,has=!!mine;
    let target,face=null,speed=8.2;
    const hunt=!has&&!duty?huntTarget(sim,bot):null;
    if(bot.stickBroken){
      // No stick: skate to the bench for a new one.
      target=benchTarget(bot);speed=9.4;
    }else if(has){
      target=[dir*(RINK.goal-3),0,clamp(bot.pos[2]*.55,-2.5,2.5)];
      face=target;speed=9.4;
      bot.aiHold=(bot.aiHold||0)+dt;
      const receiver=all.filter(s=>s!==bot&&s.team===bot.team&&free(s)&&
        (s.pos[0]-bot.pos[0])*dir>1&&dist(s.pos,bot.pos)<15)
        .sort((a,b)=>dist(a.pos,bot.pos)-dist(b.pos,bot.pos))[0];
      const pressure=all.some(s=>s.team!==bot.team&&free(s)&&dist(s.pos,bot.pos)<3.2);
      if(receiver&&pressure&&bot.aiHold>.8){
        const aim=add(receiver.pos,mul(receiver.vel,.35));
        sim.shoot(bot,p,norm(flat(sub(aim,bot.pos))),clamp(dist(aim,bot.pos)*1.7,11,25),0);
        p.passTarget=receiver.id;p.lock=.055;bot.aiHold=0;
      }else if(dist(bot.pos,[dir*RINK.goal,0,0])<(bot.aiHold>1.15?5.8:9)&&bot.aiHold>.55){
        const aim=[dir*RINK.goal,0,(sim.random()<.5?-1:1)*(.55+sim.random()*.4)];
        sim.shoot(bot,p,norm(flat(sub(aim,p.pos))),28,sim.random()>.3?5.8:2.2);bot.aiHold=0;
      }
    }else if(duty&&!owner){
      target=add(p.pos,mul(p.vel,.12));face=p.pos;speed=9.4;
    }else if(duty&&owner){
      target=add(owner.pos,mul(owner.vel,.22));face=owner.pos;speed=9.3;
      if(dist(bot.pos,owner.pos)<2.2){sim.tryPoke(bot);if(Math.hypot(bot.vel[0],bot.vel[2])>5)sim.tryCheck(bot,.65)}
    }else if(hunt){
      // Phase 4 rivalries: a bot with a big grudge goes looking for a hit on its rival.
      target=add(hunt.pos,mul(hunt.vel,.25));face=hunt.pos;speed=9.3;
      if(dist(bot.pos,hunt.pos)<2.2&&Math.hypot(bot.vel[0],bot.vel[2])>5)sim.tryCheck(bot,.8);
    }else{
      const teamBots=all.filter(s=>s.team===bot.team).sort((a,b)=>a.id.localeCompare(b.id));
      const i=teamBots.indexOf(bot),z=[-5,5,0][i]??0;
      target=[clamp(p.pos[0]+dir*(i===2?-7:3),-22,22),0,clamp(p.pos[2]*.25+z,-9,9)];
      face=p.pos;
    }
    driveBot(sim,bot,target,face,dt,speed);
  }
}
// Bots skate around anyone standing in their lane instead of running them
// over and shoving them down the ice. Whoever they are skating to is not in
// the way.
export function steerAround(all,bot,target){
  const to=flat(sub(target,bot.pos)),len=Math.hypot(to[0],to[2]);
  if(len<.5)return target;
  const f=mul(to,1/len),side=[-f[2],0,f[0]];
  let block=null,best=3.6;
  for(const s of all){
    if(s===bot||s.ragdoll||Math.hypot(s.pos[0]-target[0],s.pos[2]-target[2])<1.6)continue;
    const d=flat(sub(s.pos,bot.pos)),ahead=d[0]*f[0]+d[2]*f[2],off=d[0]*side[0]+d[2]*side[2];
    if(ahead>0&&ahead<best&&Math.abs(off)<1.6){best=ahead;block={off}}
  }
  if(!block)return target;
  // Go past the opponent on the open side, a little more than a body width away.
  const way=(block.off>0?-1:1)*(Math.abs(bot.pos[2]+2.4*side[2]*(block.off>0?-1:1))>9?-1:1);
  return add(bot.pos,add(mul(f,Math.min(len,best+1.5)),mul(side,way*2.4)));
}
function driveBot(sim,b,target,face,dt,speed){
  speed*=speedFactor(b);
  target=steerAround(sim.skaters,b,target);
  const d=flat(sub(target,b.pos)),length=Math.hypot(d[0],d[2]);
  const desired=mul(norm(d),Math.min(speed,length*3));
  const dv=sub(desired,b.vel),n=Math.hypot(dv[0],dv[2]);
  b.vel=add(b.vel,mul(dv,Math.min(1,14*dt/(n||1))));
  b.pos=add(b.pos,mul(b.vel,dt));sim.bound(b);
  const f=face?flat(sub(face,b.pos)):b.vel;
  if(Math.hypot(f[0],f[2])>.1)b.yaw+=angleDelta(b.yaw,Math.atan2(f[0],f[2]))*(1-Math.exp(-dt*8));
  b.stride+=dt*(3+Math.hypot(b.vel[0],b.vel[2])*.85);
}
