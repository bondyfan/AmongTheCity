import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { climate, sampleClimate } from '../js/climate.js';
import { parkMotion } from '../js/carcontrol.js';
import { makeDrivetrain, drivetrainStep } from '../js/drivetrain.js';
import { engineKind } from '../js/enginekinds.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { driveStep, kindOf } = await import('../js/vehicles.js');
const builds = ['silvia', 'rx7'];
const road = { collide: () => false, surfaceY: () => ({ y: 0, road: true }) };
const right = { gas: 1, brake: true, steer: 1 };
const turn = { gas: 1, steer: 1 };
const angle = c => -Math.atan2(c._lat, c.speed) * 180 / Math.PI;
function weather(name) {
  Object.assign(climate, sampleClimate(Date.UTC(2026, 6, 1),
    { czech: true, origin: { lat: 50, lon: 15 } }, { weather: name, season: 'summer' }));
}
test.beforeEach(() => weather('clear'));
test.afterEach(() => weather('clear'));

function car(kind, kmh = 60) {
  const { len, wid } = kindOf(kind);
  return { kind, len, wid, x: 0, y: 0, z: 0, speed: kmh / 3.6, heading: 0, steer: 0, espEnabled: true };
}
function drive(c, ctl, seconds, hz = 60) {
  for (let i = 0; i < Math.round(hz * seconds); i++) driveStep(c, ctl, 1 / hz, road);
}

for (const kind of builds) {
  test(kind + ' links opposite arcs on throttle with actual sideways travel, countersteer and a clean exit', () => {
    for (const hz of [20, 60, 144]) {
      const c = car(kind);
      assert.equal(kindOf(kind).driveRear, 1);
      drive(c, right, .1, hz);
      assert.ok(c._hbPrev && !c.driveLoad);
      drive(c, turn, 2.5, hz);
      assert.ok(!c._hbPrev && c.driftPower > .95);
      assert.ok(angle(c) > 60 && angle(c) < 80 && c.steer < 0);
      const {x, z} = c;
      drive(c, turn, 1 / hz, hz);
      const heading = Math.atan2(x - c.x, z - c.z);
      assert.ok(Math.cos(c.heading - heading) < .5);
      drive(c, { gas: 1 }, .1, hz);
      drive(c, { gas: 1, steer: -1 }, 4.5, hz);
      assert.ok(angle(c) < -60 && c.steer > 0 && c.slipR > 9);
      assert.ok(c.vGround * 3.6 > 50 && c.vGround * 3.6 < 85);
      drive(c, {}, 2, hz);
      assert.ok(Math.abs(angle(c)) < 1 && !c._drift && !c.driftPower && c.espEnabled);
    }
  });

  test(kind + ' catches the slide with short opposite lock, sustains on throttle and straightens on lift', () => {
    for (const surface of ['clear','rain']) for (const steer of [-1,1]) {
      weather(surface);
      const c = car(kind);
      drive(c, {gas: 1, brake: true, steer}, .22);
      assert.ok(c._hbPrev && !c.driftPower && !c.driveLoad);
      drive(c, {gas: 1, steer}, .23);
      drive(c, {gas: 1}, 1.35);
      const before = angle(c) * steer, wheel = c.steer * steer;
      assert.ok(before > 32 && before < 58 && wheel < 0);
      drive(c, {gas: 1, steer: -steer}, .22);
      assert.ok(c.steer * steer < wheel - .08);
      drive(c, {gas: 1}, .6);
      assert.ok(angle(c) * steer < before - 5 && angle(c) * steer > 12);
      drive(c, {gas: 1}, 2);
      assert.ok(angle(c) * steer > 30 && c.driftPower > .95);
      drive(c, {}, 2);
      assert.ok(Math.abs(angle(c)) < 1 && !c._drift && !c.driftPower);
      drive(c, {gas: 1, steer}, .4);
      assert.ok(!c._drift && !c.driftPower);
    }
  });

  test(kind + ' takes a delayed throttle after a lever tap, backing off reduces slip', () => {
    const c = car(kind);
    drive(c, {brake: true, steer: 1}, .25);
    drive(c, {}, .05);
    drive(c, {gas: 1}, 2);
    assert.ok(angle(c) > 30 && c.driftPower > .95);
    drive(c, {gas: .5}, 1);
    assert.ok(Math.abs(angle(c)) < 10 && c.driftPower <= .5);
  });

  test(kind + ' needs power, speed and steering, and a straight handbrake stop still works', () => {
    for (const condition of [{damage: 1}, {hotwire: true}, {ignition: 'off'}, {ignition: 'cranking'},
      {speed: 4}, {speed: -6}, {crush: {power: .76}}]) {
      const c = Object.assign(car(kind), condition);
      drive(c, right, .6);
      assert.ok(!c._drift && !c.driveLoad && !c.driftPower);
    }
    for (const input of [{ steer: 0 }, { gas: 0 }, { throttle: () => 0 }, { both: true, gas: -1 }]) {
      const c = car(kind);
      drive(c, { ...right, ...input }, .6);
      assert.ok(!c._drift && !c.driveLoad && !c.driftPower);
    }
    const c = car(kind, 120);
    drive(c, right, .2);
    drive(c, turn, 3);
    for (let i = 0; i < 300; i++) {
      driveStep(c, {gas: 1, brake: true}, 1 / 60, road);
      assert.ok(!c.driveLoad && !c.driftPower);
      if (c.vGround > 5) assert.ok(Math.abs(angle(c)) < 85);
    }
    assert.ok(c.vGround < .1 && !c._drift);
  });

  test(kind + ' breaks away earlier and holds a larger angle as the road gets slicker', () => {
    let last = 0;
    for (const surface of ['clear', 'rain', 'snow']) {
      weather(surface);
      const c = car(kind);
      drive(c, right, .2);
      drive(c, {gas: 1}, 3.8);
      assert.ok(angle(c) > last + 2 && angle(c) < 83);
      last = angle(c);
      const slow = car(kind, 34);
      drive(slow, right, .1);
      drive(slow, turn, .1);
      assert.equal(!!slow._drift, surface !== 'clear');
    }
  });

  test(kind + ' feeds wheelspin to the gearbox, holds gear and bounces near redline', () => {
    const c = car(kind);
    const d = makeDrivetrain(engineKind(kind).box, kind);
    const revs = [], gears = new Set(), cuts = new Set();
    for (let i = 0; i < 300; i++) {
      driveStep(c, i < 6 ? right : {gas: 1, steer: 1}, 1 / 60, road);
      drivetrainStep(d, Math.abs(c.speed), c.driveLoad, 1 / 60, c.slip01, c.driftPower);
      if (i > 120) {
        revs.push(d.rpm);
        gears.add(d.gear);
        cuts.add(d.cut);
      }
    }
    assert.equal(gears.size, 1);
    assert.equal(cuts.size, 2);
    assert.ok(Math.max(...revs) > .97 * d.B.redline && Math.min(...revs) > .8 * d.B.redline);
    assert.ok(Math.max(...revs) - Math.min(...revs) > 450);
    parkMotion(c);
    assert.ok(!c._drift && !c.driftPower && !c.driveLoad);
  });
}

