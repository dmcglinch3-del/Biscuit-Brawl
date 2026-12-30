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
'uniform vec3 uEye; uniform vec3 uFan; uniform float uAlpha; uniform vec3 uFog;',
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
' lit=mix(lit,uFog,fog);',
' lit+=(hash(gl_FragCoord.xy)-0.5)*0.003;',
' outColor=vec4(lit,uAlpha);',
'}'
].join('\n');
// Phase 2: the Jumbotron. Replays render into a texture that is shown on the center
// scoreboard and in a small inset on screen.
const screenVertex=[
'#version 300 es',
'layout(location=0) in vec3 aPosition;',
'layout(location=1) in vec2 aUV;',
'uniform mat4 uVP;',
'out vec2 vUV;',
'void main(){vUV=aUV;gl_Position=uVP*vec4(aPosition,1.0);}'
].join('\n');
const screenFragment=[
'#version 300 es',
'precision highp float;',
'in vec2 vUV;',
'uniform sampler2D uTex;',
'out vec4 outColor;',
'void main(){',
' vec3 c=texture(uTex,vUV).rgb;',
' vec2 e=abs(vUV-0.5)*2.0;',
' float edge=smoothstep(0.93,1.0,max(e.x,e.y));',
' float scan=0.95+0.05*sin(vUV.y*420.0);',
' outColor=vec4(mix(c*scan*1.08,vec3(0.93,0.73,0.34),edge),1.0);',
'}'
].join('\n');
const IDENTITY=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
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
    this.fan=gl.getUniformLocation(p,'uFan');this.fogAt=gl.getUniformLocation(p,'uFog');this.dynamic=this.mesh();
    // Each arena tints the distance its own way (Harbor Park's sunset purple by default).
    this.fog=[.45,.32,.46];this.sky=[.47,.36,.52];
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
  // A program for textured screens, built only once a replay needs it.
  screens(){
    if(this.screen!==undefined)return this.screen;
    const gl=this.gl;
    try{
      const shader=(type,source)=>{
        const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);
        if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s));
        return s;
      };
      const p=gl.createProgram();
      gl.attachShader(p,shader(gl.VERTEX_SHADER,screenVertex));gl.attachShader(p,shader(gl.FRAGMENT_SHADER,screenFragment));
      gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));
      const vao=gl.createVertexArray(),buffer=gl.createBuffer();
      gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,20,0);
      gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,2,gl.FLOAT,false,20,12);
      gl.bindVertexArray(null);
      this.screen={program:p,vp:gl.getUniformLocation(p,'uVP'),tex:gl.getUniformLocation(p,'uTex'),vao,buffer};
    }catch(e){console.warn('Jumbotron unavailable',e);this.screen=null}
    gl.useProgram(this.program);
    return this.screen;
  }
  // An offscreen picture to render a replay into. Null where the browser can't do it.
  target(w,h){
    const gl=this.gl;
    try{
      if(!this.screens())return null;
      const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      for(const [k,v] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);
      const fb=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);
      const depth=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,depth);
      gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,w,h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
      const ok=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.bindTexture(gl.TEXTURE_2D,null);
      return ok?{fb,tex,w,h}:null;
    }catch(e){console.warn('Jumbotron unavailable',e);return null}
  }
  // quad: four [x,y,z] corners, bottom-left, bottom-right, top-right, top-left.
  drawScreen(vp,tex,quad){
    const s=this.screens();if(!s)return;
    const gl=this.gl,uv=[[0,0],[1,0],[1,1],[0,1]],data=[];
    for(const i of [0,1,2,0,2,3])data.push(...quad[i],...uv[i]);
    gl.useProgram(s.program);gl.uniformMatrix4fv(s.vp,false,vp);
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,tex);gl.uniform1i(s.tex,0);
    gl.bindVertexArray(s.vao);gl.bindBuffer(gl.ARRAY_BUFFER,s.buffer);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.DYNAMIC_DRAW);gl.drawArrays(gl.TRIANGLES,0,6);
    gl.bindVertexArray(null);gl.bindTexture(gl.TEXTURE_2D,null);gl.useProgram(this.program);
  }
  setFog(fog,sky=fog){this.fog=[...fog];this.sky=[...sky]}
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
  frame(vp,eye,solid,glass,dynamic,cones=null,fan=null,extras=[],opts={}){
    const gl=this.gl,target=opts.target;
    gl.bindFramebuffer(gl.FRAMEBUFFER,target?target.fb:null);
    if(target){gl.viewport(0,0,target.w,target.h);gl.clearColor(this.sky[0],this.sky[1],this.sky[2],1)}
    else{gl.viewport(0,0,this.canvas.width,this.canvas.height);gl.clearColor(0,0,0,0)}
    gl.useProgram(this.program);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(this.vp,false,vp);gl.uniform3fv(this.eye,eye);gl.uniform1f(this.alpha,1);
    gl.uniform3fv(this.fan,fan||[0,0,0]);gl.uniform3fv(this.fogAt,this.fog);
    this.draw(solid);if(cones)this.draw(cones);
    for(const m of extras)this.draw(m);
    gl.uniform3fv(this.fan,[0,0,0]);
    this.upload(this.dynamic,dynamic,gl.DYNAMIC_DRAW);this.draw(this.dynamic);
    for(const s of opts.screens||[])this.drawScreen(vp,s.tex,s.quad);
    gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);
    gl.uniform1f(this.alpha,.17);this.draw(glass);
    gl.depthMask(true);gl.disable(gl.BLEND);gl.bindVertexArray(null);
    if(opts.overlay){
      const [x0,y0,x1,y1]=opts.overlay.rect;
      gl.disable(gl.DEPTH_TEST);
      this.drawScreen(IDENTITY,opts.overlay.tex,[[x0,y0,0],[x1,y0,0],[x1,y1,0],[x0,y1,0]]);
      gl.enable(gl.DEPTH_TEST);
    }
    if(target)gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  }
}

