import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import { climate } from '../js/climate.js';
import { carControls } from '../js/carcontrol.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { Scene } = await import('three');
const { Vehicles, kindOf, driveStep } = await import('../js/vehicles.js');
const { SkidMarks } = await import('../js/skidmarks.js');
const { RainTyres } = await import('../js/rain-tyres.js');
const { offroadWheels } = await import('../js/offroad-contact.js');
const { damageCar } = await import('../js/shot-car.js');

const road = { collide: () => false, surfaceY: () => ({ y: 0, road: true }) };
const dt = 1 / 60;
const keys = (...codes) => carControls({ keys: new Set(codes), moveX: 0,
  moveZ: Number(codes.includes('KeyS')) - Number(codes.includes('KeyW')) });
const hold = keys('KeyW', 'Space'), lever = keys('Space'), gas = keys('KeyW');
const saved = { ...climate };
test.afterEach(() => Object.assign(climate, saved));

function fixture(t, kind, wet = 0) {
  Object.assign(climate, { wet, rain: wet, snow: 0, flakes: 0 });
  const scene = new Scene(), fleet = new Vehicles(scene);
  const car = fleet.add(kind, 0, 0, 0);
  const marks = new SkidMarks(scene), rain = new RainTyres(scene, () => {});
  t.after(() => { fleet.remove(car); marks.dispose(); });
  function run(ctl, frames) {
    for (let i = 0; i < frames; i++) {
      driveStep(car, ctl, dt, road);
      fleet.update(dt);
      marks.update(dt, car, road);
      rain.update(dt, road, car, car, [], climate, false);
    }
  }
  return { car, marks, rain, run };
}

for (const kind of ['silvia', 'rx7']) {
  for (const wet of [0, 1]) test(kind + ' holds the front axle, spins both rear meshes and launches, wet=' + wet, t => {
    const { car, marks, rain, run } = fixture(t, kind, wet);
    const rotations = () => car.wheels.map(w => w.rotation.x);
    const initial = rotations();
    run(lever, 20);
    assert.deepEqual(rotations(), initial);
    assert.ok(!car.driftPower && !car.driveLoad && !marks.smoke.n && !marks._n);
    run(hold, 90);
    const previous = rotations();
    run(hold, 1);
    assert.equal(car.vGround, 0);
    assert.equal(Math.hypot(car.x, car.z, car.yaw), 0);
    assert.ok(car.driftPower > .95 && car.driveLoad > .95 && !car._hbPrev);
    assert.deepEqual(rotations().slice(0, 2), initial.slice(0, 2));
    for (const i of [2, 3]) {
      const step = previous[i] - rotations()[i];
      const speed = Math.atan2(Math.sin(step), Math.cos(step)) * kindOf(kind).wheelR / dt;
      assert.ok(speed > 20 && Math.abs(speed - offroadWheels(car)[i].treadSpeed) < 1e-6);
    }
    assert.equal(marks._n, 2);
    assert.ok(marks.smoke.n > 0);
    assert.equal(marks.smoke.pool.slice(0, marks.smoke.n).some(p => p.steam), !!wet);
    assert.equal(!!rain.spray?.n, !!wet);
    run(gas, 12);
    assert.ok(car.speed > 1 && car.driftPower > 0 && !car._serviceBrake);
    run(gas, 60);
    assert.ok(car.speed > 8 && !car.driftPower && !car._drift && marks._n > 2);
    assert.ok(!car.damage && !car.impactV);
  });

  test(kind + ' locks the rear wheels straight ahead and needs a fresh input after stopping', t => {
    const { car, run } = fixture(t, kind);
    run(gas, 90);
    const [front,, left, right] = car.wheels.map(w => w.rotation.x);
    run(hold, 15);
    assert.ok(car._hbPrev && !car.driftPower && !car.driveLoad && car.speed > 5);
    assert.notEqual(car.wheels[0].rotation.x, front);
    assert.deepEqual(car.wheels.slice(2).map(w => w.rotation.x), [left, right]);
    run(hold, 210);
    assert.ok(!car.vGround && !car.driftPower && !car.driveLoad && !car._drift);
    run(lever, 3);
    run(hold, 36);
    assert.ok(car._drift.burn && car.driftPower > .95);
    run(lever, 1);
    assert.ok(!car._drift && !car.driftPower && car._hbPrev && !car.speed);
  });

  test(kind + ' requires actual torque, a healthy axle and a forward pedal', t => {
    const { car, run } = fixture(t, kind);
    function blocked(ctl) {
      run(lever, 1);
      run(ctl, 12);
      assert.ok(!car._drift && !car.driveLoad && !car.driftPower && !car.speed);
    }
    blocked(keys('KeyW', 'KeyS', 'Space'));
    blocked(keys('KeyS', 'Space'));
    blocked({ ...hold, throttle: () => 0 });
    blocked({ ...hold, freeBrake: 1 });
    car.ignition = 'off';
    blocked(hold);
    car.ignition = 'on';
    damageCar({ object: car, part: 'tyre', index: 2 });
    assert.ok(car.flats.count);
    blocked(hold);
  });
}

test('a standing handbrake with throttle keeps the other cars stationary', () => {
  for (const kind of ['bmw', 'mercedes', 'roadster', 'fabia', 'octavia', 'tesla']) {
    const { len, wid } = kindOf(kind);
    const car = { kind, len, wid, x: 0, y: 0, z: 0, speed: 0, heading: 0, steer: 0 };
    for (let i = 0; i < 80; i++) driveStep(car, hold, dt, road);
    assert.ok(car._hbPrev && !car.speed && !car.slipR && !car.driveLoad && !car.driftPower);
  }
});
