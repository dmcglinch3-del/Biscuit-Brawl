import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {isTouchDevice,stickVector,knobOffset,touchLayout,createTouchControls,TOUCH_BUTTONS,TOUCH_HUD} from './touch.js';

// ---------- detection and stick maths ----------

const fakeWin=({coarse=false,hoverNone=false,points=0,search=''}={})=>({
  location:{search},navigator:{maxTouchPoints:points},
  matchMedia:q=>({matches:q==='(pointer: coarse)'?coarse:q==='(hover: none)'?hoverNone:false}),
});
test('touch controls show on coarse-pointer devices and can be forced either way',()=>{
  assert.equal(isTouchDevice(fakeWin({coarse:true})),true);
  assert.equal(isTouchDevice(fakeWin()),false,'desktop mouse');
  assert.equal(isTouchDevice(fakeWin({points:5,hoverNone:true})),true,'touch screen without hover');
  assert.equal(isTouchDevice(fakeWin({points:10})),false,'touch laptop with a mouse waits for a real touch');
  assert.equal(isTouchDevice(fakeWin({search:'?touch=1'})),true);
  assert.equal(isTouchDevice(fakeWin({coarse:true,search:'?a=b&touch=0'})),false);
  assert.equal(isTouchDevice({}),false);assert.equal(isTouchDevice(undefined),false);
});
test('stick reads forward when pushed up, ignores the dead zone and caps at the rim',()=>{
  assert.deepEqual(stickVector(0,0,60),[0,0]);
  assert.deepEqual(stickVector(5,0,60),[0,0],'inside dead zone');
  const up=stickVector(0,-60,60);assert.ok(Math.abs(up[0])<1e-9);assert.ok(Math.abs(up[1]-1)<1e-9);
  const right=stickVector(30,0,60);assert.ok(right[0]>.3&&right[0]<.6);assert.equal(right[1],-0);
  const far=stickVector(300,-300,60);assert.ok(Math.abs(Math.hypot(...far)-1)<1e-9);
  assert.ok(far[0]>0&&far[1]>0);
  assert.deepEqual(knobOffset(10,0,60),[10,0]);
  const k=knobOffset(120,0,60);assert.deepEqual(k,[60,0]);
});

// ---------- layout at common screen sizes ----------

const overlap=(a,b)=>a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h;
// Rough HUD boxes from style.css's body.touch-ui rules, padded a little so near misses fail too.
function hud(w,h){
  const short=h<=TOUCH_HUD.short,tb=short?TOUCH_HUD.topbar:TOUCH_HUD.topbarTall,pad=6;
  const score={x:10-pad,y:0,w:(short?195:245)+2*pad,h:tb+6+(short?50:64)+pad};
  const mw=short?120:150,map={x:w-10-mw-pad,y:0,w:mw+2*pad,h:tb+6+mw*.55+30+pad};
  const intro={x:0,y:0,w:300,h:tb+14+104};
  const tele={x:w/2-75,y:h-8-44,w:150,h:44};
  return {score,map:h<=340?null:map,intro,tele,tb};
}
const phones=[[568,320],[640,360],[667,375],[740,360],[780,360],[812,375],[844,390],[851,393],[896,414],[915,412],[932,430]];
const tablets=[[1024,768],[1080,810],[1180,820],[1194,834],[1366,1024]];
for(const [w,h] of [...phones,...tablets]){
  test('layout fits a '+w+'×'+h+' landscape screen',()=>{
    const L=touchLayout(w,h),boxes=Object.entries(L.rects),H=hud(w,h);
    for(const [name,r] of boxes){
      assert.ok(r.x>=0&&r.y>=0&&r.x+r.w<=w&&r.y+r.h<=h,name+' on screen');
      assert.ok(r.w>=44,name+' at least 44px, the usual smallest comfortable tap target');
      for(const [other,o] of boxes)if(other!==name)assert.ok(!overlap(r,o),name+' clear of '+other);
      assert.ok(!overlap(r,H.score),name+' clear of the scoreboard');
      if(H.map)assert.ok(!overlap(r,H.map),name+' clear of the rink map');
      assert.ok(!overlap(r,H.tele),name+' clear of the stamina meter');
      assert.ok(!overlap(r,L.zone),name+' clear of the stick zone');
    }
    for(const def of TOUCH_BUTTONS)if(def.size!=='small')assert.ok(L.rects[def.action].w>=44,def.action+' is thumb-sized');
    const stick={x:L.rest.x-L.radius,y:L.rest.y-L.radius,w:L.radius*2,h:L.radius*2};
    assert.ok(stick.x>=0&&stick.y>=L.zone.y&&stick.y+stick.h<=h,'resting stick inside its zone');
    assert.ok(!overlap(L.zone,H.score),'stick zone below the scoreboard');
    assert.ok(!overlap(L.zone,H.intro),'stick zone below the practice title and its button');
    assert.ok(!overlap(stick,H.tele),'stick clear of the stamina meter');
    assert.ok(L.zone.h>=L.radius*2+8,'stick zone tall enough for the whole stick');
    // Fan view: USE in the corner, and room in the middle for the fan banner.
    const fan=L.fanUse;
    assert.ok(fan.x+fan.w<=w&&fan.y+fan.h<=h&&fan.x>=w-L.side,'USE fits the right margin');
    assert.ok(w-2*L.side>=260,'room for the fan banner between the controls');
  });
}
test('layout keeps every control on screen in portrait too',()=>{
  for(const [w,h] of [[390,844],[412,915],[768,1024]]){
    const L=touchLayout(w,h),boxes=Object.values(L.rects);
    for(const r of boxes){
      assert.ok(r.x>=0&&r.y>=0&&r.x+r.w<=w&&r.y+r.h<=h);
      for(const o of boxes)if(o!==r)assert.ok(!overlap(r,o));
      assert.ok(!overlap(r,L.zone));
    }
  }
});