test('a light service brake slows progressively without rear lock or powered slip', () => {
  for (const kind of [...builds, 'bmw', 'fabia']) for (const surface of ['clear', 'rain']) {
    weather(surface);
    const cars = [0, -.18, -1].map(gas => {
      const c = car(kind);
      drive(c, { gas, steer: .12 }, .45);
      assert.ok(!c._hbPrev && !c.driveLoad && !c._drift && !c.driftPower);
      return c;
    });
    const [rolling, light, hard] = cars;
    assert.ok(rolling.vGround > light.vGround && light.vGround > hard.vGround);
    assert.equal(light._serviceBrake, .18);
    assert.ok(Math.abs(angle(light)) < 5);
  }
});

test('a long deep slide at low entry speed recovers on lift even on wet asphalt', () => {
  for (const kind of builds) for (const hz of [20, 60, 144]) {
    weather('rain');
    const c = car(kind, 40);
    const ticks = Math.ceil(.22 * hz);
    drive(c, right, ticks / hz, hz);
    drive(c, turn, 6 - ticks / hz, hz);
    assert.ok(angle(c) > 60 && angle(c) < 80);
    drive(c, {}, 2, hz);
    assert.ok(Math.abs(angle(c)) < 4 && !c.driftPower);
  }
});

test('ordinary cars and the three demo cars keep the existing rear lock', () => {
  for (const kind of ['fabia', 'octavia', 'bmw', 'mercedes', 'roadster', 'tesla']) {
    const c = car(kind);
    drive(c, right, 1);
    assert.ok(c._hbPrev && !c.driveLoad && !c._drift && !c.driftPower);
  }
});
