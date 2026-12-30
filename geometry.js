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
// actors.js draws through Object.create(batch) views; write to the batch that owns the buffer.
function owner(b){while(b&&!Object.hasOwn(b,'buffer'))b=Object.getPrototypeOf(b);return b}
// Unit-sphere grid (rings+1 by segments+1 corners), shared by every ellipsoid with that detail.
const IDENTITY=[[1,0,0],[0,1,0],[0,0,1]],sphereCache=new Map();let scratch=new Float64Array(1024);
function unitSphere(segments,rings){
  const key=segments*1000+rings;let g=sphereCache.get(key);if(g)return g;
  g=new Float64Array((rings+1)*(segments+1)*3);
  for(let j=0;j<=rings;j++)for(let i=0;i<=segments;i++){
    const a=2*Math.PI*i/segments,b=-Math.PI/2+Math.PI*j/rings,k=(j*(segments+1)+i)*3;
    g[k]=Math.cos(b)*Math.cos(a);g[k+1]=Math.sin(b);g[k+2]=Math.cos(b)*Math.sin(a);
  }
  sphereCache.set(key,g);return g;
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
  // Each corner of the grid is computed once and written straight into the buffer.
  // Fan view draws about 130 of these a frame, and the old version, which built four
  // corners per quad from small arrays, cost about as much as every skater put together.
  ellipsoid(p,s,col,segments=10,rings=7,axes=null){
    const [u,v,w]=axes||IDENTITY,c=color(col),g=unitSphere(segments,rings),W=segments+1,count=g.length/3;
    if(scratch.length<count*6)scratch=new Float64Array(count*12);
    const P=scratch;
    for(let k=0;k<count;k++){
      const x=g[k*3],y=g[k*3+1],z=g[k*3+2],sx=x*s[0],sy=y*s[1],sz=z*s[2],nx=x/s[0],ny=y/s[1],nz=z/s[2];
      const o=k*6;
      P[o]=p[0]+u[0]*sx+v[0]*sy+w[0]*sz;P[o+1]=p[1]+u[1]*sx+v[1]*sy+w[1]*sz;P[o+2]=p[2]+u[2]*sx+v[2]*sy+w[2]*sz;
      const a=u[0]*nx+v[0]*ny+w[0]*nz,b=u[1]*nx+v[1]*ny+w[1]*nz,d=u[2]*nx+v[2]*ny+w[2]*nz,l=1/(Math.hypot(a,b,d)||1);
      P[o+3]=a*l;P[o+4]=b*l;P[o+5]=d*l;
    }
    const t=owner(this);let i=t.used;t.reserve(i+rings*segments*54);const buf=t.buffer;
    const put=k=>{const o=k*6;buf[i++]=P[o];buf[i++]=P[o+1];buf[i++]=P[o+2];buf[i++]=P[o+3];buf[i++]=P[o+4];buf[i++]=P[o+5];buf[i++]=c[0];buf[i++]=c[1];buf[i++]=c[2]};
    for(let j=0;j<rings;j++)for(let q=0;q<segments;q++){
      const k0=j*W+q,k1=k0+1,k2=k1+W,k3=k0+W;
      put(k0);put(k1);put(k2);put(k0);put(k2);put(k3);
    }
    t.used=i;
  }
  // Same triangles as before (including the side normals' order), built without temporary arrays.
  tube(a,b,ra,rb,col,seg=8){
    const axis=norm(sub(b,a)),u=norm(cross(axis,Math.abs(axis[1])>.9?[1,0,0]:[0,1,0])),v=cross(axis,u),c=color(col);
    const t=owner(this);let i=t.used;t.reserve(i+seg*108);const buf=t.buffer;
    const put=(x,y,z,nx,ny,nz)=>{buf[i++]=x;buf[i++]=y;buf[i++]=z;buf[i++]=nx;buf[i++]=ny;buf[i++]=nz;buf[i++]=c[0];buf[i++]=c[1];buf[i++]=c[2]};
    const ax=axis[0],ay=axis[1],az=axis[2];
    for(let k=0;k<seg;k++){
      const t0=2*Math.PI*k/seg,t1=2*Math.PI*(k+1)/seg,c0=Math.cos(t0),s0=Math.sin(t0),c1=Math.cos(t1),s1=Math.sin(t1);
      const n0x=u[0]*c0+v[0]*s0,n0y=u[1]*c0+v[1]*s0,n0z=u[2]*c0+v[2]*s0,n1x=u[0]*c1+v[0]*s1,n1y=u[1]*c1+v[1]*s1,n1z=u[2]*c1+v[2]*s1;
      const p0x=a[0]+n0x*ra,p0y=a[1]+n0y*ra,p0z=a[2]+n0z*ra,p1x=a[0]+n1x*ra,p1y=a[1]+n1y*ra,p1z=a[2]+n1z*ra;
      const p2x=b[0]+n1x*rb,p2y=b[1]+n1y*rb,p2z=b[2]+n1z*rb,p3x=b[0]+n0x*rb,p3y=b[1]+n0y*rb,p3z=b[2]+n0z*rb;
      put(p0x,p0y,p0z,n0x,n0y,n0z);put(p1x,p1y,p1z,n1x,n1y,n1z);put(p2x,p2y,p2z,n1x,n1y,n1z);
      put(p0x,p0y,p0z,n0x,n0y,n0z);put(p2x,p2y,p2z,n1x,n1y,n1z);put(p3x,p3y,p3z,n0x,n0y,n0z);
      put(a[0],a[1],a[2],-ax,-ay,-az);put(p1x,p1y,p1z,-ax,-ay,-az);put(p0x,p0y,p0z,-ax,-ay,-az);
      put(b[0],b[1],b[2],ax,ay,az);put(p3x,p3y,p3z,ax,ay,az);put(p2x,p2y,p2z,ax,ay,az);
    }
    t.used=i;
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

