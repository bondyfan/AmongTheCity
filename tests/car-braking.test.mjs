import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { carControls } from '../js/carcontrol.js';
import { climate, sampleClimate } from '../js/climate.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { CAR_KINDS, driveStep, kindOf } = await import('../js/vehicles.js');

const fleet = [...CAR_KINDS, 'semi', 'trolleybus', 'roadster'];
const asphalt = { collide: () => false, surfaceY: () => ({ y: 0, road: true }) };
const grass = { collide: () => false, surfaceY: () => ({ y: 0, road: false }) };
const S = { gas: -1 }, hand = { brake: true };
function car(kind, kmh, world = asphalt) {
  const { len, wid } = kindOf(kind);
  return { kind, len, wid, x: 0, y: 0, z: 0, heading: 0, steer: 0, speed: kmh / 3.6,
    offroad: world === grass ? 1 : 0 };
}
function stop(kind, kmh, ctl, world = asphalt, hz = 60) {
  const c = car(kind, kmh, world);
  for (let frame = 1; frame <= hz * 100; frame++) {
    driveStep(c, ctl, 1 / hz, world);
    assert.ok(c.speed >= 0, kind + ' crossed zero');
    assert.equal(c.espActive, false, 'ESP intervened on a straight');
    if (!c.vGround) return { m: -c.z, s: frame / hz };
  }
  assert.fail(kind + ' never stopped');
}
function weather(name) {
  const options = { season: 'summer', weather: name };
  Object.assign(climate, sampleClimate(Date.UTC(2026, 6, 1), { czech: true, origin: { lat: 50, lon: 15 } }, options));
}
test.afterEach(() => weather('clear'));

test('all cars coast farther and longer than a rear lock, which takes longer than the pedal', () => {
  for (const kind of fleet) for (const kmh of [50, 100, 130]) {
    const free = stop(kind, kmh, {}), foot = stop(kind, kmh, S), rear = stop(kind, kmh, hand);
    for (const k of ['m', 's']) {
      assert.ok(foot[k] < rear[k] * 0.8, kind + ' handbrake too strong');
      assert.ok(rear[k] < free[k] * 0.5, kind + ' handbrake too weak');
    }
    assert.deepEqual(stop(kind, kmh, { gas: 1, brake: true }), rear);
    assert.deepEqual(stop(kind, kmh, { gas: -1, brake: true }), foot);
  }
});

test('dry stopping distances and times are stable at 20, 60 and 144 fps', () => {
  for (const hz of [20, 60, 144]) {
    const foot = stop('octavia', 100, S, asphalt, hz);
    const rear = stop('octavia', 100, hand, asphalt, hz);
    const free = stop('octavia', 100, {}, asphalt, hz);
    assert.ok(foot.m > 31 && foot.m < 34 && foot.s > 2.2 && foot.s < 2.5);
    assert.ok(rear.m > 60 && rear.m < 85 && rear.s > 4 && rear.s < 6);
    assert.ok(free.m > 350 && free.m < 600 && free.s > 30 && free.s < 45);
  }
});

test('opposing keys brake, then S holds until released, including slow rolls and long frames', () => {
  for (const keys of [['KeyW', 'KeyS'], ['ArrowDown', 'ArrowUp'], ['KeyW', 'ArrowDown']]) {
    const ctl = carControls({ keys: new Set(keys), moveZ: 0, moveX: 0 });
    for (const v of [100, 0.1, 0, -20]) {
      const c = car('bmw', v);
      for (let i = 0; i < 80; i++) driveStep(c, ctl, 0.05, asphalt);
      assert.equal(c.speed, 0);
      assert.equal(c.driveLoad, 0);
      const z = c.z;
      for (let i = 0; i < 40; i++) driveStep(c, S, 0.05, asphalt);
      assert.equal(c.z, z);
      driveStep(c, {}, 0.05, asphalt);
      driveStep(c, S, 0.05, asphalt);
      assert.ok(c.speed < 0);
    }
  }
  const touch = carControls({ keys: new Set(), touch: { active: true }, moveZ: 0.5, moveX: -0.5 });
  assert.equal(touch.steer, -0.5);
  assert.ok(stop('octavia', 50, touch).m > 1.5 * stop('octavia', 50, S).m);
});

