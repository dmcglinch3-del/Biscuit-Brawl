import {add,sub,mul,dot,norm,forward,right,clamp,angleDelta} from './geometry.js';
import {RINK,LIMIT_X,LIMIT_Z} from './rink.js';

import {resetKeeper} from './goalies.js';
import {speedFactor,benchTarget} from './hits.js';
const length = v => Math.hypot(v[0], v[2]);
const flat = v => [v[0], 0, v[2]];
const puck = pos => ({
  pos: [...pos], vel: [0, 0, 0], owner: null, lock: 0, life: 0, lastTouch: null
});

const starts = {
  free: [0, 0, 0],
  targets: [19, 0, 5.5],
  goalie: [19, 0, -5.5],
  passing: [-19, 0, 5.5],
  defense: [-19, 0, -5.5]
};

export function activateStation(sim, mode) {
  if (!Object.hasOwn(starts, mode)) return false;

  const loc = starts[mode];
  sim.mode = mode;
  sim.score = 0;
  sim.shots = 0;
  sim.targetHits = 0;
  sim.targetFlash = 0;
  sim.savesFaced=0;
  sim.stationTimer = 0;
  sim.shootDown = false;
  sim.chargeTime = 0;
  sim.shotCharge = 0;

  const player = sim.player;
  player.pos = [...loc];
  player.vel = [0, 0, 0];
  player.yaw = Math.PI / 2;
  player.side = 1;player.quickRelease=null;
  for(const s of sim.skaters)s.checkCooldown=s.steer=s.recovery=s.strideWeight=s.edge=0;
  player.stickSide = 1;
  player.dekeReturn = 0;
  player.ragdoll=null;player.stun=0;player.turnRate=0;player.drive=0;player.checkPower=0;
  player.stamina = 1;
  player.sprint = false;
  player.exhausted = false;
  player.poke = player.check = player.deke = player.action = player.possessCooldown = 0;

  // Spread pucks in the drill area, leaving the closest puck in reach.
  sim.pucks = Array.from({length: 9}, (_, i) => {
    const a = i * 2.4, r = .85 + Math.sqrt(i) * .9;
    return puck([
      clamp(loc[0] + Math.cos(a) * r, -LIMIT_X+1, LIMIT_X-1), .1,
      clamp(loc[2] + Math.sin(a) * r, -LIMIT_Z+1, LIMIT_Z-1)
    ]);
  });

  const homes = mode === 'passing' || mode === 'defense'
    ? [[-14, 0, 7], [-22, 0, -1], [-12, 0, 1], [-19, 0, -9]]
    : [[5, 0, 4], [-5, 0, -4], [10, 0, 1], [-9, 0, 4]];
  sim.bots.forEach((bot, i) => {
    bot.pos = [...homes[i]];
    bot.home = [...homes[i]];
    bot.vel = [0, 0, 0];
    bot.yaw = bot.team === player.team ? Math.PI / 2 : -Math.PI / 2;
    bot.side = 1;
    bot.stickSide = 1;
    bot.ragdoll=null;bot.stun=0;bot.checkPower=0;
    bot.think = .5 + i * .24;
    bot.aiHold = 0;
    bot.poke = bot.check = bot.deke = bot.action = bot.possessCooldown = 0;
  });

  for(const g of sim.goalies){
    g.pos=[g.goalDir*(RINK.goal-.9),0,0];g.vel=[0,0,0];
    resetKeeper(g,true);
  }

  if (mode === 'defense') {
    // Give the attacking bot a puck so the player can immediately practice a steal.
    const attacker = sim.bots.find(b => b.team !== player.team);
    if (attacker) {
      const p = sim.pucks[0];
      p.owner = attacker.id;
      p.lastTouch = attacker.id;
      p.pos = sim.blade(attacker);
      attacker.aiHold = 0;
    }
  }
  sim.emit(mode === 'free' ? 'Free skate' : 'Drill ready');
  return true;
}

function moveBot(sim, bot, target, dt, facePoint = null, pressure=false) {
  const d = flat(sub(target, bot.pos));
  const distance = length(d);
  const speed = Math.min(pressure?12.2:7.8, distance * (pressure?4:2.3))*speedFactor(bot);
  const desired = mul(norm(d), speed);
  const dv = sub(desired, bot.vel);
  const change = length(dv);
  bot.vel = add(bot.vel, mul(dv, Math.min(1, (pressure?22:13) * dt / (change || 1))));
  bot.pos = add(bot.pos, mul(bot.vel, dt));
  const facing = facePoint ? flat(sub(facePoint, bot.pos)) : bot.vel;
  if (length(facing) > .12) {
    const yaw = Math.atan2(facing[0], facing[2]);
    bot.yaw += angleDelta(bot.yaw, yaw) * Math.min(1, dt * 7);
  }
  bot.stride += dt * (3+length(bot.vel)*.85);
  sim.bound(bot, 23.1, 11.1);
}

