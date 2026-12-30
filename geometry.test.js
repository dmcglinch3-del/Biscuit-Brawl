import test from 'node:test';
import assert from 'node:assert/strict';
import {Batch,add,sub,mul,norm,cross} from './geometry.js';

// The pre-speedup versions, kept here as the reference the fast ones must match.
function refEllipsoid(b,p,s,col,segments=10,rings=7,axes=null){
  const [u,v,w]=axes||[[1,0,0],[0,1,0],[0,0,1]];
  const point=(a,c)=>{
    const n=[Math.cos(c)*Math.cos(a),Math.sin(c),Math.cos(c)*Math.sin(a)];
    return [add(p,add(mul(u,n[0]*s[0]),add(mul(v,n[1]*s[1]),mul(w,n[2]*s[2])))),
      norm(add(mul(u,n[0]/s[0]),add(mul(v,n[1]/s[1]),mul(w,n[2]/s[2]))))];
  };
  for(let j=0;j<rings;j++)for(let i=0;i<segments;i++){
    const a=2*Math.PI*i/segments,c=-Math.PI/2+Math.PI*j/rings,da=2*Math.PI/segments,dc=Math.PI/rings;
    const [p0,n0]=point(a,c),[p1,n1]=point(a+da,c),[p2,n2]=point(a+da,c+dc),[p3,n3]=point(a,c+dc);
    b.tri(p0,p1,p2,col,n0,n1,n2);b.tri(p0,p2,p3,col,n0,n2,n3);
  }
}
function refTube(b,a,c,ra,rb,col,seg=8){
  const axis=norm(sub(c,a)),u=norm(cross(axis,Math.abs(axis[1])>.9?[1,0,0]:[0,1,0])),v=cross(axis,u);
  for(let i=0;i<seg;i++){
    const n=t=>add(mul(u,Math.cos(t)),mul(v,Math.sin(t)));
    const n0=n(2*Math.PI*i/seg),n1=n(2*Math.PI*(i+1)/seg);
    const p0=add(a,mul(n0,ra)),p1=add(a,mul(n1,ra)),p2=add(c,mul(n1,rb)),p3=add(c,mul(n0,rb));
    b.tri(p0,p1,p2,col,n0,n1,n1);b.tri(p0,p2,p3,col,n0,n1,n0);
    b.tri(a,p1,p0,col,mul(axis,-1),mul(axis,-1),mul(axis,-1));
    b.tri(c,p3,p2,col,axis,axis,axis);
  }
}
const same=(x,y)=>{
  assert.equal(x.used,y.used);
  for(let i=0;i<x.used;i++)assert.ok(Math.abs(x.buffer[i]-y.buffer[i])<1e-9,`float ${i}: ${x.buffer[i]} vs ${y.buffer[i]}`);
};
test('fast ellipsoids and tubes build the same triangles as before',()=>{
  let seed=7;const r=()=>(seed=(seed*16807)%2147483647)/2147483647*2-1;
  for(let k=0;k<60;k++){
    const fast=new Batch(),ref=new Batch(),p=[r(),r(),r()],q=[r(),r(),r()+2],seg=4+k%7;
    const axes=k%3?null:[norm([1,r(),0]),[0,1,0],norm([0,r(),1])];
    const s=[.2+Math.abs(r()),.2+Math.abs(r()),.2+Math.abs(r())];
    fast.ellipsoid(p,s,'#c7895a',seg,3+k%5,axes);refEllipsoid(ref,p,s,'#c7895a',seg,3+k%5,axes);
    fast.tube(p,q,.14,.09,'#263656',seg);refTube(ref,p,q,.14,.09,'#263656',seg);
    same(fast,ref);
  }
});
test('drawing through a view of a batch (as actors.js does) still fills that batch',()=>{
  const batch=new Batch(),view=Object.create(batch);
  view.vertex=batch.vertex.bind(batch);
  view.tube([0,0,0],[0,1,0],.1,.1,'#fff',6);view.ellipsoid([0,0,0],[1,1,1],'#fff',6,4);
  assert.equal(batch.used,(6*12+6*4*6)*9);
  assert.ok(!Object.hasOwn(view,'used'),'the view must not keep its own count');
});
