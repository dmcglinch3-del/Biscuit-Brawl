import {add,sub,mul,dot,cross,norm,forward,right,clamp} from './geometry.js';
import {constrainPoint,constrainGoal,escapeBound} from './rink.js';
import {driftBound} from './pond.js';
// Position-based articulated bodies. Each joint carries its own velocity.
const NAMES=['hip','chest','head','ls','rs','le','re','lh','rh','lhip','rhip','lk','rk','lf','rf'];
const RAD=[.21,.24,.29,.13,.13,.10,.10,.09,.09,.13,.13,.12,.12,.09,.09];
const LINKS=[
  ['hip','chest'],['chest','head'],['chest','ls'],['chest','rs'],['ls','rs'],
  ['ls','le'],['le','lh'],['rs','re'],['re','rh'],
  ['hip','lhip'],['hip','rhip'],['lhip','rhip'],
  ['lhip','lk'],['lk','lf'],['rhip','rk'],['rk','rf'],
  ['chest','lhip'],['chest','rhip'],['ls','rhip'],['rs','lhip'],
  ['lhip','rs'],['rhip','ls']
];
export function createRagdoll(s,impulse=[0,0,0],spin=1,dt=1/120){
  const f=forward(s.yaw),r=right(s.yaw);
  const at=(x,y,z)=>add(s.pos,add(mul(r,x),add([0,y,0],mul(f,z))));
  const local=[[0,.90,0],[0,1.29,.08],[0,1.73,.13],[-.34,1.39,.10],[.34,1.39,.10],
    [-.44,1.10,.24],[.44,1.10,.24],[-.26,1.03,.55],[.38,1.02,.67],
    [-.17,.89,0],[.17,.89,0],[-.24,.52,.16],[.24,.52,.16],[-.25,.13,-.02],[.25,.13,-.02]];
  const points=local.map(p=>at(...p)),omega=add(mul(f,spin*2.8),mul(r,spin*1.3));
  const base=add(s.vel,impulse);
  const prev=points.map(p=>{
    const rotational=cross(omega,sub(p,points[0]));
    return sub(p,mul(add(base,rotational),dt));
  });
  const links=LINKS.map(([a,b])=>{
    const i=NAMES.indexOf(a),j=NAMES.indexOf(b);
    return [i,j,Math.hypot(...sub(points[i],points[j]))];
  });
  return {points,prev,links,age:0,quiet:0};
}
export const joint=(rag,name)=>rag.points[NAMES.indexOf(name)];
export function stepRagdoll(s,dt){
  const rag=s.ragdoll;if(!rag)return false;
  rag.age+=dt;
  for(let i=0;i<rag.points.length;i++){
    const p=rag.points[i],prev=rag.prev[i],vel=mul(sub(p,prev),Math.exp(-.55*dt));
    rag.prev[i]=[...p];rag.points[i]=add(add(p,vel),[0,-9.8*dt*dt,0]);
  }
  for(let it=0;it<9;it++){
    for(const [i,j,len] of rag.links){
      const a=rag.points[i],b=rag.points[j],d=sub(b,a),n=Math.hypot(...d)||1;
      const corr=mul(d,(n-len)/n*.48);
      rag.points[i]=add(a,corr);rag.points[j]=sub(b,corr);
    }
    for(let i=0;i<rag.points.length;i++){
      const p=rag.points[i],old=rag.prev[i],v=sub(p,old);
      if(rag.escape)(rag.escape.kind==='drift'?driftBound:escapeBound)(p,v,RAD[i],rag.escape);
      else constrainPoint(p,v,Math.max(.16,RAD[i]),.1);
      constrainGoal(p,v,RAD[i]);
      if(p[1]<RAD[i]){
        p[1]=RAD[i];
        if(it===8){
          rag.prev[i][0]=p[0]-v[0]*.987;rag.prev[i][2]=p[2]-v[2]*.987;
          rag.prev[i][1]=p[1]+Math.min(0,v[1])*.12;
        }
      }
    }
  }
  const hip=rag.points[0],old=rag.prev[0];
  s.pos=[hip[0],0,hip[2]];s.vel=[(hip[0]-old[0])/dt,0,(hip[2]-old[2])/dt];
  const motion=Math.hypot(...sub(hip,old))/dt;
  rag.quiet=motion<1.2?rag.quiet+dt:0;
  if((rag.age>1.35&&rag.quiet>.18)||rag.age>(rag.maxAge||2.4)){
    s.ragdoll=null;s.vel=mul(s.vel,.12);s.pos[1]=0;s.turnRate=0;s.steer=0;s.stun=.2;s.possessCooldown=.45;
    s.recovery=.95;
    return true;
  }
  return false;
}
export function knockDown(sim,s,impulse,spin=1){
  if(s.ragdoll||s.stun>0)return false;
  const puck=sim.owned(s.id);
  if(puck){puck.owner=null;puck.vel=add(s.vel,mul(impulse,.35));puck.lock=.45;puck.pos[1]=.15}
  s.ragdoll=createRagdoll(s,impulse,spin);s.sprint=false;s.action=0;
  if(s.id==='you')sim.emit('Knocked down');
  return true;
}
// Momentum exchange is continuous; a committed check raises the impact energy.
export function resolveContacts(sim,dt){
  const sk=sim.skaters;
  for(let i=0;i<sk.length;i++)for(let j=i+1;j<sk.length;j++){
    const a=sk[i],b=sk[j];if(a.ragdoll||b.ragdoll||a.stun>0||b.stun>0)continue;
    // Fighters and anyone in or heading to the penalty box are out of play.
    if(a.fight||b.fight||a.boxed||b.boxed)continue;
    let d=[b.pos[0]-a.pos[0],0,b.pos[2]-a.pos[2]],dist=Math.hypot(d[0],d[2]);
    const reach=1.05+Math.max(a.check>0?a.checkPower||0:0,b.check>0?b.checkPower||0:0)*.10;
    if(dist>=reach)continue;
    const n=dist>.001?mul(d,1/dist):[1,0,0];
    const closing=dot(sub(a.vel,b.vel),n),enemy=a.team!==b.team;
    const aFacing=clamp((dot(forward(a.yaw),n)+.25)/1.25,0,1);
    const bFacing=clamp((dot(forward(b.yaw),mul(n,-1))+.25)/1.25,0,1);
    // Phase 4: checks from a skater on fire (heat.js) land 35% harder.
    const aCheck=a.check>0?(a.checkPower||0)*aFacing*(a.fire>0?1.35:1):0,bCheck=b.check>0?(b.checkPower||0)*bFacing*(b.fire>0?1.35:1):0;
    if(closing>0){
      const aApproach=dot(a.vel,n),bApproach=-dot(b.vel,n);
      const ma=clamp(a.mass||85,55,125),mb=clamp(b.mass||85,55,125);
      const impulse=(1.16*closing)/(1/ma+1/mb);
      a.vel=sub(a.vel,mul(n,impulse/ma));b.vel=add(b.vel,mul(n,impulse/mb));
      // Limit tangential friction so glancing contact carries past the shoulder.
      const tangent=[-n[2],0,n[0]],slip=dot(sub(a.vel,b.vel),tangent);
      const friction=clamp(slip/(1/ma+1/mb),-impulse*.18,impulse*.18);
      a.vel=sub(a.vel,mul(tangent,friction/ma));b.vel=add(b.vel,mul(tangent,friction/mb));
      const power=closing+Math.max(aCheck,bCheck)*3.5;
      if(enemy&&power>5.8){
        const victim=aCheck>bCheck?b:bCheck>aCheck?a:
          aApproach>bApproach?b:a;
        const dir=victim===b?n:mul(n,-1);
        const hitter=victim===a?b:a;
        if(!(victim.recovery>0)&&knockDown(sim,victim,add(mul(dir,Math.min(5,power*.55)),[0,Math.min(2.2,power*.23),0]),(i+j)%2?1:-1)){
          if(sim.impacts)sim.impacts.push({pos:[...victim.pos],dir:[...dir],power,hitter:hitter.id,victim:victim.id});
          if(hitter===sim.player){
            if(sim.mode==='match')sim.match.hits++;
            sim.emit('Big hit on '+victim.id);
          }
          sim.onHit?.(victim,hitter,power,dir);
        }
      }else if(enemy&&power>3.2){
        if(aCheck>bCheck)b.stun=.18;else if(bCheck>aCheck)a.stun=.18;
      }
    }
    const overlap=Math.max(0,1.05-dist)*.5;
    if(overlap){a.pos=sub(a.pos,mul(n,overlap));b.pos=add(b.pos,mul(n,overlap))}
  }
  for(const s of sk){
    s.stun=Math.max(0,(s.stun||0)-dt);
    if(s.ragdoll){const rag=s.ragdoll;if(stepRagdoll(s,dt))sim.onRecover?.(s,rag)}
  }
}

