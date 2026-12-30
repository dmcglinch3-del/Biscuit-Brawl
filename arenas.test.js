import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation,DT} from './simulation.js';
import {tryCheck} from './puck.js';
import {resolveContacts} from './ragdoll.js';
import {advanceMatch} from './match.js';
import {RINK,benchAt,snowTop,escapeBound,SNOW_PEAK,SNOW_HEIGHT,BENCH_SIDE,SIN_BINS,sinBinAt} from './rink.js';
import {panelAt} from './hits.js';
import {boxSeat,BOX_SIDE,BOXES} from './penalties.js';
import {captureState,restoreState} from './prediction.js';
import {readFileSync} from 'node:fs';
import {declaredNames} from './build.js';
import {ARENAS,ARENA_ORDER,COMING_SOON,DEFAULT_ARENA,arenaById,chooseArena} from './arenas.js';
import {buildBackyard,buildScene} from './backyard.js';
import {buildArena,canDraw} from './arena.js';
import {highlightFor} from './replay.js';

// Same setup as hits.test.js: the player drives one opponent into the boards.
function lineUp(sim,{x=0,z=RINK.halfWidth-1.5,toward=1,speed=12,check=true}={}){
  const p=sim.player,opp=sim.bots.find(b=>b.team===1);
  sim.bots=[opp];
  p.pos=[x,0,z-toward];p.vel=[0,0,toward*speed];p.yaw=toward>0?0:Math.PI;
  opp.pos=[x,0,z];opp.vel=[0,0,0];opp.yaw=toward>0?Math.PI:0;
  sim.pucks=[{pos:[x+5,.1,0],vel:[0,0,0],owner:null,lock:1,life:0}];
  p.checkCooldown=p.recovery=opp.recovery=0;
  if(check)assert.equal(tryCheck(sim,p,1),true);
  return {p,opp};
}
const run=(sim,seconds,fn)=>{for(let i=0;i<Math.round(seconds/DT);i++){sim.step(DT,{});if(fn&&fn())return true}return false};
const finite=b=>{for(let i=0;i<b.used;i++)if(!Number.isFinite(b.buffer[i]))return false;return true};

