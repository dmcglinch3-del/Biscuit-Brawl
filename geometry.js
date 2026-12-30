export const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
export const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
export const mul=(a,k)=>[a[0]*k,a[1]*k,a[2]*k];
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const norm=a=>mul(a,1/(Math.hypot(...a)||1));
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const mix=(a,b,t)=>a+(b-a)*t;
export const forward=y=>[Math.sin(y),0,Math.cos(y)];
// Screen-right for a camera looking along forward(y).
export const right=y=>[-Math.cos(y),0,Math.sin(y)];
export const angleDelta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
export function perspective(fov,aspect,near,far){
  const f=1/Math.tan(fov/2),nf=1/(near-far);
  return new Float32Array([f/aspect,0,0,0, 0,f,0,0, 0,0,(far+near)*nf,-1, 0,0,2*far*near*nf,0]);
}
export function lookAt(eye,at){
  const z=norm(sub(eye,at)),x=norm(cross([0,1,0],z)),y=cross(z,x);
  return new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,eye),-dot(y,eye),-dot(z,eye),1]);
}
export function matmul(a,b){
  const c=new Float32Array(16);
  for(let j=0;j<4;j++)for(let i=0;i<4;i++)for(let k=0;k<4;k++)c[j*4+i]+=a[k*4+i]*b[j*4+k];
  return c;
}
export function project(p,m,w,h){
  const v=[0,0,0,0];for(let i=0;i<4;i++)v[i]=m[i]*p[0]+m[4+i]*p[1]+m[8+i]*p[2]+m[12+i];
  if(v[3]<=0)return null;const x=v[0]/v[3],y=v[1]/v[3],z=v[2]/v[3];
  return z<-1||z>1||Math.abs(x)>1.15||Math.abs(y)>1.15?null:[(x*.5+.5)*w,(-y*.5+.5)*h];
}
const colorCache=new Map();
export function color(hex){
  if(Array.isArray(hex))return hex;
  if(colorCache.has(hex))return colorCache.get(hex);
  const n=parseInt(hex.replace('#',''),16),c=[(n>>16&255)/255,(n>>8&255)/255,(n&255)/255];
  colorCache.set(hex,c);return c;
}
// All geometry is batched into interleaved position, normal and color vertices.
export class Batch{
  constructor(){this.buffer=new Float32Array(16384);this.used=0}
  get data(){return this.buffer.subarray(0,this.used)}
  reserve(size){
    if(size<=this.buffer.length)return;
    const next=new Float32Array(Math.max(size,this.buffer.length*2));next.set(this.buffer);this.buffer=next;
  }
  vertex(p,n,c){
    let i=this.used;this.reserve(i+9);const v=this.buffer;
    v[i++]=p[0];v[i++]=p[1];v[i++]=p[2];v[i++]=n[0];v[i++]=n[1];v[i++]=n[2];v[i++]=c[0];v[i++]=c[1];v[i++]=c[2];this.used=i;
  }
  // Apply one rigid transform to a previously built local mesh.
  stamp(mesh,o,axes){
    const [r,u,f]=axes;let i=this.used;this.reserve(i+mesh.length);const v=this.buffer;
    for(let j=0;j<mesh.length;j+=9){
      const x=mesh[j],y=mesh[j+1],z=mesh[j+2],a=mesh[j+3],b=mesh[j+4],c=mesh[j+5];
      v[i++]=o[0]+x*r[0]+y*u[0]+z*f[0];v[i++]=o[1]+x*r[1]+y*u[1]+z*f[1];v[i++]=o[2]+x*r[2]+y*u[2]+z*f[2];
      v[i++]=a*r[0]+b*u[0]+c*f[0];v[i++]=a*r[1]+b*u[1]+c*f[1];v[i++]=a*r[2]+b*u[2]+c*f[2];
      v[i++]=mesh[j+6];v[i++]=mesh[j+7];v[i++]=mesh[j+8];
    }
    this.used=i;
  }
  tri(a,b,c,col,na=null,nb=null,nc=null){
    col=color(col);const n=na&&nb&&nc?null:norm(cross(sub(b,a),sub(c,a)));
    this.vertex(a,na||n,col);this.vertex(b,nb||n,col);this.vertex(c,nc||n,col);
  }
  quad(a,b,c,d,col,n=null){this.tri(a,b,c,col,n,n,n);this.tri(a,c,d,col,n,n,n)}
  box(p,s,col,axes=null){
    const [u,v,w]=axes||[[1,0,0],[0,1,0],[0,0,1]];
    const at=(a,b,c)=>add(p,add(mul(u,a*s[0]/2),add(mul(v,b*s[1]/2),mul(w,c*s[2]/2))));
    const q=[at(-1,-1,-1),at(1,-1,-1),at(1,1,-1),at(-1,1,-1),at(-1,-1,1),at(1,-1,1),at(1,1,1),at(-1,1,1)];
    [[0,3,2,1],[4,5,6,7],[0,4,7,3],[1,2,6,5],[3,7,6,2],[0,1,5,4]].forEach(f=>this.quad(...f.map(i=>q[i]),col));
  }
  ellipsoid(p,s,col,segments=10,rings=7,axes=null){
    const [u,v,w]=axes||[[1,0,0],[0,1,0],[0,0,1]];
    const point=(a,b)=>{
      const n=[Math.cos(b)*Math.cos(a),Math.sin(b),Math.cos(b)*Math.sin(a)];
      return [add(p,add(mul(u,n[0]*s[0]),add(mul(v,n[1]*s[1]),mul(w,n[2]*s[2])))),
        norm(add(mul(u,n[0]/s[0]),add(mul(v,n[1]/s[1]),mul(w,n[2]/s[2]))))];
    };
    for(let j=0;j<rings;j++)for(let i=0;i<segments;i++){
      const a=2*Math.PI*i/segments,b=-Math.PI/2+Math.PI*j/rings,da=2*Math.PI/segments,db=Math.PI/rings;
      const [p0,n0]=point(a,b),[p1,n1]=point(a+da,b),[p2,n2]=point(a+da,b+db),[p3,n3]=point(a,b+db);
      this.tri(p0,p1,p2,col,n0,n1,n2);this.tri(p0,p2,p3,col,n0,n2,n3);
    }
  }
  tube(a,b,ra,rb,col,seg=8){
    const axis=norm(sub(b,a)),u=norm(cross(axis,Math.abs(axis[1])>.9?[1,0,0]:[0,1,0])),v=cross(axis,u);
    for(let i=0;i<seg;i++){
      const n=t=>add(mul(u,Math.cos(t)),mul(v,Math.sin(t)));
      const n0=n(2*Math.PI*i/seg),n1=n(2*Math.PI*(i+1)/seg);
      const p0=add(a,mul(n0,ra)),p1=add(a,mul(n1,ra)),p2=add(b,mul(n1,rb)),p3=add(b,mul(n0,rb));
      this.tri(p0,p1,p2,col,n0,n1,n1);this.tri(p0,p2,p3,col,n0,n1,n0);
      this.tri(a,p1,p0,col,mul(axis,-1),mul(axis,-1),mul(axis,-1));
      this.tri(b,p3,p2,col,axis,axis,axis);
    }
  }
  disc(x,y,z,rx,rz,col,n=32){
    for(let i=0;i<n;i++){
      const a=i*2*Math.PI/n,b=(i+1)*2*Math.PI/n;
      this.tri([x,y,z],[x+rx*Math.cos(a),y,z+rz*Math.sin(a)],[x+rx*Math.cos(b),y,z+rz*Math.sin(b)],col,[0,1,0],[0,1,0],[0,1,0]);
    }
  }
  ring(x,y,z,rx,rz,width,col,n=64){
    for(let i=0;i<n;i++){
      const a=i*2*Math.PI/n,b=(i+1)*2*Math.PI/n;
      const p=(t,r,s)=>[x+r*Math.cos(t),y,z+s*Math.sin(t)];
      this.quad(p(a,rx,rz),p(b,rx,rz),p(b,rx-width,rz-width),p(a,rx-width,rz-width),col,[0,1,0]);
    }
  }
  line(a,b,width,col){
    const d=norm([b[0]-a[0],0,b[2]-a[2]]),s=mul([-d[2],0,d[0]],width/2);
    this.quad(add(a,s),add(b,s),sub(b,s),sub(a,s),col,[0,1,0]);
  }
}

