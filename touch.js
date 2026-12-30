// On-screen controls for phones and tablets: a floating move stick on the left,
// action buttons on the right, and a drag on open ice to turn the camera.
// The buttons press the same actions as the keyboard and controller, so game.js
// reads them through its normal bindings; the stick adds to the analog move.

// Actions shown on the right, in the order they are laid out (see touchLayout).
export const TOUCH_BUTTONS=[
  {action:'shoot',label:'SHOOT',size:'big',hold:true},
  {action:'pass',label:'PASS'},
  {action:'deke',label:'DEKE'},
  {action:'check',label:'CHECK',hold:true},
  {action:'poke',label:'POKE'},
  {action:'switch',label:'FLIP'},
  {action:'back',label:'BACK',size:'small',hold:true},
  {action:'interact',label:'USE',size:'small',fan:true},
  // Phase 3: shows only when a fight is on offer (after a big hit) or someone challenges you.
  {action:'fight',label:'FIGHT',size:'small',context:true},
];
// In a fight the same buttons throw punches: the labels change, the actions don't.
export const FIGHT_LABELS={shoot:'JAB',check:'HAY­MAKER',deke:'DODGE',pass:'GRAB'};
// Phase 4: in an intermission USE takes the Zamboni's wheel, then finishes the drive.
export const DRIVE_LABELS={offer:'DRIVE',driving:'DONE'};

// ?touch=1 / ?touch=0 in the address: true or false, or null when the address doesn't say.
export function touchOverride(win){
  try{
    const force=/[?&]touch=([01])/.exec(win?.location?.search||'');
    return force?force[1]==='1':null;
  }catch{return null}
}
// Decide whether to show touch controls. ?touch=1 / ?touch=0 in the address forces it either way.
export function isTouchDevice(win){
  try{
    const force=touchOverride(win);
    if(force!==null)return force;
    if(win?.matchMedia?.('(pointer: coarse)')?.matches)return true;
    return (win?.navigator?.maxTouchPoints||0)>0&&!!win?.matchMedia?.('(hover: none)')?.matches;
  }catch{return false}
}

// Turn a finger offset from the stick centre into a move vector.
// Screen up is forward (+y). Inside the dead zone the stick reads zero; past the rim it reads 1.
export function stickVector(dx,dy,radius,dead=.14){
  const len=Math.hypot(dx,dy);
  if(!(radius>0)||len<1e-6)return [0,0];
  const amount=Math.min(1,len/radius);
  if(amount<=dead)return [0,0];
  const scaled=(amount-dead)/(1-dead);
  return [dx/len*scaled,-dy/len*scaled];
}

// Where the stick's knob sits for a finger offset: it follows the finger up to the rim.
export function knobOffset(dx,dy,radius){
  const len=Math.hypot(dx,dy);
  if(len<=radius||len<1e-6)return [dx,dy];
  return [dx/len*radius,dy/len*radius];
}

// HUD heights used on touch screens; style.css's body.touch-ui rules use the same numbers.
export const TOUCH_HUD={topbar:48,topbarTall:60,short:520};

