import test from 'node:test';
import assert from 'node:assert/strict';
import {FanClub,fanItems} from './fans.js';
test('fan purchases, use and persistence conserve tokens',()=>{
  const f=new FanClub();
  assert.equal(f.buy('squid'),true);assert.equal(f.balance,85);
  assert.equal(f.use('squid',4),true);assert.equal(f.props.length,1);
  assert.equal(f.use('squid'),false);
  const restored=new FanClub(f.save());assert.equal(restored.balance,85);assert.equal(restored.inventory.squid,0);
  assert.equal(restored.buy('missing'),false);
  restored.balance=0;assert.equal(restored.buy('beer'),false);
});
test('concessions and confetti work and earned tokens accumulate',()=>{
  const f=new FanClub();f.buy('beer');assert.equal(f.use('beer'),true);assert.equal(f.props.length,0);
  f.buy('confetti');f.use('confetti');assert.equal(f.props.length,45);
  const before=f.balance;assert.equal(f.update(20),true);assert.equal(f.balance,before+5);
  assert.ok(fanItems.every(i=>i.price>0));
});
