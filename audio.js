// Small, synthesized rink effects. Audio starts only after a user gesture.
export class RinkAudio{
  constructor(){this.ctx=null;this.enabled=true;this.stride=0;this.lastImpact=0;this.previous=new WeakMap()}
  unlock(){
    if(!this.enabled)return;
    try{
      if(!this.ctx){
        const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;
        this.ctx=new Audio();
        const n=Math.floor(this.ctx.sampleRate*.45);
        this.noise=this.ctx.createBuffer(1,n,this.ctx.sampleRate);
        const data=this.noise.getChannelData(0);
        for(let i=0;i<n;i++)data[i]=Math.random()*2-1;
      }
      if(this.ctx.state==='suspended')this.ctx.resume().catch(()=>{});
    }catch{}
  }
  toggle(){this.enabled=!this.enabled;if(this.enabled)this.unlock();return this.enabled}
  scrape(duration=.14,volume=.035,freq=1400){
    if(!this.enabled||!this.ctx||this.ctx.state!=='running')return;
    const c=this.ctx,t=c.currentTime,src=c.createBufferSource(),filter=c.createBiquadFilter(),gain=c.createGain();
    src.buffer=this.noise;filter.type='bandpass';filter.frequency.value=freq;filter.Q.value=.8;
    gain.gain.setValueAtTime(.0001,t);gain.gain.exponentialRampToValueAtTime(volume,t+.012);
    gain.gain.exponentialRampToValueAtTime(.0001,t+duration);
    src.connect(filter).connect(gain).connect(c.destination);src.start(t);src.stop(t+duration+.01);
    src.onended=()=>{src.disconnect();filter.disconnect();gain.disconnect()};
  }
  hit(power=1){
    if(!this.enabled||!this.ctx||this.ctx.state!=='running')return;
    const c=this.ctx,t=c.currentTime,osc=c.createOscillator(),g=c.createGain();
    osc.type='triangle';osc.frequency.setValueAtTime(180+power*90,t);
    osc.frequency.exponentialRampToValueAtTime(62,t+.065);
    g.gain.setValueAtTime(.075*power,t);g.gain.exponentialRampToValueAtTime(.0001,t+.10);
    osc.connect(g).connect(c.destination);osc.start(t);osc.stop(t+.11);
    osc.onended=()=>{osc.disconnect();g.disconnect()};
    this.scrape(.055,.045*power,2400);
  }
  slam(power){
    if(!this.enabled||!this.ctx||this.ctx.state!=='running')return;
    this.hit(power);this.scrape(.32,.16*power,470);
    const c=this.ctx,t=c.currentTime,osc=c.createOscillator(),g=c.createGain();
    osc.frequency.setValueAtTime(145,t);osc.frequency.exponentialRampToValueAtTime(43,t+.15);
    g.gain.setValueAtTime(.21*power,t);g.gain.exponentialRampToValueAtTime(.0001,t+.34);
    osc.connect(g).connect(c.destination);osc.start(t);osc.stop(t+.35);
    osc.onended=()=>{osc.disconnect();g.disconnect()};
  }
  update(sim,dt){
    if(!this.enabled||!this.ctx)return;
    const v=Math.hypot(sim.player.vel[0],sim.player.vel[2]);
    this.stride-=dt;this.lastImpact-=dt;
    if(v>2&&this.stride<=0){this.scrape(.14,.018+v*.0016,1050+v*55);this.stride=.33-Math.min(.16,v*.012)}
    for(const p of sim.pucks){
      const old=this.previous.get(p);
      if(old&&!p.owner&&this.lastImpact<=0){
        const impact=old[0]*p.vel[0]+old[2]*p.vel[2];
        if(impact< -20){this.hit(.65);this.lastImpact=.08}
      }
      this.previous.set(p,[...p.vel]);
    }
  }
}