// Pixel layout for a w × h control layer (the screen inside the safe area).
// Returns the stick zone, the stick's rest spot and a rect for every button,
// all as {x,y,w,h} from the layer's top-left corner.
export function touchLayout(w,h){
  const vmin=Math.min(w,h),short=h<=TOUCH_HUD.short;
  const clampSize=(v,lo,hi)=>Math.round(Math.max(lo,Math.min(hi,v)));
  const margin=clampSize(vmin*.035,10,26),gap=clampSize(vmin*.024,8,14);
  const big=clampSize(vmin*.18,64,96),mid=clampSize(vmin*.125,46,66),small=clampSize(vmin*.105,44,54);
  const top=short?TOUCH_HUD.topbar:TOUCH_HUD.topbarTall;
  const rects={};
  const put=(action,x,y,size)=>{rects[action]={x:Math.round(x),y:Math.round(y),w:size,h:size}};
  // Bottom row: SHOOT in the corner, PASS and DEKE to its left, lined up on SHOOT's lower edge.
  const shootX=w-margin-big,shootY=h-margin-big;
  put('shoot',shootX,shootY,big);
  const rowY=h-margin-mid-Math.round((big-mid)*.15);
  put('pass',shootX-gap-mid,rowY,mid);
  put('deke',shootX-2*gap-2*mid,rowY,mid);
  // Second row: CHECK over SHOOT, POKE over PASS, FLIP over DEKE.
  const row2=Math.min(shootY,rowY)-gap-mid;
  put('check',shootX+(big-mid)/2,row2,mid);
  put('poke',shootX-gap-mid,row2,mid);
  put('switch',shootX-2*gap-2*mid,row2,mid);
  // Small row: BACK and USE above CHECK and POKE.
  const row3=row2-gap-small;
  put('back',shootX+(big-small)/2,row3,small);
  put('interact',shootX-gap-mid+(mid-small)/2,row3,small);
  put('fight',shootX-2*gap-2*mid+(mid-small)/2,row3,small);
  // In fan view only USE shows, so it takes SHOOT's corner.
  const fanUse={x:w-margin-mid,y:h-margin-mid,w:mid,h:mid};
  // Stick: floats wherever a finger lands in the lower-left zone, rests in the corner.
  const radius=clampSize(vmin*.15,50,84),base=radius*2;
  const zoneTop=Math.round(Math.max(h*.45,top+125,0));
  const zone={x:0,y:Math.min(zoneTop,h-base-2*margin),w:Math.round(Math.min(w*.42,360)),h:0};
  zone.h=h-zone.y;
  const rest={x:margin+radius,y:h-margin-radius};
  // Room each side keeps clear in fan view (stick on the left, USE on the right),
  // so the bottom-centre fan banner can sit between them.
  const side=Math.max(base,mid)+2*margin;
  return {w,h,margin,gap,big,mid,small,radius,zone,rest,rects,fanUse,side,top,
    clusterTop:Math.min(...Object.values(rects).map(r=>r.y))};
}

