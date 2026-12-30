import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

test('standalone bundle starts at the backyard rink, and Harbor Park fan controls work with a mock canvas',()=>{
  const html=readFileSync(new URL('./BiscuitBrawl.html',import.meta.url),'utf8');
  const script=html.match(/<script>\s*([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script,'Build the standalone HTML before running this test');
  const noop=()=>{},listeners={},elements=new Map();let frame;
  const gl=new Proxy({}, {get:(_,k)=>{
    if(k==='getShaderParameter'||k==='getProgramParameter')return ()=>true;
    if(String(k).startsWith('create')||k==='getUniformLocation')return ()=>({});
    if(String(k).toUpperCase()===k)return 1;
    return noop;
  }});
  const ctx=new Proxy({}, {get:()=>noop});
  function element(id){
    const classes=new Set();
    return {id,style:{},children:[],clientWidth:1280,clientHeight:720,width:1280,height:720,
      classList:{add:k=>classes.add(k),remove:k=>classes.delete(k),toggle:(k,v)=>v?classes.add(k):classes.delete(k)},
      getContext:type=>type==='webgl2'?gl:ctx,addEventListener:noop,focus:noop,setAttribute:noop,
      append(...items){this.children.push(...items)},replaceChildren(){this.children=[]},
      querySelector:()=>element('child'),showModal(){this.open=true},close(){this.open=false},
      click(){this.onclick?.()}};
  }
  const document={getElementById(id){if(!elements.has(id))elements.set(id,element(id));return elements.get(id)},
    createElement:tag=>element(tag),addEventListener:noop};
  const window={devicePixelRatio:1,addEventListener:(name,fn)=>(listeners[name]??=[]).push(fn)};
  const storage=new Map(),localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};
  vm.runInNewContext(script,{document,window,navigator:{getGamepads:()=>[]},localStorage,
    requestAnimationFrame:fn=>{frame=fn},setTimeout:noop,clearTimeout:noop,structuredClone,console});
  assert.equal(typeof frame,'function');frame(16);frame(33);
  let now=33;
  const id=k=>document.getElementById(k);
  const down=code=>listeners.keydown.forEach(fn=>fn({code,preventDefault:noop}));
  const up=code=>listeners.keyup.forEach(fn=>fn({code}));
  // Phase 7: the game opens at the backyard rink, where fan view is the broadcast camera
  // and the stands, counters and throws are Harbor Park's.
  // Opening the game doesn't save anything; only a pick in the menu does.
  assert.equal(storage.get('biscuit-arena'),undefined);
  assert.match(id('menu-league').textContent,/BACKYARD/);
  assert.equal(id('fan-view-btn').textContent,'TV view');
  id('spectate-btn').click();frame(now+=20);
  assert.equal(id('fan-location').textContent,'Brawl TV');
  assert.match(id('fan-guide').textContent,/V for skater view/);
  id('shop-btn').click();id('stand-tab').click();
  assert.equal(id('phone-title').textContent,'No stands here');
  id('shop-close').click();
  // Picking Harbor Park in the menu brings back the concourse, and the pick is saved.
  id('arena-harbor-btn').click();
  assert.equal(storage.get('biscuit-arena'),'harbor');
  assert.match(id('menu-league').textContent,/HARBOR PARK/);
  id('spectate-btn').click();frame(now+=20);
  id('shop-btn').click();id('stand-tab').click();
  assert.equal(id('fan-shop').open,true);
  assert.equal(id('phone-title').textContent,'Find a stand');
  id('shop-close').click();
  down('KeyD');for(let i=0;i<16;i++)frame(now+=50);up('KeyD');
  down('KeyE');frame(now+=30);up('KeyE');
  assert.equal(id('phone-title').textContent,'Squid Shack');
  const cards=id('shop-items').children;assert.equal(cards.length,3);
  cards[0].children.at(-1).children[0].click();
  assert.equal(id('fan-balance').textContent,85);
  id('coins-tab').click();assert.equal(id('shop-items').children.length,2);
  id('bag-tab').click();id('shop-items').children[0].children.at(-1).children[0].click();
  assert.equal(id('fan-shop').open,false);
  assert.equal(id('fan-view-btn').textContent,'Skater view');
  frame(now+=20);
  assert.equal(id('fan-location').textContent,'Brawl TV');
  id('start-match-btn').click();
  const message=()=>document.getElementById('match-message').textContent;
  frame(now+=20);assert.equal(message(),'Wait for drop');
  for(let i=0;i<40&&message()!=='Draw!';i++)frame(now+=50);
  assert.equal(message(),'Draw!');
  for(const fn of listeners.keydown)fn({code:'Space',preventDefault:noop});
  for(const fn of listeners.keyup)fn({code:'Space'});
  for(let i=0;i<10;i++)frame(now+=50);
  assert.match(document.getElementById('toast').textContent,/Draw won/);
  assert.equal(document.getElementById('reticle').style.display,'block');
  // Phase 2: R plays the last few seconds back full screen, and Space skips it.
  for(let i=0;i<20;i++)frame(now+=50);
  down('KeyR');up('KeyR');frame(now+=30);
  assert.equal(id('replay-label').textContent,'INSTANT REPLAY');
  for(let i=0;i<20;i++)frame(now+=50);
  assert.match(id('replay-speed').textContent,/REPLAY|SLOW MOTION/);
  assert.ok(parseFloat(id('replay-progress').style.width)>0);
  down('Space');up('Space');frame(now+=30);
  assert.equal(id('replay-label').textContent,'');
  // Your goal celebration can be picked from the pause menu.
  assert.equal(id('celebration-btn').textContent,'Goal celebration: Knee slide');
  id('celebration-btn').click();
  assert.equal(id('celebration-btn').textContent,'Goal celebration: Ride the stick');
  assert.equal(storage.get('rinkside-celebration'),'stick-ride');
  // Phase 4: overtime can be switched between chaos pucks and classic, and the heat meter shows.
  assert.equal(id('overtime-btn').textContent,'Overtime: Chaos pucks');
  id('overtime-btn').click();
  assert.equal(id('overtime-btn').textContent,'Overtime: Classic');assert.equal(storage.get('biscuit-overtime'),'classic');
  id('overtime-btn').click();
  assert.match(id('heat-value').textContent,/%|ON FIRE/);
  // Play out the first period (bots are kept busy by the game itself), then drive the Zamboni.
  for(let i=0;i<4000&&message()!=='Intermission';i++)frame(now+=100);
  assert.equal(message(),'Intermission');
  assert.match(id('match-kicker').textContent,/ZAMBONI ON THE ICE/);
  down('KeyE');frame(now+=30);up('KeyE');
  for(let i=0;i<10;i++)frame(now+=50);
  assert.match(id('match-kicker').textContent,/ZAMBONI  \/  \d+ s/);
  assert.match(message(),/% clean/);
  down('KeyW');for(let i=0;i<20;i++)frame(now+=50);up('KeyW');
  down('KeyE');frame(now+=30);up('KeyE');
  for(let i=0;i<5;i++)frame(now+=50);
  assert.match(id('match-kicker').textContent,/ZAMBONI  \/  \+\d+ COINS|BISCUIT BRAWL LIVE|FACEOFF/);
});