// ---------- the control layer with a fake DOM ----------

function fakeDom(width=844,height=390){
  const make=tag=>{
    const listeners={},classes=new Set(),el={tag,style:{setProperty(k,v){this[k]=v}},dataset:{},children:[],parentNode:null,
      clientWidth:0,clientHeight:0,listeners,attrs:{},
      classList:{add:(...k)=>k.forEach(x=>classes.add(x)),remove:(...k)=>k.forEach(x=>classes.delete(x)),
        toggle:(k,v)=>((v??!classes.has(k))?classes.add(k):classes.delete(k)),contains:k=>classes.has(k)},
      set className(v){classes.clear();v.split(/\s+/).filter(Boolean).forEach(x=>classes.add(x))},
      get className(){return [...classes].join(' ')},
      setAttribute(k,v){this.attrs[k]=v},
      append(...items){for(const i of items){i.parentNode=this;this.children.push(i)}},
      insertBefore(item,ref){item.parentNode=this;this.children.splice(Math.max(0,this.children.indexOf(ref)),0,item)},
      addEventListener(name,fn){(listeners[name]??=[]).push(fn)},
      setPointerCapture(){},getBoundingClientRect(){return {left:this.rect?.x||0,top:this.rect?.y||0}},
      dispatch(name,e){
        const event={preventDefault(){},stopPropagation(){this.stopped=true},target:this,...e};
        for(let node=event.target;node;node=node.parentNode){
          for(const fn of node.listeners?.[name]||[])fn(event);
          if(event.stopped)break;
        }
      }};
    return el;
  };
  const body=make('body'),root=make('html'),nav=make('nav'),pause=make('button');
  nav.append(pause);
  const winListeners={};
  const win={innerWidth:width,innerHeight:height,location:{search:''},navigator:{maxTouchPoints:5},
    matchMedia:q=>({matches:q==='(pointer: coarse)'}),addEventListener:(n,f)=>(winListeners[n]??=[]).push(f)};
  const doc={body,documentElement:root,createElement:make,getElementById:id=>id==='pause-btn'?pause:null,addEventListener(){}};
  return {win,doc,canvas:make('canvas'),winListeners,nav};
}
test('buttons, stick and camera drag report through their callbacks',()=>{
  const {win,doc,canvas,winListeners}=fakeDom();
  const log=[],looks=[];
  const t=createTouchControls(win,doc,canvas,{onButton:(a,d)=>log.push(a+(d?'+':'-')),onLook:(x,y)=>looks.push([x,y])});
  assert.equal(t.enabled,true);assert.equal(t.visible,true);
  assert.ok(doc.body.classList.contains('touch-ui'));
  const root=doc.body.children[0],[zone]=root.children;
  const btn=a=>root.children.find(c=>c.dataset.action===a);
  assert.equal(root.children.filter(c=>c.dataset.action).length,TOUCH_BUTTONS.length);
  const L=t.layout();
  assert.equal(btn('shoot').style.left,L.rects.shoot.x+'px');
  // Shoot is held across frames and released when the finger lifts.
  btn('shoot').dispatch('pointerdown',{pointerId:1,pointerType:'touch'});
  assert.ok(btn('shoot').classList.contains('down'));
  btn('pass').dispatch('pointerdown',{pointerId:2,pointerType:'touch'});
  btn('pass').dispatch('pointerup',{pointerId:2,pointerType:'touch'});
  btn('shoot').dispatch('pointerup',{pointerId:1,pointerType:'touch'});
  assert.deepEqual(log,['shoot+','pass+','pass-','shoot-']);
  assert.ok(!btn('shoot').classList.contains('down'));
  // Stick: lands where the finger does, pushing up and right moves forward-right.
  zone.rect=L.zone;
  const x0=L.zone.x+120,y0=L.zone.y+L.zone.h/2;
  zone.dispatch('pointerdown',{pointerId:3,pointerType:'touch',clientX:x0,clientY:y0});
  assert.deepEqual(t.move,[0,0]);
  zone.dispatch('pointermove',{pointerId:3,pointerType:'touch',clientX:x0+L.radius,clientY:y0-L.radius});
  assert.ok(t.move[0]>.6&&t.move[1]>.6,'diagonal push '+t.move);
  assert.ok(Math.hypot(...t.move)<=1+1e-9);
  zone.dispatch('pointermove',{pointerId:9,pointerType:'touch',clientX:0,clientY:0});
  assert.ok(t.move[0]>.6,'another finger does not steal the stick');
  zone.dispatch('pointerup',{pointerId:3,pointerType:'touch'});
  assert.deepEqual(t.move,[0,0]);
  // Camera: a finger on open ice drags the view; a mouse does not.
  canvas.dispatch('pointerdown',{pointerId:4,pointerType:'touch',clientX:400,clientY:200});
  canvas.dispatch('pointermove',{pointerId:4,pointerType:'touch',clientX:430,clientY:190});
  canvas.dispatch('pointerup',{pointerId:4,pointerType:'touch'});
  canvas.dispatch('pointerdown',{pointerId:5,pointerType:'mouse',clientX:0,clientY:0});
  canvas.dispatch('pointermove',{pointerId:5,pointerType:'mouse',clientX:50,clientY:0});
  assert.deepEqual(looks,[[30,-10]]);
  // Fan view keeps only USE, in the corner. Reset lets go of anything held.
  btn('check').dispatch('pointerdown',{pointerId:6,pointerType:'touch'});
  t.setFanView(true);
  assert.equal(log.at(-1),'check-');
  assert.ok(root.classList.contains('fan'));
  assert.equal(btn('interact').style.left,L.fanUse.x+'px');
  assert.ok(doc.documentElement.style['--touch-side']);
  t.setFanView(false);
  assert.equal(btn('interact').style.left,L.rects.interact.x+'px');
  // A controller tucks the buttons away; touching the ice brings them back.
  winListeners.gamepadconnected[0]();
  assert.equal(t.visible,false);assert.ok(root.classList.contains('hidden'));
  assert.ok(doc.body.classList.contains('touch-off'),'the keyboard and speed HUD come back for the controller');
  canvas.dispatch('pointerdown',{pointerId:7,pointerType:'touch',clientX:1,clientY:1});
  assert.equal(t.visible,true);assert.ok(!doc.body.classList.contains('touch-off'));
  // A touch anywhere on the page (the top bar, a menu) brings them back too.
  winListeners.gamepadconnected[0]();
  assert.equal(t.visible,false);
  for(const fn of winListeners.touchstart)fn();
  assert.equal(t.visible,true);
});
test('?touch=0 keeps the controls hidden even after a touch',()=>{
  const {win,doc,canvas,winListeners}=fakeDom();
  win.location.search='?touch=0';
  const t=createTouchControls(win,doc,canvas,{});
  assert.equal(t.visible,false);
  for(const fn of winListeners.touchstart)fn();
  canvas.dispatch('pointerdown',{pointerId:1,pointerType:'touch',clientX:1,clientY:1});
  assert.equal(t.visible,false);assert.ok(!doc.body.classList.contains('touch-ui'));
});
test('desktop pages keep the controls hidden until a real touch',()=>{
  const {win,doc,canvas,winListeners}=fakeDom();
  win.matchMedia=()=>({matches:false});
  const t=createTouchControls(win,doc,canvas,{});
  assert.equal(t.visible,false);assert.ok(!doc.body.classList.contains('touch-ui'));
  winListeners.touchstart[0]();
  assert.equal(t.visible,true);assert.ok(doc.body.classList.contains('touch-ui'));
  assert.deepEqual(createTouchControls(win,{},null).move,[0,0],'no DOM: a harmless stub');
});