// Builds the control layer and wires it to callbacks:
//   onButton(action,isDown)  a button went down or up
//   onLook(dx,dy)            a finger dragged on open ice (pixels)
// Returns {enabled, move, setFanView(on), show(), hide(), reset(), layout()}.
export function createTouchControls(win,doc,canvas,{onButton=()=>{},onLook=()=>{},enabled=isTouchDevice(win)}={}){
  const api={enabled:false,move:[0,0],fan:false,visible:false,fight:null,drive:null,
    setFanView(){},setFight(){},setDrive(){},show(){},hide(){},reset(){},layout(){return null}};
  if(!doc?.createElement||!doc.body)return api;
  const root=doc.createElement('div');root.id='touch-controls';root.className='touch-controls hidden';
  root.setAttribute('aria-hidden','true');
  const zone=doc.createElement('div');zone.className='touch-zone';
  const base=doc.createElement('div');base.className='touch-stick';
  const knob=doc.createElement('div');knob.className='touch-knob';
  base.append(knob);zone.append(base);root.append(zone);
  const buttons={};
  const down=new Map();// pointerId -> action
  for(const def of TOUCH_BUTTONS){
    const b=doc.createElement('div');
    b.className='touch-btn touch-'+def.action+(def.size?' '+def.size:'')+(def.fan?' fan-ok':'');
    b.dataset.action=def.action;b.textContent=def.label;
    if(def.context)b.classList.add('off');
    root.append(b);buttons[def.action]=b;
  }
  doc.body.append(root);
  let fsBtn=null;
  const fsTarget=doc.documentElement;
  if(doc.fullscreenEnabled&&fsTarget?.requestFullscreen){
    fsBtn=doc.createElement('button');fsBtn.id='fullscreen-btn';fsBtn.textContent='Full screen';
    fsBtn.className='touch-only';
    fsBtn.onclick=()=>{
      if(doc.fullscreenElement)doc.exitFullscreen?.();
      else Promise.resolve(fsTarget.requestFullscreen({navigationUI:'hide'})).then(()=>win.screen?.orientation?.lock?.('landscape')).catch(()=>{});
    };
    const pause=doc.getElementById('pause-btn');
    if(pause?.parentNode)pause.parentNode.insertBefore(fsBtn,pause);
    doc.addEventListener('fullscreenchange',()=>{fsBtn.textContent=doc.fullscreenElement?'Exit full':'Full screen'});
  }
  let L=null,stickId=null,origin=null,lookId=null,lookLast=null;

  const px=v=>v+'px';
  function place(el,r){el.style.left=px(r.x);el.style.top=px(r.y);el.style.width=px(r.w);el.style.height=px(r.h)}
  function setKnob(dx,dy){knob.style.transform='translate(-50%,-50%) translate('+dx+'px,'+dy+'px)'}
  function placeStick(cx,cy){
    base.style.left=px(cx-L.radius);base.style.top=px(cy-L.radius-L.zone.y);
    base.style.width=base.style.height=px(L.radius*2);
  }
  function layout(){
    const w=root.clientWidth||win.innerWidth,h=root.clientHeight||win.innerHeight;
    L=touchLayout(w,h);
    place(zone,L.zone);
    for(const def of TOUCH_BUTTONS)place(buttons[def.action],api.fan&&def.fan?L.fanUse:L.rects[def.action]);
    if(stickId===null){placeStick(L.rest.x,L.rest.y);setKnob(0,0)}
    doc.documentElement.style.setProperty('--touch-side',px(L.side));
    doc.documentElement.style.setProperty('--touch-cluster-top',px(L.clusterTop));
    return L;
  }
  function release(action){
    for(const [id,a] of down)if(a===action)down.delete(id);
    buttons[action].classList.remove('down');
    onButton(action,false);
  }
  function endStick(){
    stickId=null;origin=null;api.move=[0,0];base.classList.remove('active');
    if(L){placeStick(L.rest.x,L.rest.y);setKnob(0,0)}
  }
  function reset(){
    for(const action of new Set(down.values()))release(action);
    down.clear();endStick();lookId=null;lookLast=null;
  }

  // Buttons: one finger per button, held until that finger lifts or slides off-screen.
  root.addEventListener('pointerdown',e=>{
    const action=e.target?.dataset?.action;
    if(!action)return;
    e.preventDefault();e.stopPropagation();
    if([...down.values()].includes(action))return;
    down.set(e.pointerId,action);
    try{e.target.setPointerCapture?.(e.pointerId)}catch{}
    buttons[action].classList.add('down');
    onButton(action,true);
  });
  const lift=e=>{
    const action=down.get(e.pointerId);
    if(action){e.preventDefault?.();release(action)}
    if(e.pointerId===stickId)endStick();
  };
  root.addEventListener('pointerup',lift);
  root.addEventListener('pointercancel',lift);
  root.addEventListener('lostpointercapture',lift);
  root.addEventListener('contextmenu',e=>e.preventDefault());

  // Stick: the base jumps to the finger (kept inside the zone), the knob follows.
  zone.addEventListener('pointerdown',e=>{
    if(stickId!==null||!L)return;
    e.preventDefault();e.stopPropagation();
    stickId=e.pointerId;
    try{zone.setPointerCapture?.(e.pointerId)}catch{}
    const r=zone.getBoundingClientRect?.()||{left:L.zone.x,top:L.zone.y};
    // Stick centre in zone coordinates, kept far enough from the edges that the whole base shows.
    const cx=Math.max(L.radius+4,Math.min(L.zone.w-L.radius-4,e.clientX-r.left));
    const cy=Math.max(L.radius+4,Math.min(L.zone.h-L.radius-4,e.clientY-r.top));
    origin={x:r.left+cx,y:r.top+cy};
    placeStick(cx,cy+L.zone.y);base.classList.add('active');
    moveStick(e);
  });
  function moveStick(e){
    const dx=e.clientX-origin.x,dy=e.clientY-origin.y;
    api.move=stickVector(dx,dy,L.radius);
    const k=knobOffset(dx,dy,L.radius);setKnob(k[0],k[1]);
  }
  zone.addEventListener('pointermove',e=>{if(e.pointerId===stickId&&origin){e.preventDefault();moveStick(e)}});
  zone.addEventListener('pointerup',lift);
  zone.addEventListener('pointercancel',lift);
  zone.addEventListener('lostpointercapture',e=>{if(e.pointerId===stickId)endStick()});

  // Camera: drag a finger on open ice.
  canvas?.addEventListener?.('pointerdown',e=>{
    if(e.pointerType!=='touch')return;
    if(!api.visible&&api.enabled)api.show();
    e.preventDefault();
    if(lookId!==null)return;
    lookId=e.pointerId;lookLast=[e.clientX,e.clientY];
    try{canvas.setPointerCapture?.(e.pointerId)}catch{}
  });
  canvas?.addEventListener?.('pointermove',e=>{
    if(e.pointerId!==lookId||!lookLast)return;
    e.preventDefault();
    const dx=e.clientX-lookLast[0],dy=e.clientY-lookLast[1];lookLast=[e.clientX,e.clientY];
    if(dx||dy)onLook(dx,dy);
  });
  const endLook=e=>{if(e.pointerId===lookId){lookId=null;lookLast=null}};
  canvas?.addEventListener?.('pointerup',endLook);
  canvas?.addEventListener?.('pointercancel',endLook);

  function show(){
    api.enabled=true;api.visible=true;
    doc.body.classList.add('touch-ui');doc.body.classList.remove('touch-off');root.classList.remove('hidden');layout();
  }
  // Hidden for a controller: touch-off brings back the HUD that touch-ui tucks away
  // (speed, quick keys, controls button) while keeping the phone-sized layout.
  function hide(){reset();api.visible=false;root.classList.add('hidden');doc.body.classList.add('touch-off')}
  function setFanView(on){
    api.fan=!!on;root.classList.toggle('fan',api.fan);doc.body.classList.toggle('touch-fan',api.fan);
    reset();if(api.visible)layout();
  }
  // null, 'offer' (you can challenge), 'incoming' (you're challenged) or 'fighting'.
  function setFight(state){
    state=state||null;if(state===api.fight)return;
    const was=api.fight;api.fight=state;
    root.classList.toggle('fighting',state==='fighting');
    buttons.fight.classList.toggle('off',state!=='offer'&&state!=='incoming');
    buttons.fight.classList.toggle('urgent',state==='incoming');
    buttons.fight.textContent=state==='incoming'?'FIGHT!':'FIGHT';
    for(const def of TOUCH_BUTTONS)if(FIGHT_LABELS[def.action])
      buttons[def.action].textContent=state==='fighting'?FIGHT_LABELS[def.action]:def.label;
    // Going into or out of a fight lets go of everything, so a held SHOOT doesn't jab.
    if((was==='fighting')!==(state==='fighting'))reset();
  }
  // null, 'offer' (the Zamboni is out and you can drive it) or 'driving'. The stick steers
  // and throttles; USE reads DRIVE, then DONE.
  function setDrive(state){
    state=state||null;if(state===api.drive)return;
    api.drive=state;
    buttons.interact.textContent=DRIVE_LABELS[state]||'USE';
    buttons.interact.classList.toggle('drive',!!state);
    buttons.interact.classList.toggle('urgent',state==='offer');
    root.classList.toggle('driving',state==='driving');
  }
  Object.assign(api,{show,hide,reset,setFanView,setFight,setDrive,layout});
  win.addEventListener?.('resize',()=>{if(api.visible)layout()});
  win.addEventListener?.('orientationchange',()=>{if(api.visible)setTimeout(layout,250)});
  // A controller takes over: tuck the buttons away until the screen is touched again.
  win.addEventListener?.('gamepadconnected',()=>{if(api.visible)hide()});
  // A touchscreen laptop or a phone the media queries missed: show on a real touch.
  // This also brings the controls back after a controller, wherever the screen is touched.
  // ?touch=0 in the address always wins.
  const forcedOff=touchOverride(win)===false;
  win.addEventListener?.('touchstart',()=>{if(!api.visible&&!forcedOff)show()},{passive:true});
  if(enabled)show();
  return api;
}
