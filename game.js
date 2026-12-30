import {Batch,add,sub,mul,forward,right,clamp,angleDelta,perspective,lookAt,matmul,project} from './geometry.js';
import {buildArena,buildGlass,drawLooseNet,stations,drawCrowdMotion} from './arena.js';
import {drawSkater,drawGoalie,drawPuck,drawTargets,drawRagdoll,drawProp} from './actors.js';
import {benchTarget,benchFor,netOff,panelX,injuryLoad,dazed} from './hits.js';
import {selectPassTarget} from './puck.js';
import {RINK} from './rink.js';
import {Simulation,DT} from './simulation.js';
import {Renderer} from './renderer.js';
import {updateCamera} from './camera.js';
import {RinkAudio} from './audio.js';
import {IceEffects} from './effects.js';
import {FanClub,fanItems} from './fans.js';
import {makeFan,moveFan,nearestStall,fanCamera,drawFans,stalls,floorAt} from './concourse.js';
import {buildScene} from './backyard.js';
import {ARENA_ORDER,ARENA_KEY,arenaById,chooseArena} from './arenas.js';
import {createTouchControls} from './touch.js';
import {jumbotronScreens,screenInView,insetSpot} from './screens.js';
import {ReplayRecorder,Jumbotron,planReplay,sampleClip,replayTime,playbackRate,replayCamera,highlightFor} from './replay.js';
import {CELEBRATIONS,signatureFor,nextCelebration,celebrationName,celebrationPose,celebrationCamera} from './celebrations.js';
import {fightPrompt} from './fights.js';
import {BOXES,BOX_SIDE,boxTime,takesDraw,faceoffCenter} from './penalties.js';
import {belowBanners,insetAllowed,fightKeys,drawKicker} from './hud.js';
import {zamboniFor,canDrive,driving,cleanShare,driveTimeLeft,zamboniCamera,drawZamboni,drawIceWear} from './zamboni.js';
import {drawHeatFlair,drawPuckFire,heatState} from './heat.js';
import {rivalryLevel,RIVAL} from './rivalries.js';
import {chaosOvertime} from './overtime.js';

