import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Simulation,DT} from './simulation.js';
import {tryCheck,updatePucks} from './puck.js';
import {resolveContacts} from './ragdoll.js';
import {advanceMatch} from './match.js';
import {RINK,STRAIGHT,BENCH_SIDE,constrainPoint} from './rink.js';
import {BOX_SIDE} from './penalties.js';
import {ARENAS,arenaById} from './arenas.js';
import {POND,edgeDistance,bankFoot,bankHeight,bankPeak,snowDepth,logAt,pondPuckDrag,pondBounce} from './pond.js';
import {buildPond,shore} from './pondscene.js';
import {buildScene,buildBackyard} from './backyard.js';
import {canDraw} from './arena.js';
import {captureState,restoreState} from './prediction.js';
import {highlightFor} from './replay.js';
import {LAUNCHES} from './heat.js';
import {zamboniFor,cleanShare} from './zamboni.js';
import {chaosOvertime} from './overtime.js';

const run=(sim,seconds,fn)=>{for(let i=0;i<Math.round(seconds/DT);i++){sim.step(DT,{});if(fn&&fn())return true}return false};
const finite=b=>{for(let i=0;i<b.used;i++)if(!Number.isFinite(b.buffer[i]))return false;return true};
// The player drives one opponent toward the side of the rink, as in arenas.test.js.
function lineUp(sim,{x=0,z=RINK.halfWidth-1.5,toward=1,speed=12}={}){
  const p=sim.player,opp=sim.bots.find(b=>b.team===1);
  sim.bots=[opp];
  p.pos=[x,0,z-toward];p.vel=[0,0,toward*speed];p.yaw=toward>0?0:Math.PI;
  opp.pos=[x,0,z];opp.vel=[0,0,0];opp.yaw=toward>0?Math.PI:0;
  sim.pucks=[{pos:[x+5,.1,0],vel:[0,0,0],owner:null,lock:1,life:0}];
  p.checkCooldown=p.recovery=opp.recovery=0;
  assert.equal(tryCheck(sim,p,1),true);
  return {p,opp};
}
// A loose puck fired straight at the side of the rink; returns how fast it comes back.
function fire(arena,x,side,speed=20){
  const sim=new Simulation(arena);sim.bots=[];sim.player.pos=[0,0,-side*5];
  const p={pos:[x,.1,side*(RINK.halfWidth-3)],vel:[0,0,side*speed],owner:null,lock:1,life:0};sim.pucks=[p];
  let back=0,deepest=0;
  for(let i=0;i<Math.round(2/DT);i++){
    updatePucks(sim,DT);back=Math.max(back,-p.vel[2]*side);
    deepest=Math.max(deepest,p.pos[2]*side);
  }
  return {back,deepest,p};
}
// A skater gliding straight at the side; returns the speed at the edge and the rebound.
function glide(arena,x=-16,speed=10){
  const sim=new Simulation(arena),s={pos:[x,0,RINK.halfWidth-3],vel:[0,0,speed]};
  let atEdge=null,back=0;
  for(let i=0;i<Math.round(2/DT);i++){
    const before=s.vel[2];s.pos=s.pos.map((a,k)=>a+s.vel[k]*DT);const z=s.pos[2];
    sim.bound(s);
    if(atEdge===null&&s.pos[2]<z-1e-9)atEdge=before;
    back=Math.max(back,-s.vel[2]);
  }
  return {atEdge,back,s};
}

