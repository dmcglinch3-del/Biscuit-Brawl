import {add,mul,forward,right} from './geometry.js';
import {updateSkating} from './skating.js';
import {shoot,shotDirection,shotHeight,passPuck,tryPoke,tryCheck,updatePucks} from './puck.js';
import {activateStation,updateBots} from './practice.js';
import {RINK,constrainPoint,constrainGoal} from './rink.js';
import {resolveContacts} from './ragdoll.js';
import {updateGoalies} from './goalies.js';
import {captureState,restoreState} from './prediction.js';
import {beginMatch,advanceMatch,updateMatchBots} from './match.js';
import {initChaos,onKnockdown,onRecover,updateHits,repairArena,clearHitState} from './hits.js';
import {startTrick,updateTrick,trickShot,clearTrick,trickMove} from './tricks.js';
import {initFights,clearFights,noteBigHit,updateFights} from './fights.js';
import {updatePenalties,clearPenalties} from './penalties.js';
import {arenaById,DEFAULT_ARENA} from './arenas.js';
import {pondSkater} from './pond.js';
import {updateZamboni,stopZamboni} from './zamboni.js';
import {updateHeat,clearHeat,markFeedRead} from './heat.js';
import {updateRivalries,clearRivals} from './rivalries.js';
import {updateOvertime} from './overtime.js';
export const DT=1/120;
export function makeSkater(id,team,position,yaw,kind='skater'){
  return {id,team,kind,pos:[...position],vel:[0,0,0],yaw,stamina:1,sprint:false,exhausted:false,side:1,
    mass:({MORGAN:90,RIVERA:78,PARK:94,SHAW:81}[id]||85),
    stride:0,deke:0,poke:0,check:0,action:0,possessCooldown:0,stickSide:1,dekeReturn:0,home:[...position],think:0};
}
export class Simulation{
  constructor(arena=DEFAULT_ARENA){this.arena=arenaById(arena);this.reset()}
  // Phase 7: which arena the match is in. It decides whether hard hits break glass or end in a snowbank.
  setArena(id){this.arena=arenaById(id);repairArena(this);return this.arena}
  reset(){
    this.match=null;this.spectating=false;
    this.player=makeSkater('you',0,[0,0,0],Math.PI/2);
    this.bots=[
      makeSkater('MORGAN',0,[4,0,3],Math.PI/2),
      makeSkater('RIVERA',0,[-4,0,-4],Math.PI/2),
      makeSkater('PARK',1,[10,0,1],-Math.PI/2),
      makeSkater('SHAW',1,[-9,0,4],-Math.PI/2)
    ];
    this.goalie=makeSkater('GOALIE',1,[RINK.goal-.9,0,0],-Math.PI/2,'goalie');
    this.goalie.goalDir=1;
    const home=makeSkater('HOME GOALIE',0,[-RINK.goal+.9,0,0],Math.PI/2,'goalie');
    home.goalDir=-1;this.goalies=[this.goalie,home];
    this.time=0;this.lastEvent='';this.eventTime=0;this.impacts=[];this.fanEvents=[];this.shatters=[];this.rng=0x6d2b79f5;
    initChaos(this);initFights(this);
    activateStation(this,'free');
    this.eventTime=0;
  }
  get skaters(){return [this.player,...this.bots]}
  snapshot(){return captureState(this)}
  restore(state){restoreState(this,state)}
  owned(id){return this.pucks.find(p=>p.owner===id)}
  random(){
    let x=this.rng|0;x^=x<<13;x^=x>>>17;x^=x<<5;this.rng=x>>>0;
    return this.rng/4294967296;
  }
  emit(s){
    if(this.replaying)return;
    this.lastEvent=s;this.eventTime=2.3;
    if(s==='Goal!')this.fanEvents.push(20);
    if(s==='Goalie save')this.fanEvents.push(8);
  }
  blade(s){return add(s.pos,add(mul(forward(s.yaw),.9+(s.poke||0)*1.1),add(mul(right(s.yaw),(s.stickSide??s.side)*.48),[0,.1,0])))}
  startMode(mode){
    if(!['free','targets','goalie','passing','defense'].includes(mode))return false;
    this.bots=this.bots.filter(b=>b.id!=='VALE');this.match=null;
    repairArena(this);this.chaos.props.length=0;clearFights(this);clearPenalties(this);
    stopZamboni(this);clearHeat(this);clearRivals(this);markFeedRead(this);
    for(const s of [...this.skaters,...this.goalies]){clearHitState(s);clearTrick(s);s.injury=null;s.ragdoll=null}
    const result=activateStation(this,mode);
    if(result){this.viewYaw=this.player.yaw;this.impacts.length=0}
    return result;
  }
  // options.chaosOT: false for a classic overtime (match.js).
  startMatch(options={}){
    this.startMode('free');
    this.bots.push(makeSkater('VALE',1,[0,0,0],-Math.PI/2));
    beginMatch(this,options);this.viewYaw=this.player.yaw;
  }
  // Phase 1 hooks, called from the contact solver.
  onHit(victim,hitter,power,dir){onKnockdown(this,victim,hitter,power,dir);noteBigHit(this,victim,hitter,power)}
  onRecover(s,rag){onRecover(this,s,rag)}
  shoot(s,p,d,power,height,guided=false){return shoot(this,s,p,d,power,height,guided)}
  pass(s,side,move){return passPuck(this,s,side,move)}
  tryPoke(s){return tryPoke(this,s)}
  tryCheck(s,power=1){return tryCheck(this,s,power)}
  shotDirection(side,pitch){return shotDirection(this,side,pitch)}
  // Keep a skater on the ice: off the boards, or at the frozen pond, against the snowbank (pond.js).
  bound(s,dt=DT){
    if(this.arena?.edge==='snow')s.snow=pondSkater(s.pos,s.vel,dt);
    else constrainPoint(s.pos,s.vel,RINK.boardInset,.16);
    constrainGoal(s.pos,s.vel);
  }
  step(dt,input={}){
    this.time+=dt;this.eventTime=Math.max(0,this.eventTime-dt);this.targetFlash=Math.max(0,this.targetFlash-dt);
    if(this.mode==='match'){
      const live=advanceMatch(this,dt,input);
      // Penalty clocks and fights keep their own time through stoppages (penalties.js, fights.js).
      updatePenalties(this,dt,live);
      // Intermissions bring out the Zamboni (zamboni.js).
      if(!live){updateZamboni(this,dt,input);updateFights(this,dt,input,false);return}
      if(this.match.phase==='attempt'&&this.match.shootout.team!==0)input={};
    }
    this.viewYaw=Number.isFinite(input.viewYaw)?input.viewYaw:(this.viewYaw??this.player.yaw);
    for(const t of this.skaters){
      t.bladePrev=this.blade(t);
      for(const k of ['deke','poke','check','possessCooldown','action','checkCooldown','recovery'])t[k]=Math.max(0,(t[k]||0)-dt);
    }
    const s=this.player;
    // In a fight or the penalty box, the normal controls are off (fights.js reads the fight buttons).
    const enabled=!s.ragdoll&&!(s.stun>0)&&!s.fight&&!s.boxed;
    if(enabled&&!(this.spectating&&this.mode==='match'))updateSkating(this,dt,trickMove(s,input));
    else if(!enabled&&!s.ragdoll&&!s.outside&&!s.boxed&&!s.fight){
      s.pos=add(s.pos,mul(s.vel,dt));s.vel=mul(s.vel,Math.exp(-3*dt));this.bound(s);
    }
    if(s.dekeReturn&&s.deke<=.20){s.side=s.dekeReturn;s.dekeReturn=0}
    if(enabled&&input.switch&&!s.trick)s.side*=-1;
    // Phase 2: with the puck, the deke key plus a direction starts a trick shot instead.
    if(enabled&&input.deke&&this.owned(s.id)&&startTrick(this,s,input))input={...input,deke:false};
    updateTrick(this,s,dt,input);
    if(enabled&&input.deke&&s.deke<=0){
      s.deke=.5;s.dekeReturn=s.side;s.side*=-1;
      const p=this.owned(s.id);
      if(p&&Math.hypot(s.vel[0],s.vel[2])>10&&this.random()<.22){
        p.owner=null;p.vel=add(s.vel,mul(right(s.yaw),s.side*2));p.lock=.25;this.emit('Puck slipped on the deke');
      }
    }
    if(enabled&&input.poke)tryPoke(this,s);
    if(enabled&&input.checkRelease)tryCheck(this,s,input.checkPower??1);
    if(!enabled||input.shoot||input.pass)s.quickRelease=null;
    if(enabled&&input.shoot)this.chargeTime=Math.min(1.35,this.chargeTime+dt);
    if(enabled&&!input.shoot&&this.shootDown){
      const charge=Math.max(0,Math.min(1,(this.chargeTime-.15)/.85));
      const power=25+15*charge*charge*(3-2*charge);
      s.quickRelease={side:input.side||0,pitch:input.pitch||0,power,expires:this.time+.115};
      this.chargeTime=0;
    }
    // Accept a click just before a catch for a first-touch wrist shot.
    if(s.quickRelease&&s.quickRelease.expires<this.time)s.quickRelease=null;
    if(s.quickRelease&&s.trick&&this.owned(s.id)&&trickShot(this,s,s.quickRelease))s.quickRelease=null;
    if(s.quickRelease&&this.owned(s.id)){
      const {side,pitch,power}=s.quickRelease,a=shotDirection(this,side,pitch);
      shoot(this,s,this.owned(s.id),a.dir,power,shotHeight(this,s,a.dir,pitch,power),true);
      s.quickRelease=null;
    }
    this.shootDown=enabled&&!!input.shoot;
    if(!enabled)this.chargeTime=0;
    if(enabled&&input.pass)passPuck(this,s,input.side||0,input.move||[0,0,0]);
    this.shotCharge=Math.min(1,this.chargeTime/.95);
    if(this.mode==='match')updateMatchBots(this,dt);else updateBots(this,dt);
    updateFights(this,dt,input,true);
    updateGoalies(this,dt);resolveContacts(this,dt);updateHits(this,dt);
    for(const t of this.skaters)t.stickSide+=(t.side-(t.stickSide??t.side))*(1-Math.exp(-dt*22));
    updatePucks(this,dt);
    // Phase 4: the heat meter and rivalries read the event feed; chaos overtime drops pucks.
    updateHeat(this,dt);updateRivalries(this,dt);updateOvertime(this,dt);
  }
}