const $=id=>document.getElementById(id),canvas=$('game');
// Phase 7: the arena to open in. The backyard rink unless ?arena= or a saved pick says otherwise.
let savedArena=null;try{savedArena=localStorage.getItem(ARENA_KEY)}catch{}
const sim=new Simulation(chooseArena({search:typeof location!=='undefined'?location.search:'',stored:savedArena}));
// Only Harbor Park has a concourse to walk; elsewhere fan view is the broadcast camera.
const walkable=()=>sim.arena.concourse;
const fanViewName=()=>walkable()?'Fan view':'TV view';
const audio=new RinkAudio();
const effects=new IceEffects();
let fanSaved={};try{fanSaved=JSON.parse(localStorage.getItem('rinkside-fans')||'{}')}catch{}
const fans=new FanClub(fanSaved);
const fan=makeFan();
let phonePhase=null,fanView=false,shopOpen=false,pokeClick=false,page='live',pick=null,selected='squid',coinTime=0;
function saveFans(){
  try{localStorage.setItem('rinkside-fans',JSON.stringify(fans.save()))}catch{}
  $('fan-balance').textContent=fans.balance;$('wallet-balance').textContent=fans.balance;
}
function showCoins(){
  saveFans();
  const entry=fans.ledger[0];
  $('coin-pop').textContent=(entry.n>0?'+':'')+entry.n+' COINS  /  '+entry.why;
  $('coin-pop').classList.remove('hidden');coinTime=2.6;
  if(shopOpen){if(page==='coins'||page==='stand')renderShop();$('phone-note').textContent=$('coin-pop').textContent}
}
function setFanView(on){
  fanView=sim.spectating=on;clearInput();fan.tv=false;
  if(on){
    if(document.pointerLockElement)document.exitPointerLock();
    Object.assign(fan,makeFan());
    if(!walkable()){fan.tv=true;fan.cam=[...(sim.pucks[0]?.pos||[0,0,0])]}
  }else{
    cameraState.focus=null;cameraState.lookYaw=cameraState.yaw=camYaw=sim.player.yaw;
    cameraState.reverse=0;pitch=0;
  }
  $('fan-view-btn').textContent=on?'Skater view':fanViewName();
  $('look-btn').classList.toggle('hidden',on);
  $('fan-banner').classList.toggle('hidden',!on);
  $('poke-btn').classList.toggle('hidden',on);
  touch.setFanView(on);
  if(on)$('toast').classList.remove('show');else toast('Skater view');
}
function toggleTV(){
  if(!walkable()){
    // No concourse here: the broadcast is all there is to watch from.
    if(fanView)toast('Walk the stands at Harbor Park');else setFanView(true);
    return;
  }
  if(!fanView)setFanView(true);
  fan.tv=!fan.tv;
  if(fan.tv)fan.cam=[...(sim.pucks[0]?.pos||[0,0,0])];
  clearInput();
}
function useItem(id){
  const item=fanItems.find(i=>i.id===id);
  if(!item||!fans.inventory[id])return false;
  if(item.kind==='throw'&&(!fanView||!walkable()))return false;
  const target=sim.pucks[0];
  const lead=target?add(target.pos,mul(target.vel,.55)):[0,0,0];
  const landing=[clamp(lead[0],-25,25),.1,clamp(lead[2],-10,10)];
  const from=[fan.x,floorAt(fan.z)+1.59,fan.z];
  if(!fans.use(id,fan.x,from,landing))return false;
  if(item.kind==='throw'){
    selected=id;
    if(!fan.tv)toggleTV();
    audio.scrape(.27,.09,1250);
  }
  closeShop();saveFans();toast(item.name+(item.kind==='throw'?' thrown!':' enjoyed!'));
  return true;
}
function pressThrow(){
  const item=fanItems.find(i=>i.id===selected&&fans.inventory[i.id])||fanItems.find(i=>i.kind==='throw'&&fans.inventory[i.id]);
  if(!walkable()){toast('Throws are at Harbor Park');return}
  if(!item){openPhone('bag');return}
  if(!useItem(item.id))toast('Wait for the ice to clear');
}
function renderShop(){
  phonePhase=sim.match?.phase;
  saveFans();const root=$('shop-items');root.replaceChildren();
  $('phone-note').textContent='';
  const {stall,atCounter}=nearestStall(fan),canBuy=fanView&&!fan.tv&&atCounter;
  for(const tab of ['live','bag','coins','stand'])$(tab+'-tab').classList.toggle('active',tab===page);
  const title=(a,b)=>{$('phone-title').textContent=a;$('phone-desc').textContent=b};
  // choice: the buttons pick one option, and only the picked one is gold (not the first one).
  function card(name,description,category='',choice=false){
    const row=document.createElement('article');row.className='shop-item';
    for(const [tag,txt] of [['span',category],['strong',name],['small',description]]){
      if(!txt)continue;
      const el=document.createElement(tag);el.textContent=txt;
      if(tag==='span')el.className='shop-category';
      row.append(el);
    }
    const actions=document.createElement('div');actions.className='shop-actions'+(choice?' choice':'');
    row.append(actions);root.append(row);
    return (text,action,disabled=false,on=false)=>{
      const btn=document.createElement('button');btn.textContent=text;
      btn.disabled=disabled;btn.onclick=action;actions.append(btn);
      if(choice){btn.classList.toggle('on',on);btn.setAttribute('aria-pressed',on?'true':'false')}
    };
  }
  const walk=()=>{closeShop();if(!walkable())return;if(!fanView)setFanView(true);fan.tv=false};
  if(page==='live'){
    title('Game night',sim.match?'Harbor  '+sim.match.score.join(' - ')+'  Ember':walkable()?'Follow the puck or take a walk around Harbor Park.':sim.arena.id==='pond'?'Follow the puck from the shore of the pond.':'Follow the puck from above the backyard boards.');
    const tv=card(sim.match?'Harbor vs Ember':'Practice rink','Watch the action from above the boards.','BRAWL TV');
    if(walkable())tv(fan.tv?'Back to plaza':'Watch live',()=>{closeShop();toggleTV()});
    else tv(fanView?'Back to skating':'Watch live',()=>{closeShop();setFanView(!fanView)});
    if(!fanView&&walkable())tv('Walk the stadium',walk);
    if(sim.match){
      card(sim.goalies.map(g=>(g.team?'EMBER':'HARBOR')+' LV '+g.level).reverse().join('   /   '),'Each goalie gains speed and reach at 3 and 6 saves.','GOALIES');
      const choices=card('Who scores next?',pick===null?'Call it right for 15 coins. No entry cost.':'Locked in for '+(pick?'Ember':'Harbor')+'.','FAN PICK',true);
      for(const team of [0,1])choices(team?'Ember':'Harbor',()=>{pick=team;renderShop()},pick!==null||!['faceoff','play','intermission'].includes(sim.match.phase),pick===team);
    }
    const gear=card('Wear your colors','Choose your fan jersey.','LOCKER',true);
    for(const t of [0,1])gear((t?'Ember':'Harbor')+(fans.team===t?' / On':''),()=>{fans.team=t;saveFans();renderShop()},false,fans.team===t);
    const party=card('Goal celebration','What #9 does after scoring. Now: '+celebrationName(celebrationPick)+'.','LOCKER',true);
    for(const c of CELEBRATIONS)party(c.name+(c.id===celebrationPick?' / On':''),()=>{setCelebration(c.id);renderShop()},false,c.id===celebrationPick);
    return;
  }
  if(page==='coins'){
    title('Coin history','Earn 5 every 20 seconds, 8 per save, 20 per goal and 15 for a correct fan pick.');
    for(const entry of fans.ledger)card((entry.n>0?'+':'')+entry.n+'   /   '+entry.why);
    return;
  }
  if(page==='stand'&&!walkable()){
    title('No stands here','The Squid Shack and Snack Bar are at Harbor Park. Pick Harbor Park in the Play match menu to shop and throw.');
    card('Harbor Park','Stands, a plaza, the Squid Shack and the Snack Bar.','ANOTHER ARENA');
    return;
  }
  if(page==='stand'&&!canBuy){
    title('Find a stand','Shop in person. Walk into the gold circle at a counter and press E.');
    card('Squid Shack','Purple awning on the west side. Buy squids, rats and confetti.','THROWABLES')('Walk the stadium',walk);
    card('Snack Bar','Red awning on the east side. Food and drinks for the stands.','CONCESSIONS')('Walk the stadium',walk);
    return;
  }
  const buying=page==='stand';
  title(buying?stall.name:'Your bag',buying?'Tap a price to buy. Use your items from the bag.':'Throw toward live play or enjoy a snack.');
  const items=fanItems.filter(i=>buying?((i.kind==='throw')===(stall.x<0)):fans.inventory[i.id]);
  if(!items.length)card('Empty bag','Visit a counter at the stadium to stock up.')('Find concessions',()=>{page='stand';renderShop()});
  for(const item of items){
    const desc=({squid:'Snags a skater and knocks the puck loose.',rat:'Trips up a skater or deflects a loose puck.',confetti:'A colorful shower over the ice.'})[item.id]||item.desc;
    const btn=card(item.name,desc,'OWNED  /  '+fans.inventory[item.id]);
    if(buying)btn('Buy for '+item.price,()=>{
      if(nearestStall(fan).atCounter&&fans.buy(item.id)){selected=item.kind==='throw'?item.id:selected;renderShop();showCoins();audio.hit(.38)}
    },fans.balance<item.price);
    else if(item.kind==='throw'&&!walkable())btn('Throw at Harbor Park',()=>{},true);
    else btn(item.kind==='throw'?'Throw now':'Enjoy',()=>{if(!fanView&&walkable())setFanView(true);if(!useItem(item.id))toast('Wait for a free throw')});
  }
}
function closeShop(){
  if($('fan-shop').open)$('fan-shop').close();
  shopOpen=false;clearInput();canvas.focus();
}
function openPhone(tab){
  if(document.pointerLockElement)document.exitPointerLock();
  shopOpen=true;clearInput();page=tab;renderShop();$('fan-shop').showModal();
}
$('shop-btn').onclick=()=>openPhone('live');
for(const tab of ['live','bag','coins','stand'])$(tab+'-tab').onclick=()=>{page=tab;renderShop()};
$('tv-btn').onclick=toggleTV;
$('throw-btn').onclick=pressThrow;
$('rotate-btn').onclick=()=>{fan.look+=Math.PI/2};
$('shop-close').onclick=closeShop;
$('fan-shop').addEventListener('cancel',e=>{e.preventDefault();closeShop()});
$('fan-view-btn').onclick=()=>setFanView(!fanView);
$('cheer-btn').onclick=()=>{if(fans.cheer()){audio.scrape(.35,.04,750);toast('Crowd cheer!')}};
$('poke-btn').onclick=()=>{pokeClick=true;canvas.focus()};
saveFans();
window.addEventListener('pointerdown',()=>audio.unlock(),true);
window.addEventListener('keydown',()=>audio.unlock(),true);
$('sound-btn').onclick=()=>{
  const enabled=audio.toggle();$('sound-btn').textContent=enabled?'Sound on':'Sound off';
  $('sound-btn').setAttribute('aria-pressed',String(enabled));
};
let renderer;
try{renderer=new Renderer(canvas)}catch(e){console.error(e);$('error').classList.remove('hidden');throw e}
const scene=buildScene(sim.arena.id);
const solid=renderer.staticMesh(scene.solid),glass=renderer.staticMesh(scene.glass),cones=renderer.staticMesh(scene.cones);
const netMeshes=scene.nets.map(n=>renderer.staticMesh(n));
let glassKey='',feedSeen=0,lastPhase=null;
// Rebuild the glass when a pane breaks or is replaced; the nets swap to a loose copy while off.
function arenaMeshes(){
  const key=sim.chaos.glass.map(g=>g.side+':'+g.index).sort().join(',');
  if(key!==glassKey){glassKey=key;if(sim.arena.glass)renderer.updateMesh(glass,buildGlass(sim.chaos.glass))}
  return netMeshes.filter((_,i)=>!netOff(sim,i?1:-1));
}
// Phase 7: switching arenas rebuilds the scenery and relabels the menus. The ice is the same everywhere.
// save: only a pick in the menu is remembered, so opening the game never overwrites a newer pick.
function applyArena(id,{save=false}={}){
  const was=sim.arena.id,a=sim.setArena(arenaById(id).id);
  if(save)try{localStorage.setItem(ARENA_KEY,a.id)}catch{}
  if(a.id!==was){const s=buildScene(a.id);renderer.updateMesh(solid,s.solid);renderer.updateMesh(glass,s.glass);glassKey=''}
  renderer.setFog(a.fog,a.sky);
  document.body?.classList?.toggle('arena-backyard',a.id==='backyard');
  document.body?.classList?.toggle('arena-pond',a.id==='pond');
  $('menu-league').textContent=a.league;
  $('phone-eyebrow').textContent=a.name.toUpperCase()+'  /  FAN PHONE';
  if(!fanView)$('fan-view-btn').textContent=fanViewName();
  for(const b of ['tv-btn','throw-btn','cheer-btn'])$(b).classList.toggle('hidden',!a.concourse);
  if(fanView&&!a.concourse)fan.tv=true;
  for(const k of ARENA_ORDER){
    const btn=$('arena-'+k+'-btn');btn.classList.toggle('on',k===a.id);btn.setAttribute('aria-pressed',k===a.id?'true':'false');
  }
  return a;
}
for(const k of ARENA_ORDER)$('arena-'+k+'-btn').onclick=()=>applyArena(k,{save:true});
applyArena(sim.arena.id);
// Phase 2: replays, the Jumbotron and goal celebrations.
const recorder=new ReplayRecorder(),jumbotron=new Jumbotron(),replayBatch=new Batch();
let fullReplay=null,goalMoment=null,watchPhase=null,jumboTarget;
let celebrationPick='knee-slide';
try{celebrationPick=localStorage.getItem('rinkside-celebration')||celebrationPick}catch{}
function setCelebration(id){
  celebrationPick=signatureFor('you',id);
  try{localStorage.setItem('rinkside-celebration',celebrationPick)}catch{}
  $('celebration-btn').textContent='Goal celebration: '+celebrationName(celebrationPick);
}
$('celebration-btn').onclick=()=>setCelebration(nextCelebration(celebrationPick));
setCelebration(celebrationPick);
// Phase 4: sudden-death chaos overtime (extra pucks) or a classic one. On unless switched off.
let chaosOT=true;
try{chaosOT=localStorage.getItem('biscuit-overtime')!=='classic'}catch{}
function setOvertime(on){
  chaosOT=!!on;
  try{localStorage.setItem('biscuit-overtime',chaosOT?'chaos':'classic')}catch{}
  // A match that hasn't reached overtime yet picks up the change.
  if(sim.match&&sim.match.period<4)sim.match.chaosOT=chaosOT;
  $('overtime-btn').textContent='Overtime: '+(chaosOT?'Chaos pucks':'Classic');
  $('overtime-btn').setAttribute('aria-pressed',String(chaosOT));
}
$('overtime-btn').onclick=()=>setOvertime(!chaosOT);
setOvertime(chaosOT);
const jumbo=()=>jumboTarget===undefined?(jumboTarget=renderer.target(560,204)):jumboTarget;
// Harbor Park's screens: the center-hung box's four faces and one over each end (screens.js).
const JUMBO_QUADS=jumbotronScreens();
// HUD cards across the top that the replay inset must not slide under.
const topCards=()=>[$('scoreboard'),document.querySelector('.map-card'),$('fight-hud')]
  .filter(el=>el&&!el.classList.contains('hidden')).map(el=>{const r=el.getBoundingClientRect();return {x0:r.left,x1:r.right,y0:r.top,y1:r.bottom}})
  .filter(r=>r.x1>r.x0&&r.y1>r.y0);
