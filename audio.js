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
  tone(freq,end,duration,volume,type='sine',delay=0){
    if(!this.enabled||!this.ctx||this.ctx.state!=='running')return;
    const c=this.ctx,t=c.currentTime+delay,osc=c.createOscillator(),g=c.createGain();
    osc.type=type;osc.frequency.setValueAtTime(freq,t);osc.frequency.exponentialRampToValueAtTime(end,t+duration);
    g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(volume,t+.01);
    g.gain.exponentialRampToValueAtTime(.0001,t+duration);
    osc.connect(g).connect(c.destination);osc.start(t);osc.stop(t+duration+.02);
    osc.onended=()=>{osc.disconnect();g.disconnect()};
  }
  // Phase 1: breaking glass, the referee's whistle, a crowd roar and a snapping stick.
  shatter(){
    this.slam(1.2);this.scrape(.5,.2,5200);this.scrape(.8,.12,7800);
    for(let i=0;i<7;i++)this.tone(2600+i*730,1800+i*400,.07+i*.02,.05,'triangle',.04+i*.045);
  }
  whistle(){this.tone(2950,2900,.55,.07,'square');this.tone(3150,3100,.55,.035,'square')}
  roar(power=1){this.scrape(1.6,.09*power,650);this.scrape(1.3,.05*power,1300)}
  snap(){this.scrape(.06,.18,3200);this.tone(900,240,.07,.09,'sawtooth')}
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

