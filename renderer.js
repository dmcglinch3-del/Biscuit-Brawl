const vertex=[
'#version 300 es',
'precision highp float;',
'layout(location=0) in vec3 aPosition;',
'layout(location=1) in vec3 aNormal;',
'layout(location=2) in vec3 aColor;',
'uniform mat4 uVP;',
'out vec3 vPos; out vec3 vNormal; out vec3 vColor;',
'void main(){vPos=aPosition;vNormal=aNormal;vColor=aColor;gl_Position=uVP*vec4(aPosition,1.0);}'
].join('\n');
const fragment=[
'#version 300 es',
'precision highp float;',
'in vec3 vPos; in vec3 vNormal; in vec3 vColor;',
'uniform vec3 uEye; uniform vec3 uFan; uniform float uAlpha;',
'out vec4 outColor;',
'float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}',
'void main(){',
' if(uFan.y>0.0&&vPos.y>uFan.y+.69){',
'   vec2 toEye=normalize(uEye.xz-uFan.xz);',
'   vec2 rel=vPos.xz-uFan.xz;',
'   float depth=dot(rel,toEye);',
'   if(depth>.52 && length(rel-toEye*depth)<1.48+depth*.46){',
'     discard;',
'   }',
' }',
' vec3 n=normalize(vNormal);vec3 l=normalize(vec3(-0.35,0.9,0.35));',
' vec3 view=normalize(uEye-vPos);',
' float diffuse=abs(dot(n,l));',
' float top=max(n.y,0.0);',
' float warm=max(dot(n,normalize(vec3(0.65,0.55,-0.45))),0.0);',
' vec3 lit=vColor*(vec3(0.72,0.72,0.77)+vec3(0.22,0.22,0.20)*diffuse+0.075*top);',
' lit+=vColor*vec3(0.12,0.075,0.035)*warm;',
' float spec=pow(max(dot(n,normalize(l+view)),0.0),32.0);',
' lit+=vec3(0.065,0.085,0.115)*spec;',
' float rim=pow(1.0-max(dot(n,view),0.0),3.0);',
' lit+=vec3(0.025,0.055,0.075)*rim;',
' if(abs(vPos.y)<0.025 && n.y>0.8 && vColor.r>0.65 && vColor.b>vColor.r){',
'   float streak=sin(vPos.x*1.1+sin(vPos.z*1.6))*sin(vPos.z*20.0+sin(vPos.x*2.1));',
'   lit+=0.006*streak+0.06*pow(max(dot(n,normalize(l+view)),0.0),80.0);',
'   vec3 ray=reflect(-view,n);',
'   if(ray.y>0.03){',
'     vec2 hit=vPos.xz+ray.xz*(8.65-vPos.y)/ray.y;',
'     float lampX=abs(mod(hit.x+4.0,8.0)-4.0);',
'     float lampZ=abs(abs(hit.y)-16.0);',
'     float reflection=exp(-lampX*lampX*0.65-lampZ*lampZ*0.9);',
'     reflection*=1.0-smoothstep(29.0,34.0,abs(hit.x));',
'     lit+=vec3(0.13,0.16,0.16)*reflection;',
'   }',
' }',
' float dist=length(uEye-vPos);float fog=smoothstep(28.0,80.0,dist)*0.58;',
' lit=mix(lit,vec3(0.45,0.32,0.46),fog);',
' lit+=(hash(gl_FragCoord.xy)-0.5)*0.003;',
' outColor=vec4(lit,uAlpha);',
'}'
].join('\n');
export class Renderer{
  constructor(canvas){
    this.canvas=canvas;
    const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'high-performance'});
    if(!gl)throw new Error('WebGL 2 is unavailable');
    this.gl=gl;
    const shader=(type,source)=>{
      const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const p=gl.createProgram();
    gl.attachShader(p,shader(gl.VERTEX_SHADER,vertex));gl.attachShader(p,shader(gl.FRAGMENT_SHADER,fragment));
    gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));
    this.program=p;gl.useProgram(p);
    this.vp=gl.getUniformLocation(p,'uVP');this.eye=gl.getUniformLocation(p,'uEye');this.alpha=gl.getUniformLocation(p,'uAlpha');
    this.fan=gl.getUniformLocation(p,'uFan');this.dynamic=this.mesh();
    gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.clearColor(0,0,0,0);
  }
  mesh(){
    const gl=this.gl,vao=gl.createVertexArray(),buffer=gl.createBuffer();
    gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    for(let i=0;i<3;i++){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,3,gl.FLOAT,false,36,i*12)}
    gl.bindVertexArray(null);return {vao,buffer,count:0};
  }
  upload(mesh,batch,usage){
    const gl=this.gl;gl.bindBuffer(gl.ARRAY_BUFFER,mesh.buffer);
    gl.bufferData(gl.ARRAY_BUFFER,batch.data,usage);mesh.count=batch.data.length/9;
  }
  staticMesh(batch){const m=this.mesh();this.upload(m,batch,this.gl.STATIC_DRAW);return m}
  updateMesh(m,batch){this.upload(m,batch,this.gl.STATIC_DRAW)}
  draw(mesh){
    const gl=this.gl;gl.bindVertexArray(mesh.vao);gl.drawArrays(gl.TRIANGLES,0,mesh.count);
  }
  resize(){
    const ratio=Math.min(window.devicePixelRatio||1,1.65);
    const w=Math.max(1,Math.round(this.canvas.clientWidth*ratio)),h=Math.max(1,Math.round(this.canvas.clientHeight*ratio));
    if(this.canvas.width!==w||this.canvas.height!==h){this.canvas.width=w;this.canvas.height=h}
    this.gl.viewport(0,0,w,h);return w/h;
  }
  frame(vp,eye,solid,glass,dynamic,cones=null,fan=null,extras=[]){
    const gl=this.gl;gl.useProgram(this.program);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(this.vp,false,vp);gl.uniform3fv(this.eye,eye);gl.uniform1f(this.alpha,1);
    gl.uniform3fv(this.fan,fan||[0,0,0]);
    this.draw(solid);if(cones)this.draw(cones);
    for(const m of extras)this.draw(m);
    gl.uniform3fv(this.fan,[0,0,0]);
    this.upload(this.dynamic,dynamic,gl.DYNAMIC_DRAW);this.draw(this.dynamic);
    gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);
    gl.uniform1f(this.alpha,.17);this.draw(glass);
    gl.depthMask(true);gl.disable(gl.BLEND);gl.bindVertexArray(null);
  }
}

