import test from 'node:test';
import assert from 'node:assert/strict';
import {belowBanners,insetAllowed,fightKeys,drawKicker} from './hud.js';

test('top-centre pieces move under a banner that would cover them',()=>{
  // No banners: stay put.
  assert.equal(belowBanners(118,[]),118);
  // A save callout across the fight bars pushes them below it.
  assert.equal(belowBanners(118,[{top:102,bottom:170,height:68}],{gap:10}),180);
  // A banner far down the screen doesn't count, and a hidden one has no height.
  assert.equal(belowBanners(118,[{top:600,bottom:660,height:60},{top:0,bottom:0,height:0}]),118);
  // The lowest of several wins.
  assert.equal(belowBanners(96,[{top:102,bottom:170,height:68},{top:134,bottom:224,height:90}]),254);
});
test('the Jumbotron inset steps aside for your fight and your challenge',()=>{
  assert.equal(insetAllowed({}),true);
  assert.equal(insetAllowed({fight:{kind:'fighting'}}),false,'the fight bars sit there');
  assert.equal(insetAllowed({fight:{kind:'incoming'}}),false,'answer the challenge first');
  assert.equal(insetAllowed({fight:{kind:'outgoing'}}),false);
  // The offer can share the top: the inset goes under it.
  assert.equal(insetAllowed({fight:{kind:'offer'}}),true);
  // Still no inset at a faceoff, in the goal celebration or walking the concourse.
  assert.equal(insetAllowed({drawing:true}),false);
  assert.equal(insetAllowed({phase:'goal'}),false);
  assert.equal(insetAllowed({fanView:true}),false);
  assert.equal(insetAllowed({fanView:true,tv:true}),true);
});
test('the quick-keys bar lists the fight buttons with your bindings',()=>{
  const names={shoot:'LMB',check:'X',deke:'Q',pass:'RMB'};
  const keys=fightKeys(k=>names[k]);
  assert.deepEqual(keys.map(k=>k[1]),['Jab','Haymaker','Dodge','Grab','Circle']);
  assert.deepEqual(keys[1],['Hold X','Haymaker']);
});
test('the faceoff banner only asks for a key when the draw is yours',()=>{
  assert.equal(drawKicker({yours:true,reacted:false,touch:false,pad:false,shootKey:'LMB'}),'FACEOFF  /  LMB OR SPACE');
  assert.equal(drawKicker({yours:true,reacted:false,touch:true}),'FACEOFF  /  TAP SHOOT');
  assert.equal(drawKicker({yours:true,reacted:true}),'FACEOFF');
  const boxed=drawKicker({yours:false,reacted:false,touch:false,pad:false,shootKey:'LMB',teammate:'MORGAN'});
  assert.equal(boxed,'FACEOFF  /  MORGAN TAKES THE DRAW');
  assert.ok(!/SPACE|TAP|SHOOT/.test(boxed));
});
