import {add,sub,mul,clamp} from './geometry.js';
import {RINK,constrainPoint} from './rink.js';

export const fanItems=[
  {id:'squid',name:'Ice squid',price:35,kind:'throw',desc:'A soft eight-armed rink souvenir.'},
  {id:'rat',name:'Rink rat',price:25,kind:'throw',desc:'A little celebration for the ice.'},
  {id:'confetti',name:'Confetti burst',price:15,kind:'throw',desc:'A colorful shower over the rink.'},
  {id:'pretzel',name:'Soft pretzel',price:12,kind:'food',desc:'A classic concession snack.'},
  {id:'soda',name:'Rink soda',price:10,kind:'food',desc:'A fizzy drink for the stands.'},
  {id:'beer',name:'Arena beer',price:18,kind:'food',desc:'A virtual concession drink.'}
];
export class FanClub{
  constructor(saved={}){
    this.balance=Number.isFinite(saved.balance)&&saved.balance>=0?Math.floor(saved.balance):120;
    this.inventory={};for(const item of fanItems)this.inventory[item.id]=Math.max(0,Math.floor(Number(saved.inventory?.[item.id])||0));
    this.team=saved.team===1?1:0;this.ledger=Array.isArray(saved.ledger)?saved.ledger.slice(0,6):[{n:120,why:'Welcome bonus'}];
    this.earnClock=0;this.props=[];this.celebrate=0;this.seed=83;
  }
  save(){return {balance:this.balance,team:this.team,ledger:this.ledger,inventory:{...this.inventory}}}
  record(n,why){this.ledger.unshift({n,why});this.ledger.length=Math.min(6,this.ledger.length)}
  earn(n,why='Time on the ice'){n=Math.max(0,Math.floor(n));this.balance+=n;this.record(n,why)}
  cheer(){if(this.celebrate>0)return false;this.celebrate=2;return true}
  buy(id){
    const item=fanItems.find(i=>i.id===id);
    if(!item||this.balance<item.price)return false;
    this.balance-=item.price;this.record(-item.price,item.name);this.inventory[id]++;return true;
  }
  use(id,viewX=0,origin=null,target=null){
    const item=fanItems.find(i=>i.id===id);
    if(!item||!this.inventory[id])return false;
    if(item.kind==='throw'&&this.props.length+(id==='confetti'?45:1)>180)return false;
    const first=this.props.length;
    this.inventory[id]--;this.celebrate=2;
    if(item.kind==='throw'){
      if(id==='confetti'){
        for(let i=0;i<45;i++)this.spawn('chip',viewX,1);
      }else this.spawn(id,viewX,0);
      if(origin&&target)for(const p of this.props.slice(first)){
        const scatter=p.kind==='chip'?4:0;
        const time=1.24+scatter*this.random()*.16;
        p.pos=[...origin];p.flying=true;
        p.vel=[(target[0]-origin[0]+(this.random()-.5)*scatter)/time,
          (.09-origin[1])/time+4.9*time,(target[2]-origin[2]+(this.random()-.5)*scatter)/time];
      }
    }
    return true;
  }
  random(){this.seed=(this.seed*1664525+1013904223)>>>0;return this.seed/4294967296}
  spawn(kind,x,chip){
    const r=()=>this.random();
    if(this.props.length>=180)return;
    this.props.push({kind,pos:[clamp(x+(r()-.5)*chip*3,-24,24),3.8+r()*chip*2,16.3],
      vel:[(r()-.5)*(chip*4+1),1+r()*2+chip*r()*3,-7-r()*3],spin:r()*6,life:kind==='chip'?4:12});
  }
  disrupt(sim){
    if(sim.match&&sim.match.phase!=='play')return '';
    for(const p of this.props){
      if(p.used||p.kind==='chip'||p.pos[1]>.36||p.flying)continue;
      const close=(q,r)=>Math.hypot(q.pos[0]-p.pos[0],q.pos[2]-p.pos[2])<r;
      const skater=sim.skaters.find(s=>!s.ragdoll&&close(s,p.kind==='squid'?1.75:1.2));
      if(skater){
        skater.vel=mul(skater.vel,.28);skater.stun=.34;skater.possessCooldown=.44;
        const puck=sim.owned(skater.id);
        if(puck){puck.owner=null;puck.lock=.4;puck.vel=[2,1.4,4]}
        p.used=true;p.life=.3;
        return (p.kind==='squid'?'Squid snag!  ':'Rat attack!  ')+skater.id;
      }
      const loose=sim.pucks.find(q=>!q.owner&&q.pos[1]<.36&&close(q,.82));
      if(loose){loose.vel[2]+=5;loose.vel[1]=2.3;p.used=true;p.life=.3;return 'Puck deflected!'}
    }
    return '';
  }
  update(dt){
    this.celebrate=Math.max(0,this.celebrate-dt);this.earnClock+=dt;
    let earned=false;
    if(this.earnClock>=20){this.earnClock-=20;this.earn(5,'20 seconds in the arena');earned=true}
    for(const p of this.props){
      p.life-=dt;p.vel[1]-=9.8*dt;p.pos=add(p.pos,mul(p.vel,dt));p.spin+=dt*Math.hypot(p.vel[0],p.vel[2]);
      if(p.pos[1]<.09){if(p.flying){p.flying=false;p.vel=mul(p.vel,.09)}p.pos[1]=.09;p.vel[1]=Math.abs(p.vel[1])*.25;p.vel[0]*=Math.exp(-2*dt);p.vel[2]*=Math.exp(-2*dt)}
      if(!p.flying&&Math.abs(p.pos[2])<RINK.halfWidth-.12)constrainPoint(p.pos,p.vel,.12,.25);
    }
    this.props=this.props.filter(p=>p.life>0);
    return earned;
  }
  draw(b){
    if(this.celebrate>0){
      for(let i=0;i<12;i++){
        const x=(i-5.5)*.7,z=17.2,y=2.2+Math.sin(this.celebrate*7+i*.7)*.2;
        b.tube([x,y-.4,z],[x+.15,y+.3,z-.12],.065,.05,'#d19b65',6);
        b.ellipsoid([x+.15,y+.3,z-.12],[.07,.09,.07],'#d19b65',6,4);
        if(i%3===0)b.box([x+.15,y+.39,z-.12],[.52,.12,.04],'#eab758');
      }
    }
    for(const p of this.props){
      const [x,y,z]=p.pos,a=p.spin,f=[Math.cos(a),0,Math.sin(a)],r=[-Math.sin(a),0,Math.cos(a)];
      const at=(u,v,w)=>add(p.pos,add(mul(f,u),add([0,v,0],mul(r,w))));
      if(p.kind==='chip'){b.box(p.pos,[.065,.025,.10],['#eab758','#e66c58','#69cce0'][Math.floor(p.spin)%3],[f,[0,1,0],r]);continue}
      b.disc(x,.035,z,.25,.19,'#8bb4c4',12);
      if(p.flying){
        for(let j=0;j<6;j++){
          const q=sub(p.pos,mul(p.vel,(j+1)*.017)),size=.082-j*.009;
          b.ellipsoid(q,[size,size,size],j%2?'#ffdb62':'#fafaff',5,3);
        }
      }else b.ring(x,.041,z,.53,.53,.055,p.kind==='squid'?'#c251de':'#ff903f',18);
      if(p.kind==='squid'){
        b.ellipsoid(at(0,.12,0),[.32,.37,.31],'#c651ee',9,6,[f,[0,1,0],r]);
        for(const d of [-1,1]){
          b.ellipsoid([x+d*.107,y+.18,z+.28],[.076,.097,.054],'#fff9dd',6,4);
          b.ellipsoid([x+d*.107,y+.175,z+.32],[.04,.054,.036],'#241032',6,4);
        }
        for(let i=0;i<8;i++){const t=i*Math.PI/4,u=Math.cos(t),w=Math.sin(t);
          b.tube(at(u*.09,0,w*.09),at(u*.46,-.07,w*.46),.086,.038,'#b878cc',5)}
      }else{
        b.ellipsoid(at(0,.08,0),[.22,.12,.13],'#9b7869',9,6,[f,[0,1,0],r]);
        b.ellipsoid(at(.17,.09,0),[.13,.10,.11],'#b99b83',8,5,[f,[0,1,0],r]);
        b.tube(at(-.18,.06,0),at(-.39,.04,.08),.027,.012,'#d3a697',5);
        for(const s of [-1,1])b.ellipsoid(at(.15,.18,s*.075),[.052,.06,.045],'#cfa59c',7,5);
      }
    }
  }
}