function patrol(bot, i, time) {
  return [
    bot.home[0] + Math.sin(time * .48 + i * 1.7) * 2.6,
    0,
    bot.home[2] + Math.cos(time * .65 + i) * 1.9
  ];
}

function teammateFor(sim, bot) {
  // Prefer a clear pass back to the player during the passing drill.
  const p = sim.player;
  return p.team === bot.team ? p : null;
}

export function updateBots(sim, dt) {
  const player = sim.player;
  const playerPuck = sim.owned(player.id);
  const defense = sim.mode === 'defense';
  const passing = sim.mode === 'passing';
  const closestDefender=sim.bots.filter(b=>b.team!==player.team&&!b.ragdoll&&!b.fight&&!sim.owned(b.id))
    .sort((a,b)=>length(sub(a.pos,player.pos))-length(sub(b.pos,player.pos)))[0];

  for (let i = 0; i < sim.bots.length; i++) {
    const bot = sim.bots[i];
    if(bot.ragdoll||bot.stun>0||bot.fight||bot.boxed||bot.challenging)continue;
    if(bot.stickBroken){moveBot(sim,bot,benchTarget(bot),dt);continue}
    const own = sim.owned(bot.id);
    const teammate = bot.team === player.team;
    bot.think = Math.max(0, (bot.think || 0) - dt);
    bot.aiHold = own ? (bot.aiHold || 0) + dt : 0;

    let target = patrol(bot, i, sim.time);
    let face = null,pressure=false;

    if (own) {
      if (passing && teammate) {
        // Face the player and return a pass once the stick has settled.
        const receiver = teammateFor(sim, bot);
        target = receiver
          ? add(receiver.pos, [4 + Math.sin(sim.time * .8 + i), 0, i % 2 ? -3 : 3])
          : target;
        face = receiver?.pos || null;
        if (receiver && bot.aiHold > .75 && bot.think <= 0 &&
            length(sub(receiver.pos, bot.pos)) < 19) {
          const dir = norm(flat(sub(add(receiver.pos, mul(receiver.vel, .28)), bot.pos)));
          sim.shoot(bot, own, dir, clamp(length(sub(receiver.pos, bot.pos)) * 1.6, 9, 23), 0);
          bot.think = 2;
        }
      } else {
        const goal = [teammate ? RINK.goal-1 : -RINK.goal+1, 0, 0];
        target = goal;
        if (length(sub(goal, bot.pos)) < 5 && bot.think <= 0) {
          sim.shoot(bot, own, norm(flat(sub(goal, bot.pos))), 17, .8);
          bot.think = 2;
        }
      }
    } else if (!teammate && playerPuck && (defense || (sim.mode==='free' &&
        length(player.vel)>3 && length(sub(bot.pos,player.pos))<12))) {
      // Close the gap, then commit to a check as the paths converge.
      const gap=length(sub(bot.pos,player.pos));
      // Cut across the skating lane and defend the goal side.
      pressure=bot===closestDefender;
      target=pressure?add(player.pos,add(mul(player.vel,clamp(gap/10,.22,.85)),
        [1.5,0,clamp((bot.pos[2]-player.pos[2])*.22,-1,1)])):
        add(player.pos,add(mul(player.vel,.35),[4,0,i%2?4:-4]));
      face = player.pos;
      if (pressure && gap < 2.7 && bot.think <= 0) {
        if(playerPuck)sim.tryPoke(bot);
        if(playerPuck&&length(bot.vel)>5&&gap<2)sim.tryCheck(bot,.65);
        bot.think = .65;
      }
    } else if (passing && teammate) {
      target = add(player.pos, [
        4.2 + Math.sin(sim.time * .75 + i) * 1.1, 0, i % 2 ? -3.2 : 3.2
      ]);
      target[0] = clamp(target[0], -LIMIT_X+1, LIMIT_X-1);
      target[2] = clamp(target[2], -LIMIT_Z+1, LIMIT_Z-1);
      face = player.pos;
    } else if (defense && !teammate) {
      // Once the attacking bot loses the puck, the nearest opponent recovers it.
      const loose = sim.pucks.filter(p => !p.owner && p.lock <= 0 && p.pos[1] < .65)
        .sort((a, b) => length(sub(a.pos, bot.pos)) - length(sub(b.pos, bot.pos)))[0];
      if (loose && length(sub(loose.pos, bot.pos)) < 5) target = flat(loose.pos);
    }

    const incoming=sim.pucks.find(p=>!p.owner&&p.passTarget===bot.id&&p.lock<=0);
    if(incoming){
      face=incoming.pos;
      const v=flat(incoming.vel),vv=v[0]*v[0]+v[2]*v[2];
      const t=vv?clamp(((bot.pos[0]-incoming.pos[0])*v[0]+(bot.pos[2]-incoming.pos[2])*v[2])/vv,0,.35):0;
      target=add(bot.pos,mul(flat(sub(add(incoming.pos,mul(v,t)),bot.pos)),.45));
    }
    moveBot(sim, bot, target, dt, face,pressure);
  }

}

