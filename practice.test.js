import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation} from './simulation.js';
import {activateStation,updateBots} from './practice.js';
import {updateGoalies} from './goalies.js';

test('station activation resets player, input and drill state', () => {
  const sim = new Simulation();
  sim.player.vel = [4, 0, 2];
  sim.player.stamina = .2;
  sim.player.exhausted = true;
  sim.chargeTime = .6;
  sim.shots = 8;
  assert.equal(activateStation(sim, 'targets'), true);
  assert.equal(sim.mode, 'targets');
  assert.deepEqual(sim.player.vel, [0, 0, 0]);
  assert.equal(sim.player.stamina, 1);
  assert.equal(sim.player.exhausted, false);
  assert.equal(sim.chargeTime, 0);
  assert.equal(sim.shots, 0);
  assert.equal(sim.pucks.length, 9);
});

test('invalid station leaves the session unchanged', () => {
  const sim = new Simulation();
  assert.equal(activateStation(sim, 'missing'), false);
  assert.equal(sim.mode, 'free');
});

test('defense drill starts with an opposing puck carrier', () => {
  const sim = new Simulation();
  activateStation(sim, 'defense');
  const carrier = sim.bots.find(b => b.team !== sim.player.team);
  assert.ok(sim.owned(carrier.id));
  assert.equal(sim.owned(carrier.id).lastTouch, carrier.id);
});

test('passing partner returns a puck to the player', () => {
  const sim = new Simulation();
  activateStation(sim, 'passing');
  const partner = sim.bots.find(b => b.team === sim.player.team);
  sim.pucks[0].owner = partner.id;
  sim.pucks[0].lastTouch = partner.id;
  partner.think = 0;
  partner.aiHold = 1;
  updateBots(sim, 1 / 120);
  assert.equal(sim.pucks[0].owner, null);
  assert.equal(sim.pucks[0].lastTouch, partner.id);
  assert.ok(Math.hypot(...sim.pucks[0].vel) > 0);
});

test('goalie tracks an incoming shot within the crease', () => {
  const sim = new Simulation();
  activateStation(sim, 'goalie');
  sim.pucks[0].pos = [18, .1, 1];
  sim.pucks[0].vel = [15, 0, 1];
  const before = sim.goalie.pos[2];
  for (let i = 0; i < 120; i++) updateGoalies(sim, 1 / 120);
  assert.ok(sim.goalie.pos[2] > before);
  assert.ok(Math.abs(sim.goalie.pos[2]) <= 1.1);
  for (const bot of sim.bots) {
    assert.ok(bot.pos.every(Number.isFinite));
    assert.ok(Math.abs(bot.pos[0]) <= 23.1);
    assert.ok(Math.abs(bot.pos[2]) <= 11.1);
  }
});

