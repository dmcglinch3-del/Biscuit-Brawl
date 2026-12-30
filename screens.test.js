import test from 'node:test';
import assert from 'node:assert/strict';
import {updateCamera} from './camera.js';
import {perspective,lookAt,matmul,forward,sub} from './geometry.js';
import {RINK} from './rink.js';
import {jumbotronScreens,screenInView,insetSpot,quadNormal,CENTER_HUNG,END_SCREEN,SCREEN_ASPECT} from './screens.js';

const W=1600,H=900,TOP=.092*H,quads=jumbotronScreens();
// The skater camera settled behind a skater at (x,z) heading along yaw; `back` m/s of backward
// skating lifts it, `pitch` is the aim the player has dialed in.
function view(x,z,yaw,{back=0,pitch=0}={}){
  const f=forward(yaw),player={pos:[x,0,z],vel:[-f[0]*back,0,-f[2]*back],yaw,side:1,stickSide:1};
  const state={lookYaw:yaw};let v;for(let i=0;i<120;i++)v=updateCamera(state,player,pitch,1/30);
  return {...v,vp:matmul(perspective(Math.PI/3.05,W/H,.08,125),lookAt(v.eye,v.at))};
}
// Does the segment a-b pass through the box at c with half sizes h?
function crosses(a,b,c,h){
  let t0=0,t1=1;
  for(let k=0;k<3;k++){
    const d=b[k]-a[k],lo=c[k]-h[k],hi=c[k]+h[k];
    if(Math.abs(d)<1e-9){if(a[k]<lo||a[k]>hi)return false;continue}
    let u=(lo-a[k])/d,w=(hi-a[k])/d;if(u>w)[u,w]=[w,u];
    t0=Math.max(t0,u);t1=Math.min(t1,w);if(t0>t1)return false;
  }
  return true;
}

test('skating toward either end, an arena screen is in full view below the top bar',()=>{
  for(const yaw of [Math.PI/2,-Math.PI/2])for(let x=-24;x<=24;x+=6)for(const z of [-10,-5,0,5,10]){
    const v=view(x,z,yaw),r=screenInView(quads,v.vp,v.eye,W,H,TOP);
    assert.ok(r,`no screen in view heading ${yaw>0?'+x':'-x'} from x ${x}, z ${z}`);
    assert.ok(r.x1-r.x0>=60,`screen only ${(r.x1-r.x0).toFixed(0)} px wide from x ${x}, z ${z}`);
  }
});
test('the old side-facing screens alone were never in view from the skater camera',()=>{
  const old=[1,-1].map(s=>[[-s*1.7,8.18,s*1.615],[s*1.7,8.18,s*1.615],[s*1.7,9.42,s*1.615],[-s*1.7,9.42,s*1.615]]);
  for(const yaw of [Math.PI/2,-Math.PI/2])for(let x=-24;x<=24;x+=6){
    const v=view(x,0,yaw);assert.equal(screenInView(old,v.vp,v.eye,W,H,TOP),null);
  }
});
test('the center-hung box never comes between the skater camera and the ice',()=>{
  const c=CENTER_HUNG,box={c:[0,c.y,0],h:[c.half+.06,c.height/2+.07,c.half+.06]};
  let highest=0;
  for(const opts of [{},{back:9},{back:9,pitch:.42},{pitch:-.16}])
    for(let x=-26;x<=26;x+=4)for(const z of [-10,0,10])for(const yaw of [0,Math.PI/2,Math.PI,-Math.PI/2]){
      const {eye}=view(x,z,yaw,opts);highest=Math.max(highest,eye[1]);
      // Skaters stand up to 2 m tall and a lifted puck peaks near 3.3 m.
      for(let tx=-29;tx<=29;tx+=2)for(let tz=-12;tz<=12;tz+=2)for(const ty of [.05,1,2,3.3])
        assert.ok(!crosses(eye,[tx,ty,tz],box.c,box.h),`box hides (${tx}, ${ty}, ${tz}) from a camera at ${eye.map(n=>n.toFixed(1))}`);
    }
  assert.ok(c.y-c.height/2-highest>=.2,`box bottom ${(c.y-c.height/2).toFixed(2)} m, camera up to ${highest.toFixed(2)} m`);
  assert.ok(END_SCREEN.x-END_SCREEN.width/SCREEN_ASPECT>RINK.halfLength,'end screens hang outside the rink');
});
test('every screen faces into the arena and keeps the replay picture\'s shape',()=>{
  assert.equal(quads.length,6);
  for(const q of quads){
    const c=q.reduce((a,p)=>a.map((s,k)=>s+p[k]/4),[0,0,0]),n=quadNormal(q);
    // A step out in front of each screen is still over the ice or the stands, not behind the arena.
    const front=c.map((v,k)=>v+n[k]*6);
    assert.ok(Math.abs(front[0])<46&&Math.abs(front[2])<31,'faces into the arena');
    assert.ok(Math.abs(n[1])<1e-9,'stands upright');
    const wide=Math.hypot(...sub(q[1],q[0])),tall=Math.hypot(...sub(q[3],q[0]));
    assert.ok(Math.abs(wide/tall-SCREEN_ASPECT)<1e-6);
  }
});
test('the replay inset slides beside an arena screen instead of covering it',()=>{
  const inset={x0:630,x1:970,y0:75,y1:220};
  assert.deepEqual(insetSpot(inset,null,1600),inset,'no screen in view: stays put');
  assert.deepEqual(insetSpot(inset,{x0:1100,x1:1200,y0:150,y1:200},1600),inset,'not in the way: stays put');
  const screen={x0:760,x1:900,y0:140,y1:210};
  const left=insetSpot(inset,screen,1600);
  assert.ok(left.x1<=screen.x0-14&&left.x1-left.x0===340&&left.y0===75,'slides left of it');
  const right=insetSpot(inset,screen,1600,[{x0:20,x1:500,y0:80,y1:160}]);
  assert.ok(right.x0>=screen.x1+14,'slides right when the scoreboard is in the way');
  const blocks=[{x0:20,x1:500,y0:80,y1:160},{x0:1100,x1:1580,y0:80,y1:220}];
  assert.deepEqual(insetSpot(inset,screen,1600,blocks),inset,'a small screen with no room: stays put');
  assert.equal(insetSpot(inset,{x0:700,x1:960,y0:120,y1:215},1600,blocks),null,'a big screen with no room: the inset gives way');
});