test('the frozen pond is the third arena: no boards, no glass and no Harbor Park extras',()=>{
  const pond=ARENAS.pond;
  assert.equal(pond.name,'Frozen pond');assert.equal(pond.edge,'snow');
  for(const k of ['glass','concourse','jumbotron','crowd'])assert.equal(pond[k],false,k);
  assert.equal(ARENAS.backyard.edge,'boards');assert.equal(ARENAS.harbor.edge,'boards');
  const sim=new Simulation('pond');assert.equal(sim.arena.id,'pond');
  assert.equal(new Simulation().setArena('pond').id,'pond');
  assert.equal(arenaById('pond'),pond);
});
test('the menu offers the pond and no longer says it is coming soon',()=>{
  const html=readFileSync(new URL('./index.html',import.meta.url),'utf8');
  const btn=/<button id="arena-pond-btn"[^>]*>/.exec(html)[0];
  assert.ok(!/disabled/.test(btn),'the pond button is enabled');
  assert.ok(!/Coming soon/i.test(html));
});
test('the snowbank has natural edges: its inner foot wanders along the rink, shallower behind the nets',()=>{
  const sides=[],runs=[];
  for(const s of [-1,1]){
    let prev=null;
    for(let x=-STRAIGHT;x<=STRAIGHT;x+=.25){
      if(logAt(x,s*RINK.halfWidth)){prev=null;continue}
      const f=bankFoot(x,s*(RINK.halfWidth-.05));sides.push(f);
      // It changes smoothly: no steps between neighbors 25 cm apart.
      if(prev!==null)runs.push(Math.abs(f-prev));prev=f;
    }
  }
  const lo=Math.min(...sides),hi=Math.max(...sides);
  assert.ok(lo>=POND.footMin-1e-9&&hi<=POND.footMax+1e-9,lo+' to '+hi);
  assert.ok(hi-lo>.45,'the foot wanders by '+(hi-lo).toFixed(2)+' m');
  assert.ok(new Set(sides.map(f=>f.toFixed(2))).size>25,'not a straight line');
  assert.ok(Math.max(...runs)<.12,'largest step '+Math.max(...runs).toFixed(3));
  // Behind each net the bank stays shallow, so the lane behind the net stays open.
  for(let z=-1.2;z<=1.2;z+=.3)for(const end of [-1,1]){
    const foot=bankFoot(end*(RINK.halfLength-.05),z);
    assert.ok(foot<.6,'behind the net: '+foot.toFixed(2));
    assert.ok(RINK.halfLength-foot-(RINK.goal+1.05)>1.8,'skating lane behind the net');
  }
  const heights=[];for(let x=-STRAIGHT;x<=STRAIGHT;x+=.5)heights.push(bankPeak(x,RINK.halfWidth));
  assert.ok(Math.max(...heights)-Math.min(...heights)>.2,'the bank is lumpy');
});
test('the bank rises from its foot, peaks past the rink line and flattens out into the snow',()=>{
  for(const x of [-16,-9.5,0,14]){
    const z=BOX_SIDE*RINK.halfWidth,foot=bankFoot(x,z-BOX_SIDE*.05);
    if(!foot)continue;
    assert.equal(bankHeight(x,BOX_SIDE*(RINK.halfWidth-foot-.05)),0,'clear ice inside the foot');
    assert.ok(bankHeight(x,z)>.2,'snow at the rink line');
    assert.ok(bankHeight(x,BOX_SIDE*(RINK.halfWidth+.8))>bankHeight(x,BOX_SIDE*(RINK.halfWidth-foot*.5)),'higher past the line');
    assert.equal(bankHeight(x,BOX_SIDE*(RINK.halfWidth+POND.outer+.1)),0,'flat beyond the bank');
  }
  assert.equal(bankHeight(0,0),0);assert.equal(snowDepth(0,0).depth,0);
  // Edge distance: positive on the ice, zero on the line, negative outside, in the corners too.
  assert.ok(Math.abs(edgeDistance(0,RINK.halfWidth).d)<1e-9);
  assert.ok(Math.abs(edgeDistance(RINK.halfLength,0).d)<1e-9);
  const c=RINK.halfLength-RINK.corner+RINK.corner*Math.SQRT1_2,cz=RINK.halfWidth-RINK.corner+RINK.corner*Math.SQRT1_2;
  assert.ok(Math.abs(edgeDistance(c,cz).d)<1e-9);
  assert.ok(Math.abs(edgeDistance(c,cz).n[0]-Math.SQRT1_2)<1e-9);
  assert.ok(edgeDistance(0,0).d>12&&edgeDistance(0,RINK.halfWidth+1).d<0);
});
test('the benches and sin bins have a log for an edge instead of snow',()=>{
  const bench=[-7,0,BENCH_SIDE*(RINK.halfWidth-.1)],bin=[-4.2,0,BOX_SIDE*(RINK.halfWidth-.1)];
  for(const [x,,z] of [bench,bin]){
    assert.ok(logAt(x,z));assert.equal(bankFoot(x,z),0);assert.equal(bankHeight(x,z),0);
    assert.equal(snowDepth(x,z).log,true);assert.equal(pondBounce([x,.1,z]),POND.logBounce);
  }
  assert.equal(pondBounce([-16,.1,RINK.halfWidth-.1]),POND.snowBounce);
  assert.ok(POND.snowBounce<POND.logBounce&&POND.logBounce<1.78,'snow, then logs, then boards');
});
test('a puck fired into the snowbank dies in the snow and slides back out, where boards would fire it back',()=>{
  const boards=fire('backyard',-16,1),pond=fire('pond',-16,1);
  assert.ok(boards.back>12,'the boards send it back at '+boards.back.toFixed(1));
  assert.ok(pond.back<1.5,'the snow sends it back at '+pond.back.toFixed(2));
  assert.ok(pond.deepest<=RINK.halfWidth-.12+1e-6,'never through the bank');
  // A couple of seconds later the puck has slid back down the slope onto clear ice.
  const p=pond.p;assert.equal(snowDepth(p.pos[0],p.pos[2]).depth,0);
  assert.ok(Math.hypot(p.vel[0],p.vel[2])<1,'and come to rest');
  // Sliding through the snow it never hops.
  assert.ok(Math.abs(p.pos[1]-.1)<1e-9);
});
test('a puck off a log comes back livelier than off snow, softer than off boards',()=>{
  const log=fire('pond',-7,BENCH_SIDE),boards=fire('backyard',-7,BENCH_SIDE),snow=fire('pond',-16,1);
  assert.ok(log.back>5*snow.back&&log.back>5,'log: '+log.back.toFixed(1));
  assert.ok(log.back<boards.back*.75,'boards: '+boards.back.toFixed(1));
});
test('a puck in the air flies over the snow; only one sliding through it slows down',()=>{
  const low={pos:[-16,.1,RINK.halfWidth-.1],vel:[0,0,10]},high={pos:[-16,2.5,RINK.halfWidth-.1],vel:[0,0,10]};
  assert.ok(pondPuckDrag(low,DT)>0&&low.vel[2]<10);
  assert.equal(pondPuckDrag(high,DT),0);assert.equal(high.vel[2],10);
  const clear={pos:[0,.1,0],vel:[0,0,10]};assert.equal(pondPuckDrag(clear,DT),0);
});
test('a skater who glides into the bank wades in slower and barely rebounds',()=>{
  const boards=glide('backyard'),pond=glide('pond');
  assert.equal(boards.atEdge,10,'nothing slows a skater before the boards');
  assert.ok(pond.atEdge<8,'the snow slows the skater to '+pond.atEdge.toFixed(2));
  assert.ok(pond.back<boards.back*.6,'rebound '+pond.back.toFixed(2)+' vs '+boards.back.toFixed(2));
  assert.ok(pond.s.pos[2]<=RINK.halfWidth-RINK.boardInset+1e-9);
  // Skating in the snow is slower: a skater holding the stick down the bank lags one on clear ice.
  const sim=new Simulation('pond');sim.bots=[];sim.pucks=[];
  const s=sim.player;s.pos=[-20,0,RINK.halfWidth-.6];s.vel=[0,0,0];s.yaw=Math.PI/2;
  for(let i=0;i<Math.round(2/DT);i++)sim.step(DT,{move:[1,0,0],viewYaw:Math.PI/2});
  const inSnow=s.pos[0]+20;
  const free=new Simulation('pond');free.bots=[];free.pucks=[];
  const t=free.player;t.pos=[-20,0,0];t.vel=[0,0,0];t.yaw=Math.PI/2;
  for(let i=0;i<Math.round(2/DT);i++)free.step(DT,{move:[1,0,0],viewYaw:Math.PI/2});
  assert.ok(inSnow<(t.pos[0]+20)*.85,'snow '+inSnow.toFixed(1)+' m, clear ice '+(t.pos[0]+20).toFixed(1)+' m');
});
test('a big hit at the side of the pond buries the skater in the snowbank, and play goes on',()=>{
  const sim=new Simulation('pond');sim.startMatch();advanceMatch(sim,2);
  const m=sim.match;assert.equal(m.phase,'play');
  const {opp}=lineUp(sim,{x:-16});
  resolveContacts(sim,DT);
  assert.equal(sim.chaos.glass.length,0);assert.equal(sim.shatters.length,0);
  assert.equal(opp.ragdoll?.escape?.kind,'drift');
  assert.ok(sim.feed.some(e=>e.type==='drift'&&e.who===opp.id));
  assert.equal(sim.lastEvent,'Buried in the snowbank!');
  assert.equal(m.stop,null,'no whistle');
  let rested=false,peak=0;
  assert.ok(run(sim,9,()=>{
    peak=Math.max(peak,opp.pos[2]);
    if(opp.outside&&!rested){rested=true;assert.ok(opp.pos[1]>.15,'on top of the snow');assert.equal(opp.pos[1],bankHeight(opp.pos[0],opp.pos[2]))}
    return rested&&!opp.outside&&!opp.ragdoll;
  }),'climbs back out');
  assert.ok(peak>RINK.halfWidth,'into the bank, past the rink line');
  assert.ok(peak<RINK.halfWidth+POND.outer,'buried in it, not thrown over it');
  assert.ok(Math.abs(opp.pos[2])<RINK.halfWidth);assert.equal(opp.pos[1],0);
  assert.equal(m.phase,'play');
  // It counts as a launch for the heat meter and rivalries, and replays in the inset.
  assert.ok(LAUNCHES.includes('drift'));
  const h=highlightFor({type:'drift',who:'SHAW'});
  assert.equal(h.label,'BURIED IN THE BANK');assert.ok(!h.full);
});
test('at the pond\'s sin bins a big hit tumbles the skater over the log onto the stumps',()=>{
  const sim=new Simulation('pond');
  const {opp}=lineUp(sim,{x:-4.2,z:BOX_SIDE*(RINK.halfWidth-1.5),toward:BOX_SIDE});
  resolveContacts(sim,DT);
  assert.equal(opp.ragdoll?.escape?.kind,'bench');
  assert.ok(sim.feed.some(e=>e.type==='sinbin'&&e.who===opp.id));
  assert.ok(run(sim,8,()=>!opp.outside&&!opp.ragdoll&&Math.abs(opp.pos[2])<RINK.halfWidth),'back on the ice');
});
test('the Zamboni comes out at the pond and clears the ice on time',()=>{
  const sim=new Simulation('pond');sim.startMatch();advanceMatch(sim,2);advanceMatch(sim,180);
  assert.equal(sim.match.phase,'intermission');
  const z=zamboniFor(sim);assert.ok(z);
  for(const s of [...sim.skaters,...sim.goalies])assert.ok(s.pos[2]<-RINK.halfWidth,s.id+' off the ice');
  run(sim,5.1);
  assert.ok(cleanShare(z)>.25,'cleaned '+cleanShare(z));
  assert.equal(sim.match.phase,'faceoff');assert.equal(sim.zamboni,null);
  assert.ok(sim.skaters.every(s=>Math.abs(s.pos[2])<RINK.halfWidth),'everyone is back for the faceoff');
});
test('chaos overtime drops extra pucks at the pond, and the snow keeps every one in',()=>{
  const sim=new Simulation('pond');sim.startMatch();
  Object.assign(sim.match,{phase:'play',period:4,clock:60,timer:0});
  assert.ok(chaosOvertime(sim));
  let most=1,inside=true;
  run(sim,40,()=>{
    if(sim.match.phase!=='play')return true;
    most=Math.max(most,sim.pucks.length);
    for(const p of sim.pucks)if(!p.owner&&edgeDistance(p.pos[0],p.pos[2]).d<.12-1e-6)inside=false;
  });
  assert.ok(most>1,'extra pucks dropped');assert.ok(inside,'no loose puck past the bank');
});
test('a pond match plays on with loose pucks never stuck in the snow',()=>{
  const sim=new Simulation('pond');sim.startMatch();sim.spectating=true;
  let stuck=0,longest=0;
  run(sim,90,()=>{
    for(const p of sim.pucks){
      assert.ok(p.pos.every(Number.isFinite));
      const slow=Math.hypot(p.vel[0],p.vel[2])<.3;
      if(!p.owner&&slow&&snowDepth(p.pos[0],p.pos[2]).depth>0){stuck+=DT;longest=Math.max(longest,stuck)}else stuck=0;
    }
    for(const s of [...sim.skaters,...sim.goalies])assert.ok(s.pos.every(Number.isFinite),s.id);
  });
  assert.ok(longest<2,'a puck sat in the snow for '+longest.toFixed(2)+' s');
});
test('the pond draws finite geometry: a lake, a lumpy bank, no glass, and its own signs',()=>{
  const p=buildPond();
  assert.ok(p.solid.used>0&&finite(p.solid));
  assert.equal(p.glass.used,0);assert.equal(p.nets.length,2);assert.ok(p.cones.used>0);
  assert.equal(buildScene('pond').solid.used,p.solid.used);
  assert.notEqual(p.solid.used,buildBackyard().solid.used);
  for(const txt of ['POND HOCKEY','BISCUIT BRAWL','SIN BIN','HARBOR','EMBER'])assert.ok(canDraw(txt),txt);
  // The lake's shore stays well outside the rink, its banks and the benches.
  for(let i=0;i<64;i++){const s=shore(i/64*Math.PI*2);assert.ok(Math.abs(s.x)>RINK.halfLength+6||Math.abs(s.z)>RINK.halfWidth+6)}
});
test('a snapshot carries the pond',()=>{
  const sim=new Simulation('pond'),copy=new Simulation();
  restoreState(copy,captureState(sim));assert.equal(copy.arena.id,'pond');
});
test('the boards are unchanged in the other arenas',()=>{
  // Same puck, same shot: Harbor Park and the backyard rink still bounce off the boards.
  assert.ok(Math.abs(fire('harbor',-16,1).back-fire('backyard',-16,1).back)<1e-9);
  const p=[0,0,RINK.halfWidth+1],v=[0,0,5];constrainPoint(p,v,.28,.16);assert.ok(v[2]<0);
});
