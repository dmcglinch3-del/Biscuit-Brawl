import test from 'node:test';
import assert from 'node:assert/strict';
import {CELEBRATIONS,signatureFor,nextCelebration,celebrationPose,celebrationCamera,wallSpot} from './celebrations.js';
import {RINK,benchAt} from './rink.js';
import {drawSkater} from './actors.js';
import {Batch} from './geometry.js';
import {makeSkater} from './simulation.js';

const start={pos:[18,0,3],yaw:Math.PI/2,vel:[8,0,1]};
test('every skater has a signature celebration, and yours is your pick',()=>{
  assert.equal(signatureFor('you'),'knee-slide');
  assert.equal(signatureFor('you','glass-jump'),'glass-jump');
  assert.equal(signatureFor('you','moonwalk'),'knee-slide');
  assert.equal(signatureFor('MORGAN'),'stick-ride');assert.equal(signatureFor('SHAW'),'fans');
  let id=CELEBRATIONS[0].id;const seen=new Set();
  for(let i=0;i<CELEBRATIONS.length;i++){seen.add(id);id=nextCelebration(id)}
  assert.equal(seen.size,CELEBRATIONS.length);assert.equal(id,CELEBRATIONS[0].id);
});
test('each celebration draws cleanly from start to finish',()=>{
  for(const {id} of CELEBRATIONS){
    for(let t=0;t<=2.6;t+=.13){
      const c=celebrationPose(id,start,t);
      assert.ok([...c.pos,c.yaw].every(Number.isFinite),id+' at '+t);
      assert.ok(Math.abs(c.pos[2])<RINK.halfWidth&&Math.abs(c.pos[0])<RINK.halfLength,'stays on the ice');
      const s={...makeSkater('you',0,c.pos,c.yaw),vel:c.vel,stride:c.stride,pose:c.pose};
      const b=new Batch();drawSkater(b,s,t,true,0,0,1,c.pose.arms||0);
      assert.ok(b.used>0&&b.data.every(Number.isFinite),id);
      const cam=celebrationCamera(id,c,t);
      assert.ok([...cam.eye,...cam.at].every(Number.isFinite));
      assert.ok(Math.abs(cam.eye[2])<RINK.halfWidth+.01,'the camera stays on the ice side of the glass');
    }
  }
});
test('a knee slide carries on down the ice and comes to a stop on one knee',()=>{
  const a=celebrationPose('knee-slide',start,.05),b=celebrationPose('knee-slide',start,1.6),c=celebrationPose('knee-slide',start,2.4);
  assert.ok(b.pos[0]-a.pos[0]>4,'slides several metres');
  assert.ok(Math.abs(c.pos[0]-b.pos[0])<.01,'then stops');
  assert.equal(b.pose.kneel,1);assert.ok(b.pose.pump>=0);
});
test('riding the stick glides with the blade down, then waves',()=>{
  const c=celebrationPose('stick-ride',start,1.2);
  assert.equal(c.pose.ride,1);assert.equal(c.pose.wave,1);
  assert.ok(c.pos[0]>start.pos[0]+2);
});
test('the glass jump goes up against glass, never into an open bench',()=>{
  const c=celebrationPose('glass-jump',start,1.7);
  assert.ok(c.pos[1]>.6,'up on the glass');
  assert.ok(Math.abs(c.pos[2])>RINK.halfWidth-1);
  // Near Ember's bench the scorer crosses to the far glass instead.
  const near={pos:[6,0,-8],yaw:0,vel:[0,0,-4]},{side,spot}=wallSpot(near.pos);
  assert.equal(side,1);assert.equal(benchAt(spot[0],spot[2]),null);
  assert.ok(celebrationPose('glass-jump',near,1.7).pos[2]>RINK.halfWidth-1);
});
test('celebrating with the fans pounds the glass and gets the crowd going',()=>{
  const early=celebrationPose('fans',start,.5),bang=celebrationPose('fans',start,1.5),late=celebrationPose('fans',start,2.3);
  assert.equal(early.hype,false);assert.equal(bang.hype,true);
  assert.ok(bang.pose.bang>0);assert.equal(late.pose.arms,1);
});
