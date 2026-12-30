import test from 'node:test';
import assert from 'node:assert/strict';
import {sign,signWidth,fitScale,canDraw} from './arena.js';
import {END_WING} from './screens.js';

// Each name sign: text, the room left on its panel, its normal scale and the panel width.
const panels=[
  ['dasher board ad','BISCUIT BRAWL',4.3,.075,5],
  ['dasher board ad','HOCKEY',4.3,.075,5],
  ['end banner, left of the screen','BISCUIT',END_WING.room,.36,END_WING.width],
  ['end banner, right of the screen','BRAWL',END_WING.room,.36,END_WING.width],
  ['plaza gate','BISCUIT BRAWL',7.4,.14,8.5],
  ['plaza gate','PLAZA',7.4,.14,8.5],
];

test('name signs stay inside their panels',()=>{
  for(const [where,txt,room,scale,panel] of panels){
    const s=fitScale(txt,room,scale),boxes=[];
    sign({box:(p,size)=>boxes.push([p[0]-size[0]/2,p[0]+size[0]/2])},txt,[0,0,0],[1,0,0],[0,1,0],s,'#fff');
    const left=Math.min(...boxes.map(b=>b[0])),right=Math.max(...boxes.map(b=>b[1]));
    assert.ok(right-left<=panel,`${txt} on the ${where} is ${(right-left).toFixed(2)} wide on a ${panel} panel`);
    assert.ok(signWidth(txt)*s<=room+1e-9);
  }
});
test('short signs keep their full size',()=>{
  assert.equal(fitScale('HOCKEY',4.3,.075),.075);
  assert.ok(fitScale('BISCUIT BRAWL',4.3,.075)<.075);
});

test('every sign word has a glyph for each letter',()=>{
  // Arena, concourse and stall signs, plus the team names on benches and gates.
  for(const txt of ['BISCUIT BRAWL','HOCKEY','PLAZA','LIVE','HARBOR','EMBER','SQUID SHACK','SNACK BAR'])
    assert.ok(canDraw(txt),`${txt} has a letter the sign font can't draw`);
  for(const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789')assert.ok(canDraw(c),`missing glyph ${c}`);
});
test('backyard bench names sit above the boards, where the ice can read them',async()=>{
  const {BOARD_TOP,BENCH_NAME_Y,BENCH_NAME_SCALE}=await import('./backyard.js');
  for(const txt of ['HARBOR','EMBER']){
    const ys=[];
    sign({box:(p,size)=>ys.push(p[1]-size[1]/2,p[1]+size[1]/2)},txt,[0,BENCH_NAME_Y,0],[1,0,0],[0,1,0],BENCH_NAME_SCALE,'#fff');
    assert.ok(Math.min(...ys)>BOARD_TOP,txt+' bottom row clears the boards: '+Math.min(...ys));
    assert.ok(Math.max(...ys)<1.51,txt+' stays under the team stripe: '+Math.max(...ys));
  }
});
