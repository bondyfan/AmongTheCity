import test from 'node:test';
import assert from 'node:assert/strict';
import { PoliceOrders } from '../js/police-orders.js';
import { tierFor } from '../js/policetune.js';
import { readFile } from 'node:fs/promises';

function pursuit() {
  const spoken = [];
  const ctx = { tier: tierFor(2), pspeed: 5, onFoot: true };
  const orders = new PoliceOrders((text, cue) => spoken.push(cue));
  function step(seconds, contact = true) {
    let allowed = false;
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      if (orders.update(1 / 60, ctx, contact)) allowed = true;
    }
    return allowed;
  }
  return { ctx, orders, spoken, step };
}

test('warnings need observed movement, and a real stop cancels clearance at all levels', () => {
  for (const stars of [2,3,4,5]) {
    const { ctx, spoken, step } = pursuit();
    ctx.tier = tierFor(stars);
    ctx.pspeed = 0;
    assert.equal(step(8), false);
    assert.deepEqual(spoken, ['voice_police_stop']);
    ctx.pspeed = 3.5;
    assert.equal(step(3.2), false);
    assert.deepEqual(spoken, ['voice_police_stop','voice_police_last_warning']);
    assert.equal(step(3), false);
    assert.equal(step(1), true);
    ctx.pspeed = 0;
    assert.equal(step(1), false);
    ctx.pspeed = 4;
    assert.equal(step(6), false);
    assert.equal(spoken.length, 3);
    assert.equal(step(1), true);
    ctx.lying = true;
    assert.equal(step(1), false);
    ctx.lying = false;
    assert.equal(step(2), false);
  }
});

test('a quick handover between patrols keeps the first order but restarts the flight clock', () => {
  const { step, spoken } = pursuit();
  assert.equal(step(2.5), false);
  assert.equal(step(3, false), false);
  assert.equal(step(3), false);
  assert.deepEqual(spoken, ['voice_police_stop']);
  assert.equal(step(.2), false);
  assert.deepEqual(spoken, ['voice_police_stop', 'voice_police_last_warning']);
  assert.equal(step(3), false);
  assert.equal(step(.5), true);
});

test('loss of sight, entering a car, a downgrade, death or losing all stars stop fire', () => {
  const { ctx, step, spoken } = pursuit();
  assert.equal(step(8), true);
  assert.equal(step(4, false), false);
  assert.equal(step(5), false);
  assert.equal(step(2), true);
  assert.equal(spoken.filter(c => c === 'voice_police_stop').length, 2);
  ctx.onFoot = false; ctx.pcar = { speed: -9 }; ctx.pspeed = 9;
  assert.equal(step(6), false);
  assert.equal(spoken.at(-2), 'voice_police_stop_car');
  assert.equal(step(1), true);
  ctx.tier = tierFor(1);
  assert.equal(step(10), false);
  ctx.tier = tierFor(5);
  assert.equal(step(6), false);
  assert.equal(step(1), true);
  ctx.down = true;
  assert.equal(step(1), false);
  ctx.down = false;
  assert.equal(step(6), false);
  assert.equal(step(1), true);
  ctx.tier = null;
  assert.equal(step(1), false);
});

test('the three spoken Czech commands have distinct local audio assets', async () => {
  const clips = await Promise.all(['stop', 'stop_car', 'last_warning'].map(cue =>
    readFile(new URL('../public/assets/sounds/voice_police_' + cue + '.mp3', import.meta.url))));
  assert.ok(clips.every(b => b.length > 10000));
  assert.ok(!clips[0].equals(clips[1]) && !clips[1].equals(clips[2]));
});