test('holding S alone stays stopped, with or without fuel, damage or ignition', () => {
  for (const state of [{}, { damage: 1 }, { hotwire: true }, { dry: true }]) {
    const c = Object.assign(car('tesla', 70), state);
    const ctl = { gas: -1, throttle: (c, v) => c.dry ? 0 : v };
    for (let i = 0; i < 300; i++) driveStep(c, ctl, 1 / 60, asphalt);
    assert.equal(c.speed, 0);
    assert.equal(c.driveLoad, 0);
    assert.ok(-c.z > 14 && -c.z < 18);
    driveStep(c, {}, 1 / 60, asphalt);
    driveStep(c, ctl, 1 / 60, asphalt);
    assert.equal(c.speed < 0, !Object.keys(state).length);
  }
});

test('grip affects both brakes on wet asphalt, snow and loose ground', () => {
  for (const kind of ['octavia', 'bmw', 'tesla', 'van', 'roadster']) for (const ctl of [S, hand]) {
    weather('clear');
    const dry = stop(kind, 80, ctl).m;
    const field = stop(kind, 80, ctl, grass).m;
    weather('rain');
    const wet = stop(kind, 80, ctl).m;
    weather('snow');
    const snow = stop(kind, 80, ctl).m;
    assert.ok(wet > dry && snow > wet && field > dry, kind + ' surface grip');
  }
});

test('full braking while steering keeps the rear behind the front', () => {
  for (const surface of ['clear', 'rain', 'snow']) {
    weather(surface);
    for (const kind of fleet) {
      const c = car(kind, 90);
      for (let i = 0; i < 150; i++) {
        driveStep(c, { gas: -1, steer: 1 }, 1 / 20, asphalt);
        if (c.vGround > 5) assert.ok(Math.abs(c._lat) < 0.30 * c.speed, kind + ' spun under braking');
      }
      assert.ok(c.heading < -0.15 && c.vGround < 0.01, kind + ' could not stop and steer');
    }
  }
});

test('ESP counters excess yaw in both directions across the fleet', () => {
  for (const kind of fleet) for (const sign of [-1, 1]) {
    const c = Object.assign(car(kind, 90), { yaw: sign, _lat: 4 * sign });
    const off = { ...c, espEnabled: false };
    driveStep(c, {}, 1 / 60, asphalt);
    driveStep(off, {}, 1 / 60, asphalt);
    assert.ok(c.espActive && !off.espActive);
    assert.ok(Math.abs(c.yaw) < Math.abs(off.yaw), kind + ' wrong yaw correction');
    assert.ok(c.vGround < off.vGround, kind + ' no selective braking');
  }
});

test('ESP backs off for a deliberate handbrake turn and catches the slide on release', () => {
  for (const surface of ['clear', 'rain', 'snow']) {
    weather(surface);
    for (const kind of ['octavia', 'bmw', 'tesla']) for (const world of [asphalt, grass]) {
      const c = car(kind, 90, world);
      for (let i = 0; i < 21; i++) {
        driveStep(c, { gas: 1, brake: true, steer: 1 }, 1 / 60, world);
        assert.equal(c.espActive, false);
        assert.ok(c.slipR > c.slipF);
      }
      const off = { ...c, espEnabled: false };
      let active = false;
      for (let i = 0; i < 240; i++) {
        driveStep(c, {}, 1 / 60, world);
        driveStep(off, {}, 1 / 60, world);
        active ||= c.espActive;
      }
      assert.ok(active && Math.abs(c.heading) < Math.abs(off.heading) * 0.85, kind + ' failed recovery on ' + surface);
      assert.ok(Math.abs(c.yaw) < 0.05 && Math.abs(c._lat) < 0.5, kind + ' still sliding');
    }
  }
});

test('under power on snow, ESP cuts drive, helps a front-drive turn and arrests rear-drive spin', () => {
  weather('snow');
  for (const kind of ['octavia', 'bmw', 'tesla']) {
    const c = car(kind, 90);
    const off = { ...c, espEnabled: false };
    let cut = false;
    for (let i = 0; i < 180; i++) {
      const ctl = { gas: 1, steer: i < 60 ? 1 : 0 };
      driveStep(c, ctl, 1 / 60, asphalt);
      driveStep(off, ctl, 1 / 60, asphalt);
      cut ||= c.espActive && c.driveLoad < 0.999;
    }
    assert.ok(cut, kind + ' never cut drive');
    if (kind === 'octavia') assert.ok(-c.heading > -off.heading * 1.05);
    if (kind === 'bmw') assert.ok(Math.abs(c.heading) < 1 && Math.abs(off.heading) > 2);
    assert.ok(Math.abs(c.yaw) < 0.1, kind + ' still spinning');
  }
});