test('the backyard rink is the default arena, with Harbor Park and the frozen pond picked from the menu',()=>{
  assert.equal(DEFAULT_ARENA,'backyard');
  assert.deepEqual(ARENA_ORDER,['backyard','harbor','pond']);
  assert.deepEqual(COMING_SOON,[],'nothing is left to come');
  assert.equal(new Simulation().arena.id,'backyard');
  assert.equal(new Simulation('harbor').arena.id,'harbor');
  assert.equal(arenaById('nowhere').id,'backyard');
  // Harbor-only features are switched off in the backyard.
  const b=ARENAS.backyard,h=ARENAS.harbor;
  for(const k of ['glass','concourse','jumbotron','crowd'])assert.equal(b[k],false,k);
  for(const k of ['glass','concourse','jumbotron','crowd'])assert.equal(h[k],true,k);
});
test('the address picks the arena first, then the saved pick, then the default',()=>{
  assert.equal(chooseArena(),'backyard');
  assert.equal(chooseArena({stored:'harbor'}),'harbor');
  assert.equal(chooseArena({search:'?arena=harbor',stored:'backyard'}),'harbor');
  assert.equal(chooseArena({search:'?touch=1&arena=BACKYARD',stored:'harbor'}),'backyard');
  assert.equal(chooseArena({search:'?arena=pond',stored:'harbor'}),'pond');
  assert.equal(chooseArena({stored:'pond'}),'pond');
  assert.equal(chooseArena({search:'?arena=moon',stored:'nonsense'}),'backyard');
  // Names every object has are not arenas.
  assert.equal(chooseArena({search:'?arena=constructor',stored:'toString'}),'backyard');
  assert.equal(chooseArena({stored:'__proto__'}),'backyard');
  assert.equal(arenaById('constructor').id,'backyard');
});
test('switching arenas clears broken glass',()=>{
  const sim=new Simulation('harbor');lineUp(sim,{x:-16});resolveContacts(sim,DT);
  assert.equal(sim.chaos.glass.length,1);
  assert.equal(sim.setArena('backyard').id,'backyard');
  assert.equal(sim.chaos.glass.length,0);
});
test('in the backyard a big hit at the side boards sends the skater into the snowbank, not through glass',()=>{
  const sim=new Simulation();const {opp}=lineUp(sim,{x:-16});
  resolveContacts(sim,DT);
  assert.equal(sim.chaos.glass.length,0,'no glass to break');
  assert.equal(sim.shatters.length,0);
  assert.equal(opp.ragdoll?.escape?.kind,'snowbank');
  assert.ok(sim.feed.some(e=>e.type==='snowbank'&&e.who===opp.id));
  assert.equal(sim.lastEvent,'Into the snowbank!');
  let peak=0,outside=false;
  assert.ok(run(sim,8,()=>{
    peak=Math.max(peak,Math.abs(opp.pos[2]));
    if(opp.outside){outside=true;assert.ok(opp.pos[1]>=0)}
    return outside&&!opp.outside&&!opp.ragdoll;
  }),'the skater climbs back on');
  assert.ok(peak>RINK.halfWidth+.8,'over the boards');
  assert.ok(Math.abs(opp.pos[2])<RINK.halfWidth);assert.equal(opp.pos[1],0);
});
test('the skater comes to rest on top of the snow before climbing back',()=>{
  const sim=new Simulation();const {opp}=lineUp(sim,{x:14});
  resolveContacts(sim,DT);
  assert.ok(run(sim,4,()=>!!opp.outside));
  assert.ok(opp.pos[1]>.2,'standing on the bank, not inside it');
  assert.equal(opp.pos[1],snowTop(opp.pos[0],opp.pos[2]));
});
test('a snowbank hit in a match lets play go on',()=>{
  const sim=new Simulation();sim.startMatch();advanceMatch(sim,2);
  const m=sim.match;assert.equal(m.phase,'play');
  const {opp}=lineUp(sim,{x:14});
  resolveContacts(sim,DT);
  assert.equal(opp.ragdoll?.escape?.kind,'snowbank');
  assert.equal(m.stop,null,'no whistle');
  run(sim,3);
  assert.equal(m.phase,'play');
  assert.ok(run(sim,6,()=>!opp.outside&&!opp.ragdoll),'back on the ice during play');
});
test('benches still launch skaters in the backyard',()=>{
  const sim=new Simulation();
  const x=-7,z=-(RINK.halfWidth-1.5);
  const {opp}=lineUp(sim,{x,z,toward:-1,speed:9,check:false});
  resolveContacts(sim,DT);
  assert.equal(opp.ragdoll?.escape?.kind,'bench');
});
test('the snowbanks leave the benches and sin bins clear, and a body lands on top of the snow',()=>{
  assert.ok(Math.abs(snowTop(-16,SNOW_PEAK)-SNOW_HEIGHT)<1e-9);
  assert.equal(snowTop(-16,RINK.halfWidth-1),0,'no snow on the ice');
  assert.equal(snowTop(-7,BENCH_SIDE*SNOW_PEAK),0,'benches');assert.ok(benchAt(-7,BENCH_SIDE));
  for(const team of [0,1]){const s=boxSeat(team);assert.equal(snowTop(s[0],s[2]),0,'sin bin seats')}
  assert.ok(snowTop(-16,BOX_SIDE*SNOW_PEAK)>0&&snowTop(16,BENCH_SIDE*SNOW_PEAK)>0);
  const p=[-16,0,SNOW_PEAK],v=[0,0,0];
  escapeBound(p,v,.2,{kind:'snowbank',side:1,limit:SNOW_PEAK+1});
  assert.ok(Math.abs(p[1]-(SNOW_HEIGHT+.2))<1e-9);
  // Every spot a hit can launch from has snow behind it, or a bench or sin bin.
  for(let x=-21;x<=21;x+=.5)for(const side of [-1,1]){
    if(panelAt(x,side*(RINK.halfWidth-.5))<0)continue;
    assert.ok(Number.isFinite(snowTop(x,side*SNOW_PEAK)));
  }
});
test('the backyard draws finite geometry with no glass, and Harbor Park keeps its plaza',()=>{
  const y=buildBackyard();
  assert.ok(y.solid.used>0&&finite(y.solid));
  assert.equal(y.glass.used,0,'no glass around the backyard boards');
  assert.equal(y.nets.length,2);assert.ok(y.cones.used>0);
  const h=buildScene('harbor'),bare=buildArena();
  assert.ok(h.glass.used>0);
  assert.ok(h.solid.used>bare.solid.used,'the plaza is added to Harbor Park');
  assert.equal(buildScene('backyard').solid.used,y.solid.used);
  assert.ok(y.solid.used<h.solid.used,'the backyard is lighter to draw than Harbor Park');
  for(const txt of ['HOME ICE','SIN BIN','BISCUIT BRAWL','HARBOR','EMBER'])assert.ok(canDraw(txt),txt);
});
test('a snowbank launch replays in the inset while play goes on',()=>{
  const h=highlightFor({type:'snowbank',who:'SHAW'});
  assert.equal(h.label,'SNOWBANKED');assert.ok(!h.full);assert.equal(h.subject,'SHAW');
  assert.equal(h.kind,'glass','the glass-launch clip and framing');
  const bin=highlightFor({type:'sinbin',who:'PARK'});
  assert.equal(bin.kind,'hit');assert.equal(bin.label,'INTO THE SIN BIN');assert.ok(!bin.full);
});

