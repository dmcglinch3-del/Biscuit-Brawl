import {add,sub,mul,norm,forward,right,clamp,cross,color} from './geometry.js';
import {kit,sweater,portrait,armGear} from './kit.js';
import {joint} from './ragdoll.js';
import {RINK} from './rink.js';
import {dazed,limping,injuryLoad} from './hits.js';
const palette=new Map(),spheres=new Map();
function cachedColor(c){
  if(Array.isArray(c))return c;
  if(!palette.has(c))palette.set(c,color(c));
  return palette.get(c);
}
// The animated actors reuse unit sphere samples and color values every frame.
function actorBatch(batch,lod=1){
  const b=Object.create(batch);
  // All detail levels append into the same frame vertex buffer.
  b.vertex=batch.vertex.bind(batch);b.stamp=batch.stamp.bind(batch);
  if(lod<1)b.tube=function(a,c,ra,rb,col,seg=8){
    return batch.tube.call(this,a,c,ra,rb,col,Math.max(4,Math.round(seg*lod)));
  };
  b.tri=function(a,c,d,col,na=null,nc=null,nd=null){
    const n=na&&nc&&nd?null:norm(cross(sub(c,a),sub(d,a)));
    const rgb=cachedColor(col);
    this.vertex(a,na||n,rgb);this.vertex(c,nc||n,rgb);this.vertex(d,nd||n,rgb);
  };
  b.ellipsoid=function(p,s,col,segments=10,rings=7,axes=null){
    if(lod<1){segments=Math.max(6,Math.round(segments*lod));rings=Math.max(4,Math.round(rings*lod))}
    const key=segments+':'+rings;
    if(!spheres.has(key)){
      const points=[];
      for(let j=0;j<=rings;j++)for(let i=0;i<segments;i++){
        const a=2*Math.PI*i/segments,t=-Math.PI/2+Math.PI*j/rings;
        points.push([Math.cos(t)*Math.cos(a),Math.sin(t),Math.cos(t)*Math.sin(a)]);
      }
      spheres.set(key,points);
    }
    const [u,v,w]=axes||[[1,0,0],[0,1,0],[0,0,1]],rgb=cachedColor(col);
    const samples=spheres.get(key),vertices=[],normals=[];
    for(const q of samples){
      vertices.push(add(p,add(mul(u,q[0]*s[0]),add(mul(v,q[1]*s[1]),mul(w,q[2]*s[2])))));
      normals.push(norm(add(mul(u,q[0]/s[0]),add(mul(v,q[1]/s[1]),mul(w,q[2]/s[2])))));
    }
    for(let j=0;j<rings;j++)for(let i=0;i<segments;i++){
      const a=j*segments+i,c=j*segments+(i+1)%segments,d=c+segments,e=a+segments;
      this.vertex(vertices[a],normals[a],rgb);this.vertex(vertices[c],normals[c],rgb);this.vertex(vertices[d],normals[d],rgb);
      this.vertex(vertices[a],normals[a],rgb);this.vertex(vertices[d],normals[d],rgb);this.vertex(vertices[e],normals[e],rgb);
    }
  };
  return b;
}
export function drawSkater(b,s,time,isPlayer=false,charge=0,checkCharge=0,lod=1,celebrate=0){
  b=actorBatch(b,lod);
  // Phase 2: a spin-o-rama turns the whole skater; a celebration pose kneels, rides the stick and so on.
  const pose=s.pose||{},kneel=clamp(pose.kneel||0,0,1),ride=clamp(pose.ride||0,0,1);
  const yaw=s.yaw+(s.spinYaw||0);
  const f=forward(yaw),r=right(yaw),up=[0,1,0],v=Math.hypot(s.vel[0],s.vel[2]);
  const braced=s.check>0?Math.sin(s.check/.35*Math.PI)*(s.checkPower||0):0;
  const lean=clamp(v/13,0,1)*.23+checkCharge*.15+braced*.28,phase=s.stride,sw=Math.sin(phase),bob=Math.abs(Math.cos(phase))*.035*clamp(v/5,0,1);
  const pos=s.pos;
  const at=(x,y,z)=>add(pos,add(mul(r,x),add(mul(up,y),mul(f,z))));
  const {jersey,trim,dark}=kit(s);
  // Layered contact shadow follows the direction of the skates.
  function shadow(rx,rz,y,col){
    const point=t=>add([pos[0],y,pos[2]],add(mul(r,Math.cos(t)*rx),mul(f,Math.sin(t)*rz)));
    for(let i=0;i<20;i++)b.tri([pos[0],y,pos[2]],point(i*Math.PI/10),point((i+1)*Math.PI/10),col,[0,1,0],[0,1,0],[0,1,0]);
  }
  shadow(.41,.77,.029,'#a5c7d4');shadow(.32,.61,.030,'#91b7c7');
  const axes=[r,up,f];
  for(const side of [-1,1]){
    const phase01=((phase/(2*Math.PI)+(side>0?.5:0))%1+1)%1;
    const push=phase01<.62, t=push?phase01/.62:(phase01-.62)/.38;
    const ease=t*t*(3-2*t),extension=push?ease:1-ease;
    const lift=push?0:Math.sin(Math.PI*t)**2,blend=clamp(v/4,0,1);
    const reverse=s.vel[0]*f[0]+s.vel[2]*f[2]<-1?-1:1;
    const strideBlend=s.skid?0:blend*(s.id==="you"?(s.strideWeight??1):1);
    // A limping skater favours the left leg: short push, low lift.
    const limp=side<0&&limping(s)?.6:0;
    const lateral=.23+extension*.48*strideBlend*(1-limp),slide=(.23-extension*.65)*strideBlend*reverse*(1-limp*.5);
    let hip=at(side*.18,.91-bob,0);
    let ankle=at(side*(lateral+ride*.1),.18+lift*.19*strideBlend*(1-limp),-.04+slide);
    let knee=add(mul(add(hip,ankle),.5),add(mul(f,.18+lift*.06+ride*.1),mul(r,side*.035)));
    if(kneel>0){
      // Down on the left knee with the shin flat behind; the right foot planted in front.
      const k=kneel,left=side<0;
      hip=add(mul(hip,1-k),mul(at(side*.18,.55,0),k));
      knee=add(mul(knee,1-k),mul(left?at(side*.2,.11,.06):at(side*.24,.55,.46),k));
      ankle=add(mul(ankle,1-k),mul(left?at(side*.2,.13,-.42):at(side*.24,.16,.42),k));
    }
    b.tube(hip,knee,.18,.15,dark,8);
    b.ellipsoid(knee,[.141,.131,.141],dark,10,6);
    const sock=add(knee,mul(sub(ankle,knee),.16));
    b.tube(knee,sock,.144,.144,dark,10);
    b.tube(sock,ankle,.137,.10,jersey,10);
    const cuff=add(knee,mul(sub(ankle,knee),.34)),cuff2=add(knee,mul(sub(ankle,knee),.52));
    b.tube(cuff,cuff2,.139,.13,trim,8);
    const yaw=s.yaw-(s.skid?.95:side*(.10+extension*.46)*strideBlend);
    const sf=forward(yaw),sr=right(yaw),skateAxes=[sr,up,sf];
    b.ellipsoid(add(ankle,mul(sf,.055)),[.114,.118,.244],'#172a3b',8,5,skateAxes);
    b.box(add(ankle,mul(sf,.19)),[.16,.10,.11],'#465a6b',skateAxes);
    for(let lace=0;lace<3;lace++){
      b.box(add(ankle,add(mul(sf,.06+lace*.045),[0,.073,0])),[.105,.018,.017],'#d5e6e9',skateAxes);
    }
    const skate=add(ankle,[0,-.15,0]);
    b.box(add(ankle,[0,-.1,0]),[.085,.08,.31],'#d1e0e7',skateAxes);
    b.tube(add(skate,mul(sf,-.19)),add(skate,mul(sf,.23)),.025,.025,'#b8d4e1',6);
  }
  const backSkating=s.vel[0]*f[0]+s.vel[2]*f[2]<-1;
  // Phase 3: a fighter rocks back when hit and sways off the line to dodge.
  const ft=s.fight,flinch=ft?clamp((ft.flinch||0)/.24,0,1)*.32:0;
  const sway=ft&&ft.dodge>0?Math.sin(ft.dodge/.42*Math.PI)*.38*(ft.dodgeDir||1):0;
  const bodyLean=(backSkating&&!ft?-lean*.55:lean)-flinch+(ft?.12:0);
  const daze=dazed(s)?Math.sin(time*6.3+(s.injury.seed||0))*.16*injuryLoad(s):0;
  const leanSide=clamp(-(s.turnRate||0)*v*.012+(s.edge||0)*.08+daze+sway,-.46,.46);
  const torsoUp=norm(add(up,add(mul(f,bodyLean),mul(r,leanSide))));
  const torsoR=norm(sub(r,mul(up,leanSide))),torsoF=norm(sub(f,mul(up,bodyLean)));
  const bodyAxes=[torsoR,torsoUp,torsoF];
  const center=at(leanSide*.35,1.18-bob-kneel*.36,bodyLean*.54*(1-kneel));
  sweater(b,s,center,bodyAxes,lod);
  const head=add(center,mul(torsoUp,.55));
  portrait(b,s,head,axes,time,celebrate>.2,lod);
  if(daze)drawStars(b,head,time);
  if(s.id==='REF'){
    const lift=s.release;
    armGear(b,s,at(-.35,1.33,0),at(-.42,1.15,.34),at(-.10-lift*.36,1.17+lift*.27,.69-lift*.22),axes);
    armGear(b,s,at(.35,1.33,0),at(.47,1.05,.03),at(.47,.78,.11),axes);
    return;
  }
  const side=s.side||1,lateral=s.stickSide??side,wind=(s.action>0?Math.sin(s.action/.3*Math.PI)*.55:0)+(s.poke||0)*1.1;
  const lift=Math.max(isPlayer?clamp(charge,0,1):0,s.trickLift||0);
  const cheer=clamp(celebrate,0,1);
  const shaftTop=at(lateral*.12,1.19+lift*.32,.295+wind-lift*.52);
  // Between the legs: the blade reaches back to the puck between the skates.
  const tw=clamp(s.trickTween||0,0,1),toward=(p,q)=>tw>0?add(mul(p,1-tw),mul(q,tw)):p;
  const shaftEnd=toward(at(lateral*(.52+lift*.25),.12+lift*1.65,.78+wind*.5-lift*1.30),at(lateral*.06,.14,-.12));
  const grip=t=>add(shaftTop,mul(sub(shaftEnd,shaftTop),t));
  const drop=kneel*.36;
  let hand1=cheer>.2?at(-.64,2.1-drop,.1):grip(.14);
  let hand2=cheer>.2?at(.64,2.1-drop,.1):grip(.52);
  const pump=pose.pump??-1,bang=pose.bang??-1,wave=pose.wave||0;
  if(pump>=0){
    // Fist pump: the right arm drives up and down; the left keeps the stick low.
    hand2=at(.38,1.5-drop+.62*pump,.28);hand1=at(-.3,1.0-drop,.35);
  }else if(bang>=0){
    // Pounding the glass with both fists.
    hand1=at(-.24,1.55+.28*Math.max(0,Math.sin(bang)),.62);
    hand2=at(.24,1.55+.28*Math.max(0,Math.sin(bang+Math.PI)),.62);
  }
  if(ft){
    // Fists up by the chin; the left throws jabs and grabs, the right throws haymakers.
    const guardL=at(-.2,1.5,.36),guardR=at(.22,1.46,.28),lerp=(a,c,k)=>add(a,mul(sub(c,a),clamp(k,0,1)));
    hand1=guardL;hand2=guardR;
    const m=ft.move;
    if(m){
      const back=m.t>=m.impact?1-(m.t-m.impact)/Math.max(.01,m.dur-m.impact):null;
      if(m.kind==='jab')hand1=lerp(guardL,at(-.05,1.56,1.02),back===null?m.t/m.impact:back);
      else{
        const cock=at(.52,1.47,-.16),hit=at(.02,1.6,1.05),u=m.t/m.impact;
        hand2=back!==null?lerp(guardR,hit,back):u<.6?lerp(guardR,cock,u/.6):lerp(cock,hit,(u-.6)/.4);
      }
    }
    if(ft.grab>0)hand1=at(-.04,1.38,.93);
  }
  const rideTop=at(0,1.04,.5),rideBlade=at(0,.06,-1.05);
  if(ride>.5){
    // Riding the stick like a horse: blade dragging on the ice behind, hands up front.
    hand1=add(rideTop,mul(sub(rideBlade,rideTop),.18));
    hand2=wave>0?at(.5,2.0+.12*Math.sin(time*11),.12):rideTop;
  }
  for(const arm of [-1,1]){
    const shoulder=add(center,add(mul(torsoR,arm*.354),mul(torsoUp,.158)));
    const elbow=at(arm*(.455+cheer*.14)+leanSide*.21,1.10-bob+cheer*.55,.155+wind*.4+bodyLean*.53);
    const posed=pump>=0||bang>=0||ride>.5||!!ft;
    const hand=cheer>.2||posed?(arm===1?hand2:hand1):arm===side?hand2:hand1;
    armGear(b,s,shoulder,posed?add(mul(add(shoulder,hand),.5),mul(r,arm*.12)):elbow,hand,axes);
  }
  if(ride>.5){
    b.tube(rideTop,rideBlade,.028,.035,'#263647',6);
    b.tube(rideBlade,add(rideBlade,add(mul(f,-.28),mul(r,.08))),.06,.05,'#1c3041',6);
    return;
  }
  if(cheer>.2||pump>=0||bang>=0||ft)return;
  if(s.stickBroken){
    // Only the top of a snapped stick is left in the hands.
    const stub=grip(.62);
    b.tube(shaftTop,stub,.028,.033,'#263647',6);
    b.tube(shaftTop,add(shaftTop,mul(norm(sub(shaftEnd,shaftTop)),.20)),.045,.045,trim,6);
    b.tube(stub,add(stub,add(mul(r,.04),[0,-.05,0])),.03,.008,'#c9a66b',4);
    return;
  }
  b.tube(shaftTop,shaftEnd,.028,.035,'#263647',6);
  b.tube(shaftTop,add(shaftTop,mul(norm(sub(shaftEnd,shaftTop)),.20)),.045,.045,trim,6);
  const bladeMid=toward(at(lateral*(.52+lift*.25),.09+lift*1.65,.98+wind*.5-lift*1.30),at(-lateral*.08,.09,.06));
  const bladeTip=toward(at(lateral*(.47+lift*.25),.09+lift*1.65,1.10+wind*.5-lift*1.30),at(-lateral*.2,.09,.12));
  b.tube(shaftEnd,bladeMid,.06,.055,'#1c3041',6);
  b.tube(bladeMid,bladeTip,.055,.045,'#1c3041',6);
}
export function drawGoalie(b,s,time){
  b=actorBatch(b);
  const age=s.saveAge??2,t=clamp(age/.78,0,1);
  const pulse=age<.78?Math.sin(Math.PI*(.22+.78*t))**.7:0;
  const spin=s.saveKind==='Tornado'&&age<.78;
  const sideX=-s.goalDir*(s.saveSide||1);
  const theta=spin?sideX*Math.PI*2*t*t*(3-2*t):0;
  const f=forward(s.yaw+theta),r=right(s.yaw+theta),up=[0,1,0],axes=[r,up,f];
  const at=(x,y,z)=>add(s.pos,add(mul(r,x),add([0,y,0],mul(f,z))));
  const kick=s.saveKind==='Kick'?pulse:0,sweep=s.saveKind==='Swoop'?pulse:0;
  const prep=(s.anticipate||0)*(s.reach||0);
  const k=clamp((s.butterfly||0)+kick+spin*pulse*.6,0,1);
  const drop=k*.38+sweep*.15;
  const lean=sideX*(.86*sweep+.13*prep+.11*kick);
  const bodyUp=norm(add(up,mul(r,lean))),across=norm(sub(r,mul(up,lean)));
  const body=[across,bodyUp,f],center=at(lean*.58,1.15-drop,.03);
  const point=(x,y,z)=>add(center,add(mul(across,x),add(mul(bodyUp,y),mul(f,z))));
  b.disc(s.pos[0],.031,s.pos[2],.72,.72,'#91b9ca',20);
  sweater(b,s,center,body);
  portrait(b,s,point(0,.54,.04),body,time,pulse>.4,.85);
  for(const y of [.34,.40,.46])b.tube(point(-.225,y,.308),point(.225,y,.308),.011,.011,'#ecefea',5);
  for(const x of [-.21,-.07,.07,.21])b.tube(point(x,.32,.305),point(x,.49,.305),.011,.011,'#ede6d9',5);
  let grip;
  for(const side of [-1,1]){
    const strong=side===sideX,raise=strong?kick:0,extension=strong?Math.max(prep,sweep,pulse*.6):0;
    const hip=at(side*.18+lean*.25,.88-drop,0);
    const knee=at(side*(.29+k*.22+raise*.12),.48-drop*.74+raise*.13,.10);
    const foot=at(side*(.30+k*.48+raise*.48+spin*pulse*.25),.13+raise*.28,.10-k*.25);
    b.tube(hip,knee,.17,.155,'#18203b',8);
    b.tube(knee,foot,.15,.13,'#18203b',8);
    const axis=norm(sub(knee,foot)),padAxes=[norm(cross(axis,f)),axis,f];
    const mid=add(mul(add(knee,foot),.5),mul(f,.16));
    b.box(mid,[.32,Math.hypot(...sub(knee,foot))+.19,.19],'#fff6e6',padAxes);
    for(const n of [-.085,.085])b.box(add(add(mid,mul(f,.101)),mul(axis,n)),[.31,.048,.025],kit(s).jersey,padAxes);
    const shoulder=point(side*.36,.19,0);
    const hand=at(side*(.50+extension*.46)+lean*.42,
      (1.05-drop)*(1-extension)+clamp(s.saveHeight||1,.40,1.65)*extension+.14*Math.sin(t*Math.PI*2)*sweep,.31);
    const elbow=add(mul(add(shoulder,hand),.5),add(mul(r,side*.1),[0,-.16,0]));
    armGear(b,s,shoulder,elbow,hand,axes);
    if(side===1){grip=hand;b.box(hand,[.34,.39,.24],'#fffaeb',axes)}
    else b.ellipsoid(hand,[.235,.215,.20],'#fff9e9',10,6,axes);
    b.box(add(hand,mul(f,.205)),[.26,.072,.024],kit(s).jersey,axes);
  }
  const end=at(.78+kick*.23,.09+spin*pulse*.31,.57);
  b.tube(grip,end,.033,.055,'#203456',6);
  b.tube(end,add(end,mul(r,-.5)),.069,.06,'#142235',6);
  if(pulse>0){
    const [x,,z]=s.pos;
    b.ring(x,.052,z,.61+t*1.35,.48+t,.09*(1-t),'#17cffa',30);
    for(let i=0;i<16;i++){
      const a=i*2.4,v=.58+(i%5)*.32;
      const chip=at(Math.cos(a)*v*(.5+t),.06+Math.sin(t*Math.PI)*v*.36,Math.sin(a)*v*.57);
      const q=.052*pulse;
      b.tri(add(chip,[-q,0,0]),add(chip,[q,0,0]),add(chip,[0,q*2,q]),i%2?'#f5ffff':'#38cfff');
    }
    for(let j=0;j<(spin?3:1);j++)for(let i=0;i<13;i++){
      const q=v=>{
        const a=j*2.1-v*sideX*2.3;
        return spin?at(Math.cos(a)*(1.03+j*.15),.28+j*.4+v*.28,Math.sin(a)*1.15):
          at(sideX*(1.36-v*1.65),.16+(kick?.24:.98)*Math.sin((1-v)*1.8),.45+v*.25);
      };
      b.tube(q(i/13),q((i+1)/13),.052*pulse*(1-i/14),.042*pulse*(1-i/14),j===1?'#ffdc64':i%3?'#47dfff':'#efffff',4);
    }
  }
}
export function drawPuck(b,p){
  const [x,y,z]=p.pos;
  b.disc(x,.03,z,.18,.13,'#7ca6b9',12);
  const a=p.angle||0,t=p.tilt||0,axis=[Math.sin(a),0,Math.cos(a)];
  const normal=[axis[0]*Math.sin(t),Math.cos(t),axis[2]*Math.sin(t)];
  const top=add(p.pos,mul(normal,.038));
  b.tube(sub(p.pos,mul(normal,.038)),top,.115,.115,'#172331',12);
  const tangent=norm([axis[0]*Math.cos(t),-Math.sin(t),axis[2]*Math.cos(t)]);
  const across=norm(cross(normal,tangent));
  b.box(add(top,mul(normal,.002)),[.09,.006,.025],'#586773',[tangent,normal,across]);
}
export function drawTargets(b,flash){
  for(const z of [-.83,.83])for(const y of [.43,1.23]){
    const x=RINK.goal-.24;
    b.tube([x-.03,y,z],[x+.02,y,z],.24,.24,flash>0?'#ffdf78':'#e6ad4c',14);
    b.tube([x-.05,y,z],[x-.035,y,z],.13,.13,'#a84a43',12);
    b.tube([x-.065,y,z],[x-.05,y,z],.052,.052,'#f4e8c4',10);
  }
}
export function drawRagdoll(b,s){
  b=actorBatch(b);
  const r=s.ragdoll,j=n=>joint(r,n);
  const {jersey,trim,dark}=kit(s);
  const hip=j('hip'),chest=j('chest'),head=j('head');
  const up=norm(sub(chest,hip)),side=norm(sub(j('rs'),j('ls'))),front=norm(cross(up,side));
  const axes=[norm(cross(front,up)),up,front];
  sweater(b,s,add(hip,mul(up,.278)),axes);
  portrait(b,s,head,axes,0,false,.75);
  b.disc(hip[0],.034,hip[2],.62,.44,'#a0bfd2',16);
  for(const p of ['l','r']){
    armGear(b,s,j(p+'s'),j(p+'e'),j(p+'h'),axes);
    b.tube(j(p+'hip'),j(p+'k'),.17,.14,dark,8);
    if(s.kind==='goalie')b.tube(j(p+'k'),j(p+'f'),.2,.18,'#fff6e6',8);
    else b.tube(j(p+'k'),j(p+'f'),.13,.09,jersey,8);
    const knee=j(p+'k'),foot=j(p+'f');
    b.tube(add(knee,mul(sub(foot,knee),.35)),add(knee,mul(sub(foot,knee),.52)),.13,.13,trim,8);
    b.ellipsoid(foot,[.12,.10,.23],dark,8,5);
  }
  if(s.kind==='goalie')return;
  const hand=j('rh'),shaft=norm(sub(hand,j('re')));
  b.tube(sub(hand,mul(shaft,.55)),add(hand,mul(shaft,s.stickBroken?.15:.8)),.03,.03,'#263647',6);
}
// Circling stars over a dazed skater.
function drawStars(b,head,time){
  for(let i=0;i<3;i++){
    const a=time*4.2+i*2.094,p=add(head,[Math.cos(a)*.34,.42+Math.sin(time*5+i)*.04,Math.sin(a)*.34]);
    b.ellipsoid(p,[.055,.055,.055],'#ffd447',6,4);
    b.ellipsoid(add(p,[0,.002,0]),[.085,.018,.018],'#fff3a1',4,3);
  }
}
// Loose gear and stick pieces on the ice.
export function drawProp(b,q){
  b=actorBatch(b,.75);
  const f=forward(q.yaw),r=right(q.yaw),roll=q.roll||0;
  const up=norm(add(mul([0,1,0],Math.cos(roll)),mul(r,Math.sin(roll)))),side=norm(cross(up,f));
  const axes=[side,up,f],p=q.pos;
  const k=['#1554da','#ec3827'][q.team||0];
  if(q.kind==='helmet'){
    b.ellipsoid(add(p,mul(up,.08)),[.17,.13,.2],k,10,6,axes);
    b.box(add(p,add(mul(up,.06),mul(f,.17))),[.22,.05,.03],'#d9e3e8',axes);
  }else if(q.kind==='mask'){
    b.ellipsoid(add(p,mul(up,.1)),[.16,.17,.16],'#f4f1e6',10,6,axes);
    for(const x of [-.06,0,.06])b.tube(add(p,add(mul(f,.15),add(mul(side,x),mul(up,.03)))),add(p,add(mul(f,.15),add(mul(side,x),mul(up,.18)))),.01,.01,'#3b4652',4);
  }else if(q.kind==='mitt'){
    // A skater's dropped glove, in team colors with a tan palm.
    b.ellipsoid(add(p,mul(up,.07)),[.12,.07,.15],k,8,5,axes);
    b.box(add(p,add(mul(up,.05),mul(f,-.13))),[.15,.07,.08],'#20303e',axes);
    b.ellipsoid(add(p,add(mul(up,.1),mul(f,.03))),[.08,.025,.09],'#c9a66b',6,4,axes);
  }else if(q.kind==='glove'){
    b.ellipsoid(add(p,mul(up,.08)),[.2,.09,.17],'#fff9e9',10,6,axes);
    b.box(add(p,add(mul(up,.08),mul(f,-.12))),[.2,.08,.08],k,axes);
  }else if(q.kind==='blocker'){
    b.box(add(p,mul(up,.05)),[.32,.07,.38],'#fffaeb',axes);
    b.box(add(p,add(mul(up,.09),mul(f,.12))),[.26,.03,.06],k,axes);
  }else if(q.kind==='gstick'){
    b.tube(add(p,mul(f,-.75)),add(p,mul(f,.45)),.03,.04,'#203456',6);
    b.tube(add(p,mul(f,.45)),add(p,add(mul(f,.55),mul(side,-.45))),.065,.055,'#142235',6);
  }else if(q.kind==='blade'){
    b.tube(add(p,mul(f,-.35)),add(p,mul(f,.12)),.03,.03,'#263647',6);
    b.tube(add(p,mul(f,.12)),add(p,add(mul(f,.18),mul(side,.24))),.055,.045,'#1c3041',6);
  }else{
    b.tube(add(p,mul(f,-.5)),add(p,mul(f,.4)),.028,.032,'#263647',6);
    b.tube(add(p,mul(f,.4)),add(p,add(mul(f,.43),mul(up,.03))),.03,.008,'#c9a66b',4);
  }
}

