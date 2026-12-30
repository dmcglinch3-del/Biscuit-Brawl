import {add,sub,mul,forward,right,clamp} from './geometry.js';

// Short-lived ice chips make edges, stops and collisions legible at speed.
export class IceEffects{
  constructor(){this.bursts=[];this.chips=[];this.shards=[];this.budget=new Map();this.seed=4271}
  random(){this.seed=(this.seed*1664525+1013904223)>>>0;return this.seed/4294967296}
  spray(pos,vel,count,spread){
    for(let i=0;i<count&&this.chips.length<320;i++){
      const r=()=>this.random();
      this.chips.push({pos:[pos[0]+(r()-.5)*.3,Math.max(.045,pos[1]),pos[2]+(r()-.5)*.3],
        vel:[vel[0]+(r()-.5)*spread,vel[1]+r()*spread*.65,vel[2]+(r()-.5)*spread],
        life:.18+r()*.42,size:.012+r()*.033});
    }
  }
  update(sim,dt){
    this.bursts=this.bursts.filter(b=>(b.age+=dt)<.56);
    for(const hit of sim.impacts.splice(0)){
      this.bursts.push({...hit,age:0,scale:clamp(hit.power/12,.75,1.42),phase:this.random()*6.28});
      this.spray(add(hit.pos,[0,.08,0]),add(mul(hit.dir,1.4),[0,1.1,0]),Math.min(65,Math.round(hit.power*5)),5);
    }
    // Broken glass: tumbling shards burst out from the panel and settle on ice and seats.
    for(const s of (sim.shatters||[]).splice(0)){
      for(let i=0;i<70&&this.shards.length<220;i++){
        const r=()=>this.random(),out=s.pos[2]>0?1:-1;
        this.shards.push({pos:[s.pos[0]+(r()-.5)*2.3,1.3+r()*1.7,s.pos[2]+(r()-.5)*.2],
          vel:[s.dir[0]*2+(r()-.5)*5,r()*4.5,out*(1.5+r()*6)-(r()<.3?out*7:0)],
          spin:(r()-.5)*20,angle:r()*6.28,size:.06+r()*.16,life:2.5+r()*2.5});
      }
    }
    for(const q of this.shards){
      q.life-=dt;q.vel[1]-=9.8*dt;q.pos=add(q.pos,mul(q.vel,dt));q.angle+=q.spin*dt;
      if(q.pos[1]<.04){q.pos[1]=.04;q.vel=[q.vel[0]*.5,0,q.vel[2]*.5];q.spin*=.4}
    }
    this.shards=this.shards.filter(q=>q.life>0);
    for(const s of sim.skaters){
      const speed=Math.hypot(s.vel[0],s.vel[2]);
      if(s.ragdoll||speed<3)continue;
      const f=forward(s.yaw),r=right(s.yaw);
      const lateral=Math.abs(s.vel[0]*r[0]+s.vel[2]*r[2]);
      const rate=clamp((speed-3)*1.5+lateral*5,0,55);
      const n=(this.budget.get(s.id)||0)+rate*dt;
      this.budget.set(s.id,n%1);
      if(n>=1){
        const pos=add(s.pos,add(mul(f,-.15),[0,.05,0]));
        this.spray(pos,add(mul(s.vel,-.24),[0,.25,0]),Math.floor(n),1.2+lateral*.25);
      }
    }
    for(const c of this.chips){
      c.life-=dt;c.vel[1]-=9.8*dt;c.pos=add(c.pos,mul(c.vel,dt));
      if(c.pos[1]<.035){c.pos[1]=.035;c.vel[1]=0;c.vel[0]*=.8;c.vel[2]*=.8}
    }
    this.chips=this.chips.filter(c=>c.life>0);
  }
  draw(b){
    for(const hit of this.bursts){
      const t=hit.age/.56,fade=(1-t),k=hit.scale;
      const [x,,z]=hit.pos,r=(.35+2.7*(1-fade**3))*k;
      b.ring(x,.049,z,r,r,.16*fade,'#ff7634',36);
      b.ring(x,.051,z,r*.92,r*.92,.11*fade,'#fff5a0',36);
      b.ring(x,.048,z,r*.75,r*.75,.13*fade,'#24caff',36);
      // Splinters of ice and short gold streaks radiate from the shoulder.
      for(let i=0;i<32;i++){
        const a=hit.phase+i*2.4,y=(i%7-2)*.25;
        const v=[Math.sin(a),y,Math.cos(a)];
        const center=[x,.95-t*t*.9,z];
        const d=k*(.27+(1.65+(i%4)*.32)*(1-fade**2));
        const tip=add(center,mul(v,d)),tail=add(center,mul(v,d-(.42+i%4*.18)*fade*k));
        const radius=(.05+.026*(i%3))*fade*k;
        if(tip[1]<.03)continue;
        b.tube(tail,tip,radius,.003,['#ff6020','#fff990','#26c7ff','#fffef9'][i%4],4);
      }
    }
    for(const q of this.shards){
      const [x,y,z]=q.pos,d=q.size,c=Math.cos(q.angle)*d,s=Math.sin(q.angle)*d;
      b.tri([x-c,y,z-s],[x+c,y+s*.6,z+s],[x+s*.4,y+d,z-c*.4],'#c9eefa');
    }
    for(const c of this.chips){
      const [x,y,z]=c.pos,d=c.size;
      b.tri([x-d,y,z],[x+d,y,z],[x,y+d,z+d],'#d0edf3');
      b.tri([x-d,y,z],[x,y+d,z+d],[x,y,z-d],'#a4d2df');
    }
  }
}