test('in front of a sin bin, a big hit lands the skater in the lawn chairs instead of a snowbank',()=>{
  assert.deepEqual(SIN_BINS,BOXES.map(b=>({x0:b.x0,x1:b.x1})),'the snow gaps match the penalty boxes');
  const sim=new Simulation(),x=-4.2;
  assert.ok(sinBinAt(x,BOX_SIDE*RINK.halfWidth));
  const {opp}=lineUp(sim,{x,z:BOX_SIDE*(RINK.halfWidth-1.5),toward:BOX_SIDE});
  resolveContacts(sim,DT);
  assert.equal(opp.ragdoll?.escape?.kind,'bench');
  assert.ok(sim.feed.some(e=>e.type==='sinbin'&&e.who===opp.id));
  assert.equal(sim.lastEvent,'Into the sin bin!');
  assert.ok(run(sim,8,()=>!opp.outside&&!opp.ragdoll&&Math.abs(opp.pos[2])<RINK.halfWidth),'climbs back on');
  // Between the two sin bins there is snow again.
  assert.ok(snowTop(0,BOX_SIDE*SNOW_PEAK)>0);
});
test('a snapshot carries its arena',()=>{
  const sim=new Simulation('harbor'),state=captureState(sim);
  assert.equal(state.arena,'harbor');
  const copy=new Simulation();restoreState(copy,state);
  assert.equal(copy.arena.id,'harbor');
  delete state.arena;const other=new Simulation();restoreState(other,state);
  assert.equal(other.arena.id,'backyard','an older snapshot keeps the receiver\'s arena');
});
test('the standalone bundle exports every name in a multi-name export',()=>{
  assert.deepEqual(declaredNames('export const A=1,B={x:1,y:[2,3]},C=f(4,5);\nlet z=1,',13),['A','B','C']);
  assert.deepEqual(declaredNames("const S='a,b',T=`c,d`;",6),['S','T']);
  const html=readFileSync(new URL('./BiscuitBrawl.html',import.meta.url),'utf8');
  const exportsOf=name=>new Set(html.split(JSON.stringify(name)+':function(requireModule){')[1].match(/return \{([A-Za-z_$,]*)\};\n\}/)[1].split(','));
  const rink=exportsOf('rink.js');
  for(const k of ['SNOW_PEAK','SNOW_HALF','SNOW_HEIGHT','BENCH_SEAT','STAND_ROW','SIN_BINS'])assert.ok(rink.has(k),k);
  assert.ok(exportsOf('hits.js').has('PANEL_WIDTH'));
});