const frameNets=frame=>netMeshes.filter((_,i)=>!frame.nets.find(n=>n.dir===(i?1:-1))?.off);
function drawFrameActors(b,frame){
  const t=frame.t;
  if(sim.arena.crowd)drawCrowdMotion(b,t,frame.hype>0);
  for(const q of frame.props)drawProp(b,q);
  for(const net of frame.nets)if(net.off)drawLooseNet(b,net);
  for(const s of [frame.player,...frame.bots])if(s.ragdoll)drawRagdoll(b,s);else drawSkater(b,s,t,s.id==='you');
  for(const g of frame.goalies)if(g.ragdoll)drawRagdoll(b,g);else drawGoalie(b,g,t);
  for(const p of frame.pucks)drawPuck(b,p);
}
// Top of the Jumbotron inset: under the match banner or save callout when one is showing,
// so neither covers the replay. Draw banners sit at the bottom of the screen and don't count.
// The fight offer counts too: a big hit puts the offer and its replay up together.
const has=(el,c)=>!!el?.classList?.contains?.(c),rectOf=el=>el?.getBoundingClientRect?.()||{top:0,bottom:0,height:0};
const bannerRects=ids=>ids.map($).filter(el=>el&&!has(el,'hidden')&&!has(el,'draw-banner')).map(rectOf);
function insetTop(base){return belowBanners(base,bannerRects(['match-banner','save-pop','fight-prompt']))}
const scorerName=id=>id==='you'?'#9  YOU':id||'';
function startReplay(plan){
  if(!plan)return false;
  // Walking the concourse, you catch the replay on the Jumbotron instead.
  if(fanView&&!fan.tv){jumbotron.play(plan);return true}
  fullReplay=plan;plan.elapsed=0;jumbotron.clear();clearInput();acc=0;
  $('replay-label').textContent=plan.label;
  $('replay-overlay').classList.remove('hidden');
  return true;
}
function endReplay(){
  fullReplay=null;clearInput();acc=0;
  $('replay-label').textContent='';
  $('replay-overlay').classList.add('hidden');
}
function instantReplay(){
  const frames=recorder.frames;if(frames.length<30)return toast('Nothing to replay yet');
  startReplay(planReplay('instant',frames,frames.at(-1).t,{uniform:.7,label:'INSTANT REPLAY',subject:'you'}));
}
const lastFeed=types=>[...(sim.feed||[])].reverse().find(e=>types.includes(e.type));
// Match moments that take over the whole screen: the goal replay after the celebration,
// and the hit that broke the glass or knocked the net off while play is stopped.
function watchMoments(){
  const m=sim.mode==='match'?sim.match:null,phase=m?.phase??null;
  if(phase===watchPhase)return;
  const was=watchPhase;watchPhase=phase;
  if(phase==='goal'){
    const s=sim.skaters.find(k=>k.id===m.scorerId);
    goalMoment=s&&!s.ragdoll&&!s.outside?{who:s.id,kind:signatureFor(s.id,celebrationPick),
      start:{pos:[...s.pos],yaw:s.yaw,vel:[...s.vel]}}:null;
    if(goalMoment&&s.id==='you')toast(celebrationName(goalMoment.kind)+'!');
    return;
  }
  if(was==='goal'){
    goalMoment=null;
    const e=lastFeed(['goal']),h=highlightFor(e);
    if(h){
      const label=(e.trick?e.trick.toUpperCase():'GOAL')+'  /  '+scorerName(e.who);
      startReplay(planReplay('goal',recorder.frames,e.t,{...h,label}));
    }
    return;
  }
  if(phase==='stoppage'){
    const e=lastFeed(['glass','goalie']),h=highlightFor(e);
    if(h&&sim.time-e.t<4)startReplay(planReplay(h.kind,recorder.frames,e.t,{...h,label:h.label+'  /  '+scorerName(e.who)}));
  }
}
// Draw a skater in their celebration pose while the goal is celebrated.
function celebrating(match){
  if(!goalMoment||match?.phase!=='goal')return null;
  const t=3-match.timer-.45;if(t<=0)return null;
  return {who:goalMoment.who,kind:goalMoment.kind,t,c:celebrationPose(goalMoment.kind,goalMoment.start,t)};
}
function posed(s,cel){
  if(!cel||s.id!==cel.who)return s;
  return {...s,pos:cel.c.pos,yaw:cel.c.yaw,vel:cel.c.vel,stride:cel.c.stride,pose:cel.c.pose,spinYaw:0,trickLift:0,trickTween:0};
}
const defaults={forward:'KeyW',backward:'KeyS',left:'KeyA',right:'KeyD',shoot:'Mouse0',pass:'Mouse2',deke:'KeyQ',switch:'KeyF',poke:'KeyC',check:'KeyX',back:'ShiftLeft',interact:'KeyE',fight:'KeyG',aimUp:'PageUp',aimDown:'PageDown'};
// Buttons 20–27 represent the negative/positive halves of the four stick axes.
const padDefaults={forward:22,backward:23,left:20,right:21,shoot:7,pass:5,deke:2,switch:3,poke:4,check:1,back:6,interact:0,fight:12,lookLeft:24,lookRight:25,aimUp:26,aimDown:27};
const names={forward:'Skate forward',backward:'Skate backward',left:'Skate left',right:'Skate right',shoot:'Shoot / charge',pass:'Pass',deke:'Deke',switch:'Switch forehand / backhand',poke:'Poke check',check:'Charge body check',back:'Backward stance',interact:'Interact',fight:'Fight: drop the gloves / accept',lookLeft:'Look left',lookRight:'Look right',aimUp:'Aim higher',aimDown:'Aim lower'};
let binds={...defaults},pads={...padDefaults};
const validBinding=v=>typeof v==='string'&&v.length>0&&!['Key','Digit','Mouse','Unidentified'].includes(v);
try{
  const saved=JSON.parse(localStorage.getItem('rinkside-bindings')||'{}');
  for(const k in defaults)if(validBinding(saved.keys?.[k]))binds[k]=saved.keys[k];
  for(const k in padDefaults)if(Number.isInteger(saved.pad?.[k])&&saved.pad[k]>=0&&saved.pad[k]<28)pads[k]=saved.pad[k];
}catch{}
const saveBinds=()=>{try{localStorage.setItem('rinkside-bindings',JSON.stringify({keys:binds,pad:pads}))}catch{}};
// Keyboard/mouse, controller and touch buttons each keep their own held state, so letting
// go of one never releases an action another is still holding.
const held=new Set(),edges=new Set(),padHeld=new Set(),padEdges=new Set(),touchHeld=new Set();
let paused=false,menuOpen=false,rebinding=null,tab='keys',pitch=0,camYaw=sim.player.yaw,last=0,acc=0,near=null,toastTimer=0,checkHeld=0;
const cameraState={yaw:sim.player.yaw,lookYaw:sim.player.yaw};
let aimSide=0,padTurn=0,showPhysics=false;
let padMove=[0,0],padLook=0,padSeen=false,checkReleased=false,checkPower=0,previousShoot=false,padValues=[];
const pretty=k=>k.replace('Key','').replace('Digit','').replace('Mouse0','LMB').replace('Mouse2','RMB').replace('ShiftLeft','L Shift').replace('ShiftRight','R Shift').replace('Space','Space').replace('Arrow','');
function toast(s){$('toast').textContent=s;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),1800)}
function clearInput(){touch?.reset();held.clear();touchHeld.clear();edges.clear();padHeld.clear();padEdges.clear();checkHeld=0;checkReleased=false;previousShoot=false;sim.shootDown=false;sim.chargeTime=0;sim.player.quickRelease=null}
function down(code){
  if(rebinding&&tab==='keys'){
    binds[rebinding]=code;saveBinds();rebinding=null;renderControls();return;
  }
  if(!held.has(code))edges.add(code);held.add(code);
}
function up(code){held.delete(code)}
// Phone and tablet controls: buttons hold their action (as if its key were down), the stick adds to the analog move.
const touch=createTouchControls(window,document,canvas,{
  onButton:(action,isDown)=>{
    if(!isDown){touchHeld.delete(action);return}
    if(!active(action))edges.add(binds[action]);
    touchHeld.add(action);
  },
  onLook:(dx,dy)=>{
    if(menuOpen||paused||shopOpen||fanView||sim.match?.phase==='faceoff')return;
    cameraState.lookYaw-=dx*.0062;pitch=clamp(pitch-dy*.0038,-.16,.42);
  }});