// ---------- the built game on a phone ----------

test('the standalone game plays a faceoff and skates with touch only',()=>{
  const html=readFileSync(new URL('./BiscuitBrawl.html',import.meta.url),'utf8');
  const script=html.match(/<script>\s*([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script,'Build the standalone HTML before running this test');
  const noop=()=>{};let frame;
  const gl=new Proxy({}, {get:(_,k)=>{
    if(k==='getShaderParameter'||k==='getProgramParameter')return ()=>true;
    if(String(k).startsWith('create')||k==='getUniformLocation')return ()=>({});
    if(String(k).toUpperCase()===k)return 1;
    return noop;
  }});
  const ctx=new Proxy({}, {get:()=>noop});
  const {win,doc,winListeners}=fakeDom(844,390);
  const elements=new Map();
  const base=doc.createElement;
  doc.createElement=tag=>{
    const el=base(tag);
    Object.assign(el,{clientWidth:844,clientHeight:390,width:844,height:390,getContext:type=>type==='webgl2'?gl:ctx,
      focus:noop,querySelector:()=>doc.createElement('child'),replaceChildren(){this.children=[]},
      showModal(){this.open=true},close(){this.open=false},click(){this.onclick?.()}});
    return el;
  };
  doc.getElementById=id=>{if(!elements.has(id)){const el=doc.createElement('div');el.id=id;elements.set(id,el)}return elements.get(id)};
  doc.getElementById('pause-btn').parentNode=doc.getElementById('nav');
  Object.assign(win,{devicePixelRatio:1});
  const storage=new Map();
  vm.runInNewContext(script,{document:doc,window:win,navigator:{getGamepads:()=>[],maxTouchPoints:5},
    localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},
    requestAnimationFrame:fn=>{frame=fn},setTimeout:noop,clearTimeout:noop,structuredClone,console});
  const id=k=>doc.getElementById(k);
  const root=doc.body.children.find(c=>c.className.includes('touch-controls'));
  assert.ok(root,'touch layer added');assert.ok(doc.body.classList.contains('touch-ui'));
  const btn=a=>root.children.find(c=>c.dataset.action===a);
  let now=16;frame(now);frame(now+=17);
  id('start-match-btn').click();frame(now+=20);
  const message=()=>id('match-message').textContent;
  assert.match(id('match-kicker').textContent,/TAP SHOOT/);
  for(let i=0;i<40&&message()!=='Draw!';i++)frame(now+=50);
  assert.equal(message(),'Draw!');
  btn('shoot').dispatch('pointerdown',{pointerId:1,pointerType:'touch'});frame(now+=20);
  btn('shoot').dispatch('pointerup',{pointerId:1,pointerType:'touch'});
  // A finger lifting anywhere on the page must not count as a mouse release.
  for(const fn of winListeners.pointerup||[])fn({pointerType:'touch',button:0});
  for(let i=0;i<10;i++)frame(now+=50);
  assert.match(id('toast').textContent,/Draw (won|lost)/);
  // Skate with the stick: speed goes up.
  const [zone]=root.children,L=touchLayoutFor(root);
  zone.rect=L.zone;
  const x0=L.zone.x+110,y0=L.zone.y+L.zone.h/2;
  zone.dispatch('pointerdown',{pointerId:2,pointerType:'touch',clientX:x0,clientY:y0});
  zone.dispatch('pointermove',{pointerId:2,pointerType:'touch',clientX:x0,clientY:y0-200});
  // The skater needs a beat to recover after the draw (faceoff grace), then accelerates.
  for(let i=0;i<70;i++)frame(now+=50);
  // Sprinting needs a strong forward input, so only the stick can explain it (without it the skater just glides).
  assert.equal(id('stride').textContent,'SPRINTING');
  assert.ok(Number(id('speed').textContent)>20,'skating at '+id('speed').textContent+' mph');
  zone.dispatch('pointerup',{pointerId:2,pointerType:'touch'});
  const canvas=id('game'),fill=()=>parseFloat(id('charge-fill').style.width)||0;
  // A mouse button held on the ice stays held when a finger lifts somewhere else.
  canvas.dispatch('pointerdown',{pointerId:3,pointerType:'mouse',button:0});
  for(let i=0;i<4;i++)frame(now+=50);
  for(const fn of winListeners.pointerup||[])fn({pointerType:'touch',button:0});
  const early=fill();
  for(let i=0;i<4;i++)frame(now+=50);
  assert.ok(fill()>early&&early>0,'the slapshot keeps charging: '+early+' then '+fill());
  for(const fn of winListeners.pointerup||[])fn({pointerType:'mouse',button:0});
  frame(now+=50);
  // The CHECK button and the X key both held: letting go of one keeps the charge going.
  btn('check').dispatch('pointerdown',{pointerId:4,pointerType:'touch'});
  const key=type=>{for(const fn of winListeners[type]||[])fn({code:'KeyX',key:'x',repeat:false,preventDefault:noop})};
  key('keydown');
  for(let i=0;i<4;i++)frame(now+=50);
  btn('check').dispatch('pointerup',{pointerId:4,pointerType:'touch'});
  const mid=fill();
  for(let i=0;i<4;i++)frame(now+=50);
  assert.ok(fill()>mid,'the X key still holds the check: '+mid+' then '+fill());
  key('keyup');
});
function touchLayoutFor(root){
  const shoot=root.children.find(c=>c.dataset.action==='shoot');
  assert.ok(shoot.style.left,'buttons are placed');
  return touchLayout(844,390);
}
test('the FIGHT button shows only when a fight is on offer, and a fight relabels the buttons',()=>{
  const {win,doc,canvas}=fakeDom();
  const log=[];
  const t=createTouchControls(win,doc,canvas,{onButton:(a,d)=>log.push(a+(d?'+':'-'))});
  const root=doc.body.children[0],btn=a=>root.children.find(c=>c.dataset.action===a);
  assert.ok(btn('fight').classList.contains('off'),'hidden with nothing to fight about');
  t.setFight('offer');
  assert.ok(!btn('fight').classList.contains('off'));assert.equal(btn('fight').textContent,'FIGHT');
  t.setFight('incoming');
  assert.ok(btn('fight').classList.contains('urgent'));assert.equal(btn('fight').textContent,'FIGHT!');
  btn('fight').dispatch('pointerdown',{pointerId:4,pointerType:'touch'});
  assert.deepEqual(log,['fight+']);
  // Starting the fight lets go of the button and turns SHOOT, CHECK, DEKE and PASS into punches.
  t.setFight('fighting');
  assert.deepEqual(log,['fight+','fight-']);
  assert.ok(root.classList.contains('fighting'));assert.ok(btn('fight').classList.contains('off'));
  assert.equal(btn('shoot').textContent,'JAB');assert.equal(btn('deke').textContent,'DODGE');
  assert.equal(btn('pass').textContent,'GRAB');assert.match(btn('check').textContent,/HAY.?MAKER/);
  t.setFight(null);
  assert.equal(btn('shoot').textContent,'SHOOT');assert.ok(!root.classList.contains('fighting'));
});
test('in an intermission USE becomes DRIVE, then DONE while you drive the Zamboni',()=>{
  const {win,doc,canvas}=fakeDom();
  const log=[];
  const t=createTouchControls(win,doc,canvas,{onButton:(a,d)=>log.push(a+(d?'+':'-'))});
  const root=doc.body.children[0],btn=a=>root.children.find(c=>c.dataset.action===a);
  assert.equal(btn('interact').textContent,'USE');
  t.setDrive('offer');
  assert.equal(btn('interact').textContent,'DRIVE');assert.ok(btn('interact').classList.contains('urgent'));
  // DRIVE presses the same interact action as E and the controller's A button.
  btn('interact').dispatch('pointerdown',{pointerId:7,pointerType:'touch'});
  btn('interact').dispatch('pointerup',{pointerId:7,pointerType:'touch'});
  assert.deepEqual(log,['interact+','interact-']);
  t.setDrive('driving');
  assert.equal(btn('interact').textContent,'DONE');assert.ok(root.classList.contains('driving'));
  assert.ok(!btn('interact').classList.contains('urgent'));
  t.setDrive(null);
  assert.equal(btn('interact').textContent,'USE');assert.ok(!root.classList.contains('driving'));
  assert.ok(!btn('interact').classList.contains('drive'));
});