window.addEventListener('touchend',()=>audio.unlock(),true);
function keyCode(e){
  if(validBinding(e.code))return e.code;
  if(/^[a-z]$/i.test(e.key))return 'Key'+e.key.toUpperCase();
  if(/^[0-9]$/.test(e.key))return 'Digit'+e.key;
  return ({' ':'Space',Shift:'ShiftLeft',Control:'ControlLeft'}[e.key]||e.key||'');
}
window.addEventListener('keydown',e=>{
  const code=keyCode(e);
  if(shopOpen&&code==='KeyB'&&!e.repeat){closeShop();return}
  if(shopOpen||menuOpen)return;
  // Any of these skips a replay; R also starts an instant replay of the last few seconds.
  if(fullReplay&&!paused&&['Space','Escape','Enter','KeyE','KeyR'].includes(code)){if(!e.repeat)endReplay();e.preventDefault?.();return}
  if(!paused&&code==='KeyR'&&!e.repeat){instantReplay();return}
  if(fanView&&!paused&&code==='KeyT'&&!e.repeat){toggleTV();return}
  if(code==='Escape'){
    if(document.pointerLockElement){document.exitPointerLock();return}
    if(rebinding){rebinding=null;renderControls()}else togglePanel(!paused,'pause');
    e.preventDefault();return;
  }
  if(!paused&&code==='KeyV'&&!e.repeat){setFanView(!fanView);return}
  if(!paused&&fanView&&code==='KeyG'&&!e.repeat){if(sim.arena.crowd)$('cheer-btn').click();return}
  if(!paused&&code==='KeyB'&&!e.repeat){$('shop-btn').click();return}
  if(!paused&&code==='KeyP'&&!e.repeat){
    showPhysics=!showPhysics;$('physics-hud').classList.toggle('hidden',!showPhysics);return;
  }
  if(code==='Slash'&&e.shiftKey){togglePanel(true,'controls');e.preventDefault();return}
  if(rebinding&&tab==='keys'){e.preventDefault();if(validBinding(code))down(code);return}
  if(paused)return;
  if(Object.values(binds).includes(code)||['ArrowLeft','ArrowRight','Space'].includes(code)){e.preventDefault();if(!e.repeat)down(code)}
});
window.addEventListener('keyup',e=>up(keyCode(e)));
canvas.addEventListener('pointerdown',e=>{
  if(fullReplay&&!paused){endReplay();e.preventDefault();return}
  if(e.pointerType==='touch'||paused||shopOpen||fanView)return;
  e.preventDefault();canvas.focus();down('Mouse'+e.button);
});
window.addEventListener('pointerup',e=>{if(e.pointerType!=='touch')up('Mouse'+e.button)});
canvas.addEventListener('contextmenu',e=>e.preventDefault());
window.addEventListener('mousemove',e=>{
  if(!menuOpen&&!paused&&!shopOpen&&!fanView&&sim.match?.phase!=='faceoff'&&(document.pointerLockElement===canvas||e.target===canvas)){
    cameraState.lookYaw-=e.movementX*.0024;
    pitch=clamp(pitch-e.movementY*.0017,-.16,.42);
  }
});
$('look-btn').onclick=()=>{
  if(document.pointerLockElement)document.exitPointerLock();
  else if(canvas.requestPointerLock)Promise.resolve(canvas.requestPointerLock()).catch(()=>toast('Mouse lock unavailable'));
};
document.addEventListener('pointerlockchange',()=>{
  $('look-btn').textContent=document.pointerLockElement?'Release mouse':'Lock mouse';
  if(document.pointerLockElement)canvas.focus();
});
window.addEventListener('blur',()=>{clearInput();if(!paused&&!shopOpen&&!menuOpen)togglePanel(true,'pause')});
function pollPad(dt){
  const gamepad=[...(navigator.getGamepads?.()||[])].find(Boolean);
  padEdges.clear();
  if(!gamepad){padHeld.clear();padMove=[0,0];padLook=0;padTurn=0;padValues=[];return}
  const next=new Set();
  padValues=gamepad.buttons.map(b=>b.value);
  for(let i=0;i<20;i++)if(padValues[i]===undefined)padValues[i]=0;
  for(let i=0;i<4;i++){const v=gamepad.axes[i]||0;padValues[20+i*2]=Math.max(0,-v);padValues[21+i*2]=Math.max(0,v)}
  padValues.forEach((v,i)=>{if(v>.35)next.add(i)});
  if(rebinding&&tab==='pad'){
    const button=[...next].find(i=>!padHeld.has(i));
    if(button!==undefined){pads[rebinding]=button;saveBinds();rebinding=null;renderControls()}
  }
  for(const i of next)if(!padHeld.has(i))padEdges.add(i);
  padHeld.clear();for(const i of next)padHeld.add(i);
  const value=k=>Math.max(0,((padValues[pads[k]]||0)-.16)/.84);
  padMove=[value('right')-value('left'),value('forward')-value('backward')];
  padLook=value('aimUp')-value('aimDown');
  padTurn=value('lookRight')-value('lookLeft');
  if(!paused&&!menuOpen){pitch=clamp(pitch+padLook*dt*.65,-.16,.42);cameraState.lookYaw-=padTurn*dt*2.5}
  if(!padSeen){padSeen=true;toast('Controller connected')}
}
const active=k=>held.has(binds[k])||touchHeld.has(k)||(k!=='forward'&&k!=='backward'&&k!=='left'&&k!=='right'&&padHeld.has(pads[k]));
const pressed=k=>edges.has(binds[k])||padEdges.has(pads[k]);
function renderControls(){
  const list=$('control-list');list.replaceChildren();
  const tabs=document.createElement('div');tabs.className='control-tabs';
  for(const [id,label] of [['keys','Keyboard / mouse'],['pad','Controller']]){
    const b=document.createElement('button');b.textContent=label;b.className=tab===id?'primary':'';
    b.onclick=()=>{tab=id;rebinding=null;renderControls()};tabs.append(b);
  }
  list.append(tabs);
  const map=tab==='keys'?binds:pads;
  for(const k in map){
    const row=document.createElement('div');row.className='control-row';
    const label=document.createElement('span');label.textContent=names[k];
    const button=document.createElement('button');button.className='bind-button';
    button.textContent=rebinding===k?'Press input…':tab==='keys'?pretty(map[k]):'Button '+map[k];
    button.onclick=()=>{rebinding=k;renderControls()};row.append(label,button);list.append(row);
  }
  const reset=document.createElement('button');reset.textContent='Restore default bindings';
  reset.className='restore';reset.onclick=()=>{binds={...defaults};pads={...padDefaults};rebinding=null;saveBinds();renderControls()};
  list.append(reset);
}
window.addEventListener('pointerdown',e=>{
  if(rebinding&&tab==='keys'){e.preventDefault();e.stopPropagation();down('Mouse'+e.button)}
},true);
function togglePanel(open,kind='pause'){
  if(open&&document.pointerLockElement)document.exitPointerLock();
  paused=open;rebinding=null;clearInput();
  if(open){
    $('panel-title').textContent=kind==='controls'?'Controls':sim.match?'Match paused':'Practice paused';
    $('reset-btn').textContent=sim.match?'Restart match':'Reset position';
    $('panel-sub').textContent=kind==='controls'?'Select a binding to remap it.':'Take a breather or reset your position.';
    $('control-list').hidden=kind!=='controls';
    if(kind==='controls')renderControls();
    if(!$('panel').open)$('panel').showModal();
  }else{
    if($('panel').open)$('panel').close();canvas.focus();
  }
}
$('controls-btn').onclick=()=>togglePanel(true,'controls');
$('pause-btn').onclick=()=>togglePanel(true);
// Portrait phones see a "turn sideways" card, and the game waits behind it.
const portraitPhone=window.matchMedia?.('(orientation: portrait) and (max-width: 700px)');
const rotateBlocked=()=>!!portraitPhone?.matches&&!!document.body?.classList?.contains('touch-ui')&&!document.body.classList.contains('rotate-ok');
$('rotate-ok-btn').onclick=()=>document.body?.classList?.add('rotate-ok');
// Touch screens have no R key: the top bar's Replay button does the same (and skips a replay that's playing).
$('replay-btn').onclick=()=>{
  if(paused||shopOpen||menuOpen)return;
  if(fullReplay)endReplay();else instantReplay();
};
$('close-btn').onclick=$('resume-btn').onclick=()=>togglePanel(false);
$('panel').addEventListener('cancel',e=>{e.preventDefault();togglePanel(false)});
function setMode(mode){
  pick=null;fans.props=[];sim.fanEvents=[];
  if(mode==='match'){
    sim.rng=(Math.random()*4294967296)>>>0||1;
    sim.startMatch({chaosOT});
  }else sim.startMode(mode);
  cameraState.reverse=0;effects.bursts=[];effects.chips=[];kick=0;
  if(fullReplay)endReplay();recorder.clear();jumbotron.clear();goalMoment=null;watchPhase=null;
  camYaw=sim.player.yaw;cameraState.yaw=camYaw;cameraState.lookYaw=camYaw;
  cameraState.focus=null;cameraState.focusPitch=0;pitch=0;aimSide=0;clearInput();
  const labels={match:['Game night','Harbor vs Ember'],free:['Free skate','Find your stride. Explore the ice.'],targets:['Target shooting','Hit the corners of the net.'],goalie:['Goalie drill','Read the goalie and pick your spot.'],passing:['Passing drill','Find a teammate and move the puck.'],defense:['Defense drill','Protect the puck from active defenders.']};
  $('mode-title').textContent=labels[mode][0];$('mode-sub').textContent=labels[mode][1];
  $('exit-drill').classList.toggle('hidden',mode==='free'||mode==='match');if(mode!=='match')toast(labels[mode][0]);else{sim.eventTime=0;$('toast').classList.remove('show')}
}
function showMatchMenu(){
  if(document.pointerLockElement)document.exitPointerLock();
  menuOpen=true;clearInput();
  $('continue-btn').classList.toggle('hidden',!menuStarted);
  if(!$('match-menu').open)$('match-menu').showModal();
}
let menuStarted=false;
function closeMatchMenu(){
  menuOpen=false;if($('match-menu').open)$('match-menu').close();clearInput();canvas.focus();
}
$('match-menu-btn').onclick=showMatchMenu;
$('start-match-btn').onclick=$('rematch-btn').onclick=()=>{
  menuStarted=true;setMode('match');if(fanView)setFanView(false);closeMatchMenu();
};
$('spectate-btn').onclick=()=>{menuStarted=true;setMode('match');setFanView(true);closeMatchMenu()};
$('practice-btn').onclick=()=>{menuStarted=true;setMode('free');if(fanView)setFanView(false);closeMatchMenu()};
$('continue-btn').onclick=closeMatchMenu;
$('match-menu').addEventListener('cancel',e=>{
  e.preventDefault();if(menuStarted)closeMatchMenu();else $('practice-btn').click();
});
$('reset-btn').onclick=()=>{setMode(sim.match?'match':'free');togglePanel(false)};
$('exit-drill').onclick=()=>setMode('free');
const labelRoot=$('world-labels');
const mapContext=$('rink-map').getContext('2d');
let mapClock=0;
function drawMap(){
  const c=mapContext;if(!c)return;
  c.clearRect(0,0,400,220);
  if(fanView&&!fan.tv){
    const mark=(x,z,r,col)=>{c.fillStyle=col;c.beginPath();c.arc(200+x*3.38,110+z*2.35,r,0,Math.PI*2);c.fill()};
    c.fillStyle='#517090';c.fillRect(12,8,376,204);
    c.fillStyle='#223650';c.fillRect(61,58,278,104);
    c.fillStyle='#a4d8e9';c.fillRect(98,80,204,60);
    c.fillStyle='#f7d772';c.fillRect(195,8,10,204);c.fillRect(12,105,376,10);
    c.fillStyle='#a4d8e9';c.fillRect(98,80,204,60);
    for(const k of stalls)mark(k.x,k.counter,8,k.x<0?'#fa91ff':'#ff8669');
    mark(fan.x,fan.z,9,'#101e38');mark(fan.x,fan.z,6,'#ffffff');
    const dir=forward(fan.yaw);mark(fan.x+dir[0]*4,fan.z+dir[2]*5,4,'#ffffff');return;
  }
  const mx=x=>20+(x+RINK.halfLength)/(2*RINK.halfLength)*360,mz=z=>20+(z+RINK.halfWidth)/(2*RINK.halfWidth)*180;
  c.save();
  c.beginPath();c.roundRect(20,20,360,180,28);c.fillStyle='#203d55';c.fill();
  c.strokeStyle='#709bb5';c.lineWidth=3;c.stroke();c.clip();
  for(const x of [-RINK.blue,0,RINK.blue]){
    c.beginPath();c.moveTo(mx(x),20);c.lineTo(mx(x),200);
    c.strokeStyle=x===0?'#dd7770':'#579cc5';c.lineWidth=3;c.stroke();
  }
  c.strokeStyle='#6099b9';c.lineWidth=2;c.beginPath();c.arc(200,110,24,0,Math.PI*2);c.stroke();
  if(sim.mode==='match'){
    function marker(p,r,col){
      c.beginPath();c.arc(mx(p.pos[0]),mz(p.pos[2]),r,0,Math.PI*2);
      c.fillStyle=col;c.fill();c.strokeStyle='#10203b';c.lineWidth=2;c.stroke();
    }
    for(const s of [...sim.bots,...sim.goalies])marker(s,6,s.team?'#ff6654':'#65baff');
    for(const q of sim.pucks)marker(q,7,'#ffdc57');
  }else for(const st of stations){
    c.fillStyle=st.col;c.beginPath();c.arc(mx(st.pos[0]),mz(st.pos[2]),5.5,0,Math.PI*2);c.fill();
  }
  // Penalty boxes across from the benches, lit up while someone's in.
  for(const box of BOXES){
    const busy=sim.skaters.some(s=>s.team===box.team&&s.boxed);
    c.fillStyle=busy?(box.team?'#ff6654':'#65baff'):'#4b5f72';
    c.fillRect(mx(box.x0),mz(BOX_SIDE*RINK.halfWidth)-(BOX_SIDE>0?-1:5),mx(box.x1)-mx(box.x0),busy?8:5);
  }
  // Bench gates, and a gold pulse on yours when you need a new stick.
  for(const team of [0,1]){
    const bench=benchFor(team),need=team===0&&sim.player.stickBroken;
    c.fillStyle=need?(Math.sin(sim.time*8)>0?'#ffd447':'#fff3a1'):team?'#7a3e48':'#33557a';
    c.fillRect(mx(bench.x0),mz(-RINK.halfWidth)-1,mx(bench.x1)-mx(bench.x0),need?10:6);
  }
  const p=sim.player,f=forward(p.yaw);
  c.translate(mx(p.pos[0]),mz(p.pos[2]));c.rotate(Math.atan2(f[2],f[0])+Math.PI/2);
  c.fillStyle='#b5f3ff';c.strokeStyle='#102a41';c.lineWidth=2;
  c.beginPath();c.moveTo(0,-10);c.lineTo(7,7);c.lineTo(0,4);c.lineTo(-7,7);c.closePath();c.fill();c.stroke();
  c.restore();
}
const stationLabels=stations.map(s=>{
  const el=document.createElement('div');el.className='world-label';el.textContent=s.label;
  el.style.borderColor=s.col;labelRoot.append(el);return el;
});
const botLabels=sim.bots.map(s=>{
  const el=document.createElement('div');el.className='world-label bot-label';el.textContent=s.id;labelRoot.append(el);return el;
});
function moveVector(){
  let x=(active('right')?1:0)-(active('left')?1:0)+padMove[0];
  let y=(active('forward')?1:0)-(active('backward')?1:0)+padMove[1];
  const m=Math.hypot(x,y);if(m>1){x/=m;y/=m}
  return add(mul(right(camYaw),x),mul(forward(camYaw),y));
}
function tick(dt){
  if(coinTime>0&&(coinTime-=dt)<=0)$('coin-pop').classList.add('hidden');
  if(shopOpen&&page==='live'&&phonePhase!==sim.match?.phase)renderShop();
  if(fans.update(dt))showCoins();
  for(const reward of sim.fanEvents.splice(0)){
    // Phase 4: the Zamboni pays with {n, why}.
    if(typeof reward==='object'){fans.earn(reward.n,reward.why);showCoins();audio.hit(.4);continue}
    fans.earn(reward,reward===20?'Goal':'Goalie save');showCoins();
    if(reward===20&&pick!==null){
      if(sim.match?.lastScorer===pick){fans.earn(15,'Correct fan pick');showCoins()}
      else toast('Fan pick missed');
      pick=null;
      if(shopOpen&&page==='live')renderShop();
    }
    if(reward===8){if(shopOpen&&page==='live')renderShop();audio.hit(.85);audio.scrape(.24,.067,1700)}
  }
  const disruption=fans.disrupt(sim);if(disruption)toast(disruption);
  if(fanView){
    if(!shopOpen){
      if(pressed('interact')&&!fan.tv&&nearestStall(fan).atCounter)openPhone('stand');
      if(pressed('switch'))pressThrow();
      if(pressed('deke')&&!fan.tv)fan.look+=Math.PI/2;
      if(!fan.tv)moveFan(fan,Number(active('right'))-Number(active('left'))+padMove[0],
        Number(active('forward'))-Number(active('backward'))+padMove[1],dt);
    }
    sim.step(dt,{draw:sim.match?.phase==='faceoff'&&sim.match.draw.live&&sim.random()<.015});
    edges.clear();padEdges.clear();return;
  }
  if(sim.match?.phase==='faceoff'&&!sim.player.fight){
    const draw=sim.match.draw,wasLive=draw.live;
    previousShoot=active('shoot');
    sim.step(dt,{draw:pressed('shoot')||edges.has('Space')||padEdges.has(pads.interact)});
    if(!wasLive&&draw.live)audio.hit(.9);
    if(sim.match.phase==='play')audio.scrape(.12,.09,1800);
    pitch=aimSide=checkHeld=0;pokeClick=checkReleased=false;
    cameraState.yaw=cameraState.lookYaw=camYaw=sim.player.yaw;
    cameraState.focus=null;cameraState.reverse=0;
    edges.clear();padEdges.clear();return;
  }
  const move=moveVector(),p=sim.player;
  if(pressed('interact')&&near&&sim.mode==='free')setMode(near.id);
  const checking=active('check')||pressed('check');
  if(checking)checkHeld+=dt;
  if(!checking&&checkHeld>0){checkReleased=true;checkPower=clamp(.42+checkHeld*.58/1.1,.42,1);checkHeld=0}
  const arrows=Number(held.has('ArrowRight'))-Number(held.has('ArrowLeft'));
  const side=arrows||(Number(active('right'))-Number(active('left'))+padMove[0]);
  aimSide+=(clamp(side,-1,1)-aimSide)*(1-Math.exp(-dt*9));
  if(!active('shoot'))previousShoot=false;
  const shooting=!previousShoot&&(active('shoot')||pressed('shoot'));
  const shotsBefore=sim.shots,powerBefore=sim.shotCharge;
  if(sim.owned('you')&&pressed('pass'))audio.hit(.45);
  const poke=pressed('poke')||pokeClick;pokeClick=false;
  if(poke)audio.hit(.3);
  pitch=clamp(pitch+((held.has(binds.aimUp)?1:0)-(held.has(binds.aimDown)?1:0))*dt*.65,-.16,.42);
  // Raw stick for the Zamboni: steer on left and right, throttle on forward and back.
  const drive=[Number(active('right'))-Number(active('left'))+padMove[0],Number(active('forward'))-Number(active('backward'))+padMove[1]];
  sim.step(dt,{move,drive,interact:pressed('interact'),back:active('back'),shoot:shooting,pass:pressed('pass'),
    deke:pressed('deke'),dekeHeld:active('deke'),switch:pressed('switch'),poke,fight:pressed('fight'),chargingCheck:checking,checkRelease:checkReleased,checkPower,
    side:aimSide,pitch,viewYaw:camYaw});
  if(sim.shots>shotsBefore)audio.hit(.55+powerBefore*.45);
  edges.clear();padEdges.clear();checkReleased=false;
}
function placeLabel(el,p,vp,w,h,visible,nearby=false){
  const xy=visible?project(p,vp,w,h):null;
  el.style.display=xy&&xy[1]>76&&xy[1]<h-90?'block':'none';
  if(xy){el.style.left=xy[0]+'px';el.style.top=xy[1]+'px';el.classList.toggle('near',nearby)}
}
const dynamicBatch=new Batch();
let lastEvent='',kick=0,flares=[];
function render(dt){
  const p=sim.player;
  if(showPhysics){
    const puck=sim.owned('you')||sim.pucks.reduce((a,b)=>
      !a||Math.hypot(b.pos[0]-p.pos[0],b.pos[2]-p.pos[2])<Math.hypot(a.pos[0]-p.pos[0],a.pos[2]-p.pos[2])?b:a,null);
    $('physics-motion').textContent=(p.ragdoll?'Ragdoll':p.skid?'Edge braking':p.sprint?'Sprint':Math.hypot(p.vel[0],p.vel[2])>1?'Skating':'Glide')+
      ' · edge '+(p.edge||0).toFixed(2);
    $('physics-puck').textContent=puck?'Puck '+(Math.hypot(...puck.vel)*2.23693629).toFixed(1)+' MPH · spin '+(puck.spin||0).toFixed(1):'No puck';
  }
  let {eye,at,yaw}=updateCamera(cameraState,p,pitch,dt);
  camYaw=yaw;
  const match=sim.mode==='match'?sim.match:null;
  const drawing=match?.phase==='faceoff';
  if(drawing&&!fanView&&!p.fight){
    eye=[-.46,1.87,3.72];at=[0,.88,0];
  }
  const cel=celebrating(match);
  // Leave the goal mouth in frame for a beat before cutting to the scorer's celebration.
  if(cel&&!fanView)({eye,at}=celebrationCamera(cel.kind,cel.c,cel.t));
  else if(match?.phase==='goal'&&match.timer<2.52&&!fanView){
    const scorer=sim.skaters.find(s=>s.id===match.scorerId)||p;
    const orbit=Math.PI/2-scorer.yaw+(3-match.timer)*.32-.48;
    eye=add(scorer.pos,[Math.cos(orbit)*3.5,1.85,Math.sin(orbit)*3.5]);
    at=add(scorer.pos,[0,1.35,0]);
  }
  // Broken glass: look at the open pane and the skater in the front rows while the panel is swapped.
  if(match?.phase==='stoppage'&&match.stop?.reason==='glass'&&!fanView&&sim.chaos.glass[0]){
    const g=sim.chaos.glass[0],x=panelX(g.index),z=g.side*RINK.halfWidth;
    eye=[x+3.5,3.1,z-g.side*7.5];at=[x,1.6,z+g.side*1.8];
  }
  // Intermission: follow the Zamboni (a chase camera while you drive it).
  const zam=zamboniFor(sim);
  if(zam&&!fanView)({eye,at}=zamboniCamera(zam));
  if(fanView){
    ({eye,at}=fanCamera(fan,sim.pucks[0],dt));
  }
  const aspect=renderer.resize();
  if(menuOpen){
    const b=dynamicBatch;b.used=0;const z=aspect>1?aspect*.34:-.42;
    const t=last*.001;
    const pose=(s,x,yaw,offset,phase)=>({...s,pos:[x,.012+.012*Math.sin(t*2+phase),offset],yaw,
      stride:0,vel:[0,0,0],edge:0,check:0,action:0,poke:0,turnRate:0,side:1,stickSide:1});
    const home=pose(p,0,-1.29,z,0),away=pose(sim.bots[2],.48,-1.95,z+1.18,1);
    drawSkater(b,home,t,true,0,.19);drawSkater(b,away,t,false,0,.14);
    drawPuck(b,{pos:[-.75,.1,z-.64]});
    eye=[-2.82,1.22,0];at=[0,aspect>1?1.02:.42,0];
    renderer.frame(matmul(perspective(1.03,aspect,.07,125),lookAt(eye,at)),eye,solid,glass,b,null,null,arenaMeshes());
    return;
  }
  $('jumbo-frame').classList.add('hidden');
  if(fullReplay){
    const plan=fullReplay,frame=sampleClip(plan.frames,replayTime(plan,plan.elapsed));
    if(!frame){endReplay();return}
    const cam=replayCamera(plan,frame,plan.elapsed),b=dynamicBatch;b.used=0;
    drawFrameActors(b,frame);
    renderer.frame(matmul(perspective(Math.PI/3.3,aspect,.08,125),lookAt(cam.eye,cam.at)),cam.eye,solid,glass,b,null,null,frameNets(frame));
    const slow=playbackRate(plan,plan.elapsed)<.5;
    $('replay-speed').textContent=slow?'SLOW MOTION':'REPLAY';
    $('replay-progress').style.width=Math.min(100,plan.elapsed/plan.duration*100)+'%';
    return;
  }
  if(!paused&&!fanView){
    for(const hit of sim.impacts)if(hit.hitter==='you'||hit.victim==='you')kick=Math.min(.115,hit.power*.008);
    if(kick>.001){
      eye=add(eye,mul(forward(camYaw),-kick*2.3));
      at[1]+=Math.sin(sim.time*58)*kick;
      kick*=Math.exp(-dt*13);
    }
  }
  const vp=matmul(perspective(Math.PI/3.05,aspect,.08,125),lookAt(eye,at));
  const b=dynamicBatch;b.used=0;
  if(!paused){
    for(const hit of sim.impacts)audio.slam(clamp(hit.power/9,.65,1.5));
    if(sim.shatters?.length)audio.shatter();
    const fresh=(sim.feedCount||0)-feedSeen;feedSeen=sim.feedCount||0;
    for(const e of fresh>0?sim.feed.slice(-fresh):[]){
      if(e.type==='glass'){audio.roar(1.5)}
      else if(e.type==='bench')audio.roar(.8);
      else if(e.type==='drift')audio.slam(.6);
      else if(e.type==='goalie'){audio.slam(1.3);audio.roar(1.1)}
      else if(e.type==='stick')audio.snap();
      else if(e.type==='knockout'){audio.slam(1.4);audio.roar(1.6)}
      else if(e.type==='fight')audio.roar(1);
      else if(e.type==='dodge')audio.scrape(.18,.12,2600);
      else if(e.type==='on-fire'){audio.roar(1.2);flares.push({who:e.who,age:0})}
      else if(e.type==='puck-drop')audio.hit(.7);
      else if(e.type==='rivalry'&&e.target==='you')toast(e.who+' has a score to settle with you');
      else if(e.type==='penalty'&&e.boxed&&sim.match?.phase==='play')audio.whistle();
      // Match goals, glass and net crashes get the full screen; the rest go up on the Jumbotron.
      const h=highlightFor(e);
      // Shootout goals have no celebration break, so they go up on the Jumbotron too.
      const fullscreen=h?.full&&sim.mode==='match'&&!(e.type==='goal'&&sim.match?.shootout);
      if(e.type==='goal')jumbotron.supersede(e.who,e.t);
      if(h&&!fullscreen)jumbotron.notice(h,e.t);
    }
    if(match&&match.phase!==lastPhase&&match.phase==='stoppage')audio.whistle();
    lastPhase=match?.phase??null;
    effects.update(sim,dt);
  }
  effects.draw(b);
  if(drawing){
    const t=clamp((match.draw.window-match.timer)*5,0,1);
    drawSkater(b,{id:'REF',team:0,pos:[0,0,-.77],vel:[0,0,0],yaw:0,stride:0,release:t*(2-t)},sim.time);
  }
  if(match?.phase==='goal'){
    const x=(match.lastScorer===0?1:-1)*RINK.goal;
    const r=1.3+Math.sin((3-match.timer)*7)*.12;
    b.ring(x,.043,0,r,r,.13,'#ff3c2f',32);
    b.ring(x,.044,0,r+.22,r+.22,.075,'#ffbb3e',32);
  }
  if(sim.arena.crowd)drawCrowdMotion(b,sim.time,match?.phase==='goal'||sim.chaos.hype>0);
  if(zam){drawIceWear(b,zam);drawZamboni(b,zam,sim.time)}
  for(const q of sim.chaos.props)drawProp(b,q);
  for(const net of sim.chaos.nets)if(net.off)drawLooseNet(b,net);
  if(p.stickBroken&&!fanView){
    const t=benchTarget(p),pulse=1.1+Math.sin(sim.time*6)*.15;
    b.ring(t[0],.04,t[2],pulse,pulse,.12,'#ffd447',32);
  }
  const target=!fanView&&sim.owned('you')?selectPassTarget(sim,p,camYaw):null;
  for(const s of sim.bots){
    const d=Math.hypot(s.pos[0]-eye[0],s.pos[2]-eye[2]),lod=d<12?1:d<24?.75:.55;
    const pose=posed(s,cel);
    if(s.ragdoll)drawRagdoll(b,s);else drawSkater(b,pose,sim.time,false,0,0,lod,pose!==s?(pose.pose.arms||0):match?.phase==='goal'&&s.team===match.lastScorer?1:0);
  }
  const me=posed(p,cel);
  if(p.ragdoll)drawRagdoll(b,p);else drawSkater(b,me,sim.time,true,me===p?sim.shotCharge:0,me===p?clamp(checkHeld/1.1,0,1):0,1,me!==p?(me.pose.arms||0):match?.phase==='goal'&&p.team===match.lastScorer?1:0);
  if(match&&!p.ragdoll&&!fanView)b.ring(me.pos[0],.032,me.pos[2],.55,.75,.045,'#ffd47b',24);
  if(target)b.ring(target.pos[0],.035,target.pos[2],.85,.85,.075,'#edbb56',32);
  for(const goalie of sim.goalies)if(goalie.ragdoll)drawRagdoll(b,goalie);else drawGoalie(b,goalie,sim.time);
  if(sim.mode==='targets')drawTargets(b,sim.targetFlash);
  for(const puck of sim.pucks){drawPuck(b,puck);drawPuckFire(b,puck)}
  // Phase 4: skaters on fire, and the flare when one catches fire.
  for(const s of sim.skaters)if(s.fire>0&&!s.ragdoll&&!s.boxed)drawHeatFlair(b,posed(s,cel),sim.time);
  flares=flares.filter(f=>(f.age+=paused?0:dt)<.8);
  for(const f of flares){
    const s=sim.skaters.find(k=>k.id===f.who);if(!s)continue;
    const r=.6+f.age*6,w=.35*(1-f.age/.8);
    b.ring(s.pos[0],.06,s.pos[2],r,r,w,'#ff7a1a',36);b.ring(s.pos[0],.062,s.pos[2],r*.8,r*.8,w*.6,'#fff06a',36);
  }
  fans.draw(b);
  // The walking fans live on Harbor Park's concourse.
  if(fanView&&walkable())drawFans(b,fan,fans.team,sim.time,fans.celebrate>0,!fan.tv);
  const w=canvas.clientWidth,h=canvas.clientHeight;
  // The Jumbotron: render the replay into its own picture, then show it on the scoreboard and in an inset.
  const show=jumbotron.update(recorder,sim.time,paused?0:dt),screen=show&&jumbo();
  let screens=[],overlay=null;
  if(show&&screen){
    const frame=sampleClip(show.frames,replayTime(show,show.elapsed));
    if(frame){
      const cam=replayCamera(show,frame,show.elapsed),jb=replayBatch;jb.used=0;
      drawFrameActors(jb,frame);
      renderer.frame(matmul(perspective(1.0,screen.w/screen.h,.08,125),lookAt(cam.eye,cam.at)),cam.eye,solid,glass,jb,null,null,frameNets(frame),{target:screen});
      // Harbor Park shows it on the center scoreboard; the backyard has only the inset.
      screens=sim.arena.jumbotron?JUMBO_QUADS.map(quad=>({tex:screen.tex,quad})):[];
      // The inset waits out the goal celebration (the goal replay follows it) and sits below a banner.
      if(insetAllowed({drawing,fanView,tv:fan.tv,phase:match?.phase,fight:fanView||paused?null:fightPrompt(sim)})){
        const iw=Math.min(w*.26,340),ih=iw/2.745,y0=insetTop(96);
        // Step aside from an arena screen that's in view, so the replay shows on both (its frame
        // and label sit 21 px above it).
        const header=document.querySelector('.topbar')?.getBoundingClientRect().bottom||0;
        const inView=sim.arena.jumbotron&&screenInView(JUMBO_QUADS,vp,eye,w,h,header);
        const spot=insetSpot({x0:(w-iw)/2,x1:(w+iw)/2,y0:y0-21,y1:y0+ih},inView,w,inView?topCards():[]);
        if(spot){
          const x0=spot.x0;
          overlay={tex:screen.tex,rect:[x0/w*2-1,1-(y0+ih)/h*2,(x0+iw)/w*2-1,1-y0/h*2]};
          const fr=$('jumbo-frame');fr.classList.remove('hidden');
          Object.assign(fr.style,{left:(x0-5)+'px',top:(y0-21)+'px',width:(iw+10)+'px',height:(ih+26)+'px'});
          $('jumbo-label').textContent=(sim.arena.jumbotron?'JUMBOTRON':'REPLAY')+'  /  '+show.label+(playbackRate(show,show.elapsed)<.5?'  /  SLOW MO':'');
        }
      }
    }
  }
  renderer.frame(vp,eye,solid,glass,b,sim.mode==='free'?cones:null,fanView&&!fan.tv?[fan.x,floorAt(fan.z),fan.z]:null,arenaMeshes(),{screens,overlay});
  const pop=$('impact-pop');
  pop.style.display='none';
  for(const burst of effects.bursts){
    if(burst.hitter!=='you'&&burst.victim!=='you')continue;
    const t=burst.age/.56;
    const xy=project(add(burst.pos,[0,2.94+.85*t,0]),vp,w,h);
    if(!xy||drawing||fanView)continue;
    const scale=.86*burst.scale*(.66+.38*Math.min(1,t*7)+.12*Math.sin(Math.min(1,t*4)*Math.PI));
    $('impact-word').textContent=burst.power>12?'BOOM!':burst.hitter==='you'?'BAM!':'OOF!';
    pop.style.display='grid';pop.style.opacity=clamp((1-t)*3,0,1);
    pop.style.left=clamp(xy[0],110,w-110)+'px';pop.style.top=Math.max(138,xy[1])+'px';
    pop.style.transform='translate(-50%,-50%) rotate(-9deg) scale('+scale+')';
  }
  near=null;const stationPoints=[];
  stations.forEach((s,i)=>{
    const d=Math.hypot(s.pos[0]-p.pos[0],s.pos[2]-p.pos[2]);
    if(d<2.55&&(!near||d<Math.hypot(near.pos[0]-p.pos[0],near.pos[2]-p.pos[2])))near=s;
    placeLabel(stationLabels[i],[s.pos[0],1.55,s.pos[2]],vp,w,h,!fanView&&d<40&&sim.mode==='free',d<2.55);
    const point=project([s.pos[0],1.55,s.pos[2]],vp,w,h);
    if(point&&stationLabels[i].style.display!=='none')stationPoints.push(point);
  });
  sim.bots.forEach((s,i)=>{
    if(!botLabels[i]){
      const el=document.createElement('div');el.className='world-label bot-label';labelRoot.append(el);botLabels.push(el);
    }
    const pos=[s.pos[0],s.ragdoll?Math.max(...s.ragdoll.points.map(q=>q[1]))+.4:2.25,s.pos[2]],point=project(pos,vp,w,h);
    const overlap=point&&stationPoints.some(q=>Math.abs(q[0]-point[0])<100&&Math.abs(q[1]-point[1])<28);
    placeLabel(botLabels[i],pos,vp,w,h,(!fanView||fan.tv)&&!drawing&&!overlap&&Math.hypot(s.pos[0]-p.pos[0],s.pos[2]-p.pos[2])<18);
    // Phase 4: a bot with a grudge against you shows it.
    const grudge=s.team!==p.team&&rivalryLevel(sim,s,p)>=RIVAL.rival;
    botLabels[i].textContent=s===target?'PASS · '+s.id:grudge?s.id+' · RIVAL':s.id;
    botLabels[i].classList.toggle('rival',grudge);
    botLabels[i].classList.toggle('pass-target',s===target);
    botLabels[i].style.borderColor=s.team?'#ff604e':'#569aff';
  });
  for(let i=sim.bots.length;i<botLabels.length;i++)botLabels[i].style.display='none';
  $('scoreboard').classList.toggle('hidden',!match);
  $('intro').classList.toggle('hidden',!!match||fanView);
  $('map-caption').classList.toggle('hidden',!!match);
  $('hits').textContent='YOUR HITS  '+(match?.hits||0);
  $('box-line').textContent=match?sim.skaters.filter(s=>s.boxed).map(s=>'BOX  '+(s.id==='you'?'#9':s.id)+' '+(s.boxed.phase==='seated'?clockText(boxTime(s)):'')).join('   ').trim():'';
  const banner=!!match&&match.phase!=='play'&&(!fanView||match.phase==='final'||(fan.tv&&match.phase==='goal'));
  $('match-banner').classList.toggle('hidden',!banner);
  const drivingNow=driving(sim);
  // Driving, the chase camera puts the Zamboni at the bottom middle, so the banner goes up top.
  $('match-banner').classList.toggle('draw-banner',drawing);
  $('match-banner').classList.toggle('drive-banner',drivingNow);
  // In the box or a fight, a teammate takes the draw: no key to press, no early or late.
  const yours=drawing&&takesDraw(sim);
  $('match-banner').classList.toggle('draw-now',yours&&match.draw.live&&match.draw.reaction===null);
  $('match-banner').classList.toggle('draw-early',yours&&match.draw.reaction<0);
  if(match){
    const seconds=Math.ceil(match.clock),clock=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
    $('score-line').textContent=match.score.join(' – ');
    $('match-clock').textContent=(match.period===4?(match.chaosOT?'OT CHAOS':'OT'):'P'+match.period)+' · '+clock;
    if(banner){
      const team=match.lastScorer===0?'HARBOR':'EMBER';
      const message=drawing&&!yours?(match.draw.live?'Puck down!':'Wait for drop'):drawing?(match.draw.reaction!==null?(match.draw.reaction<0?'Too early!':'Got it!'):match.draw.live?'Draw!':'Wait for drop'):
        match.phase==='goal'?team+' scores!':match.phase==='intermission'?'Intermission':
        match.phase==='stoppage'?(match.stop?.reason==='glass'?'Glass down!':'Net off its pegs!'):
        match.phase==='final'?(match.winner===0?'Harbor wins!':'Ember wins!'):
        match.phase==='attempt'?'Shootout · '+(match.shootout.team===0?'Your attempt':'Ember shooting'):
        'Shootout';
      $('match-kicker').textContent=match.phase==='goal'?(match.scorerId==='you'?'#9  /  YOU':match.scorerId||'BISCUIT BRAWL LIVE'):match.phase==='final'?'FINAL  /  '+match.score.join(' - '):'BISCUIT BRAWL LIVE';
      if(drawing){
        const mate=faceoffCenter(sim,0);
        $('match-kicker').textContent=drawKicker({yours,reacted:match.draw.reaction!==null,touch:touch.visible,pad:padSeen,shootKey:pretty(binds.shoot),teammate:mate&&mate!==sim.player?mate.id:null});
      }
      if(match.phase==='goal'&&match.goalSpeed)$('match-kicker').textContent+='  /  '+match.goalSpeed+' MPH';
      if(match.phase==='goal'&&match.trick)$('match-kicker').textContent+='  /  '+match.trick.toUpperCase();
      if(match.phase==='stoppage'){
        const pen=match.stop?.penalty;
        $('match-kicker').textContent=match.stop?.reason==='glass'?'WHISTLE  /  NEW PANEL GOING IN':
          pen?'GOALTENDER INTERFERENCE  /  '+(pen.player==='you'?'#9  YOU':pen.player):'WHISTLE  /  RESETTING THE NET';
      }
      if(match.phase==='intermission')$('match-kicker').textContent=intermissionKicker(match);
      $('match-message').textContent=drivingNow?Math.round(cleanShare(zam)*100)+'% clean':message;
      $('rematch-btn').classList.toggle('hidden',match.phase!=='final');
    }
  }
  $('pass-target').textContent=target?'PASS TARGET · '+target.id+'  /  A D to lead':'';
  $('pass-target').classList.toggle('hidden',!target);
  if(fanView)$('pass-target').classList.add('hidden');
  mapClock+=dt;if(mapClock>.06){drawMap();mapClock=0}
  $('prompt').classList.toggle('hidden',fanView||!near||sim.mode!=='free');
  if(near)$('prompt-text').textContent='Start '+near.label.toLowerCase();
  $('speed').textContent=Math.round(Math.hypot(p.vel[0],p.vel[2])*2.23693629);
  $('stamina-value').textContent=Math.round(p.stamina*100)+'%';$('stamina-fill').style.width=p.stamina*100+'%';
  const heat=heatState(p);
  $('heat-value').textContent=heat.on?'ON FIRE':Math.round(heat.heat*100)+'%';$('heat-fill').style.width=heat.heat*100+'%';
  $('heat-fill').classList.toggle('on-fire',heat.on);document.body?.classList?.toggle('on-fire',heat.on&&!fanView);
  touch.setDrive?.(fanView?null:drivingNow?'driving':canDrive(sim)?'offer':null);
  updateFightHud(p);
  $('stride').textContent=p.boxed?(p.boxed.phase==='seated'?'IN THE BOX  '+clockText(boxTime(p)):'TO THE BOX'):p.fight?'FIGHTING':p.stickBroken?'NO STICK  /  GO TO BENCH':p.outside?'CLIMBING BACK':dazed(p)?'DAZED':injuryLoad(p)>0?'SHAKEN UP':
    p.fire>0?'ON FIRE':p.exhausted?'RECOVERING':p.sprint?'SPRINTING':Math.hypot(p.vel[0],p.vel[2])>1?'GLIDING':'READY';
  const saved=sim.goalies.find(g=>g.saveAge<1.08&&g.saveKind);
  $('save-pop').classList.toggle('hidden',!saved||drawing||match?.phase==='goal'||match?.phase==='intermission');
  if(saved){
    $('save-name').textContent=saved.saveKind+' save!';
    $('save-info').textContent=(saved.team?'EMBER':'HARBOR')+'  /  '+(saved.leveled?'LEVEL UP  ':'LV ')+saved.level+'  /  '+saved.stops+(saved.stops===1?' SAVE':' SAVES');
  }
  $('earn-timer').textContent='+5 in '+Math.ceil(20-fans.earnClock)+'s';
  $('map-heading-text').textContent=fanView&&!fan.tv?'PARK MAP':'RINK MAP';
  if(fanView){
    const {stall,dist,atCounter}=nearestStall(fan);
    const exterior=Math.abs(fan.z)>32||Math.abs(fan.x)>47;
    $('fan-location').textContent=fan.tv?'Brawl TV':atCounter?stall.name:exterior?'Harbor Plaza':Math.abs(fan.z)<22&&Math.abs(fan.x)<2?'Lower bowl':'Main concourse';
    $('fan-guide').textContent=fan.tv?(walkable()?'Live puck camera  /  T to return':'Live puck camera  /  V for skater view'):atCounter?'Press E to order  /  B for your bag':'WASD walk  /  B phone  /  '+stall.name+' '+Math.ceil(dist)+' m';
    $('tv-btn').textContent=fan.tv?'T / Walk':'T / Live TV';
    $('rotate-btn').classList.toggle('hidden',fan.tv);
    $('throw-btn').textContent='F / Throw  '+fanItems.filter(i=>i.kind==='throw').reduce((n,i)=>n+fans.inventory[i.id],0);
    if(!fan.tv&&Math.abs(fan.x)<1.25&&Math.abs(fan.z)<21.8)$('fan-guide').textContent='Q to face the ice  /  T to follow play';
    if(atCounter&&!fan.tv&&!shopOpen){$('prompt').classList.remove('hidden');$('prompt-text').textContent='Order at '+stall.name}
    else if(!fan.tv&&!exterior&&Math.abs(fan.x)<3&&Math.abs(fan.z)>22){
      $('fan-guide').textContent='Gold gate to plaza  /  Center aisle to ice';
    }
  }
  const checkCharge=checkHeld>.12;
  $('charge').classList.toggle('hidden',sim.chargeTime<.22&&!checkCharge);
  $('charge').querySelector('span').textContent=checkCharge?(p.fight?'HAYMAKER':'BODY CHECK'):'SLAPSHOT';
  $('charge-fill').style.width=(checkCharge?clamp(checkHeld/1.1,0,1):sim.shotCharge)*100+'%';
  const aim=sim.shotDirection(aimSide,pitch);
  const aimPoint=aim.target||add(p.pos,add(mul(aim.dir,10),[0,clamp(.35+pitch*12,0,4),0]));
  const xy=project(aimPoint,vp,w,h);
  $('reticle').classList.toggle('net-aim',!!aim.target);
  if(xy){$('reticle').style.left=xy[0]+'px';$('reticle').style.top=xy[1]+'px'}
  $('reticle').style.display=xy&&!fanView&&sim.owned('you')?'block':'none';
  if(sim.eventTime>0&&(!fanView||fan.tv&&sim.lastEvent!=='Poke check')&&sim.lastEvent!=='Goalie save'&&!(fanView&&sim.lastEvent.startsWith('Draw'))&&!sim.lastEvent.startsWith('Big hit on')&&sim.lastEvent!==lastEvent&&!(match&&sim.lastEvent==='Goal!')){lastEvent=sim.lastEvent;toast(lastEvent)}
  if(sim.eventTime<=0)lastEvent='';
}
// Phase 4: what the intermission banner says about the Zamboni and the coming overtime.
function intermissionKicker(match){
  const z=zamboniFor(sim),key=k=>touch.visible?'TAP '+k:padSeen?'PRESS A':'PRESS '+pretty(binds.interact);
  const next=match.period===4&&match.chaosOT?'SUDDEN DEATH CHAOS NEXT  /  ':match.period===4?'SUDDEN DEATH NEXT  /  ':'';
  if(!z)return next+'BISCUIT BRAWL LIVE';
  if(z.driver==='you')return 'ZAMBONI  /  '+Math.ceil(driveTimeLeft(z))+' s  /  '+key('DONE')+' TO FINISH'+(z.chaos?'  /  CHAOS +'+z.chaos:'');
  if(z.driver==='done')return next+'ZAMBONI  /  +'+(z.coins+z.chaos)+' COINS';
  return next+(canDrive(sim)?'ZAMBONI ON THE ICE  /  '+key('DRIVE')+' TO DRIVE IT':'ZAMBONI ON THE ICE');
}
const clockText=n=>Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
// The fight bars and the challenge keep their place at the top, moved down under a goal
// banner or save callout so neither covers them.
function placeUnderBanners(el){
  if(!el?.style)return;
  el.style.top='';
  if(has(el,'hidden'))return;
  const base=rectOf(el).top,top=belowBanners(base,bannerRects(['match-banner','save-pop']),{gap:10});
  if(top>base)el.style.top=top+'px';
}
// The quick-keys bar shows the fight buttons while you're fighting.
const quickKeysHtml=$('quickkeys')?.innerHTML;let quickFight=null;
function showFightKeys(on,key){
  const bar=$('quickkeys'),sig=on?fightKeys(key).join('|'):'';
  if(!bar||sig===quickFight)return;quickFight=sig;
  bar.innerHTML=on?fightKeys(key).map(([k,label])=>'<span><kbd>'+k+'</kbd> '+label+'</span>').join(''):quickKeysHtml;
  bar.classList.toggle('fight-keys',on);
}
// Phase 3: the fight HUD (balance and wind for both fighters) and the challenge prompt.
function updateFightHud(p){
  const f=fanView||paused?null:fightPrompt(sim),who=id=>id==='you'?'#9  YOU':id||'';
  touch.setFight(f?.kind==='fighting'?'fighting':f?.kind==='incoming'?'incoming':f?.kind==='offer'?'offer':null);
  document.body?.classList.toggle('slowmo',!!f?.slow);
  $('fight-hud').classList.toggle('hidden',f?.kind!=='fighting');
  const key=k=>touch.visible?({shoot:'JAB',check:'HAYMAKER',deke:'DODGE',pass:'GRAB',fight:'FIGHT'})[k]:pretty(binds[k]);
  if(f?.kind==='fighting'){
    $('fight-them').textContent=who(f.other);
    $('fight-me-bar').style.width=Math.round(f.me.balance*100)+'%';$('fight-me-wind').style.width=Math.round(f.me.wind*100)+'%';
    $('fight-them-bar').style.width=Math.round((f.them?.balance??0)*100)+'%';$('fight-them-wind').style.width=Math.round((f.them?.wind??0)*100)+'%';
    $('fight-help').textContent=f.me.grabbedBy?'GRABBED!  '+key('pass')+' to break free':
      touch.visible?'JAB  /  hold HAYMAKER  /  DODGE  /  GRAB':
      key('shoot')+' jab  /  hold '+key('check')+' haymaker  /  '+key('deke')+' dodge  /  '+key('pass')+' grab  /  A D circle';
  }
  placeUnderBanners($('fight-hud'));
  showFightKeys(f?.kind==='fighting',key);
  const prompt=$('fight-prompt');
  const text=f?.kind==='incoming'?who(f.other)+' wants to fight!  '+key('fight')+' to drop the gloves  /  '+Math.ceil(f.timer)+'s, or 10 s minor':
    f?.kind==='outgoing'?'Gloves off?  Waiting on '+who(f.other):
    f?.kind==='offer'?key('fight')+'  Drop the gloves with '+who(f.other):'';
  prompt.textContent=text;prompt.classList.toggle('hidden',!text);prompt.classList.toggle('urgent',f?.kind==='incoming');
  placeUnderBanners(prompt);
}
function frame(now){
  // Up to 0.1 s per frame keeps game time real down to 10 fps; the old .05 cap ran fan view
  // in slow motion below 20 fps. A longer gap (a hidden tab) still doesn't jump the game.
  const dt=last?Math.min(.1,(now-last)/1000):1/60;last=now;
  pollPad(dt);
  if(touch.visible)padMove=[padMove[0]+touch.move[0],padMove[1]+touch.move[1]];
  if(!paused&&(!shopOpen||fanView)&&!menuOpen&&!rotateBlocked()){
    if(fullReplay){
      // The game waits while a full-screen replay plays.
      fullReplay.elapsed+=dt;if(fullReplay.elapsed>=fullReplay.duration)endReplay();
      acc=0;edges.clear();padEdges.clear();
    }else{
      acc+=dt;let steps=0;
      while(acc>=DT&&steps++<12){tick(DT);recorder.record(sim);acc-=DT}
      if(acc>DT)acc=0;
      audio.update(sim,dt);
      watchMoments();
    }
  }else{acc=0;edges.clear()}
  render(dt);requestAnimationFrame(frame);
}
showMatchMenu();
requestAnimationFrame(frame);

