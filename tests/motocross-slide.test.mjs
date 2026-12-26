import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
const { driveMoto, startMotor } = await import('../js/motocross/drive.js');
const { MX, YZ } = await import('../js/motocross/spec.js');
const { climate } = await import('../js/climate.js');

const angle = x => Math.atan2(Math.sin(x), Math.cos(x));
const close = (x, y, tolerance) => assert.ok(Math.abs(x - y) < tolerance, `${x} vs ${y}`);

function ride(dirt, kmh, fps = 120) {
  const b = { x: 0, y: 0, z: 0, heading: 0, v: kmh / 3.6, scale: .9, floor: 0,
    gear: [39, 54, 73, 94].filter(v => kmh > v).length, type: MX, grade: 0, spin: 0,
    stand: 0, pitch: 0, steer: 0, sampleIn: 0 };
  startMotor(b);
  b.roll = 0;
  const world = {
    city: { chunkIndex: new Map() }, supportY: () => 0, heightAt: () => 0,
    collide: () => false,
    surfaceY(x, z, y, track) {
      if (track) track.loose = dirt ? .65 : 0;
      return { road: true, y: 0 };
    },
  };
  function step(seconds, moveX, lock, moveZ = 0) {
    const input = { moveX, moveZ, keys: new Set(lock ? ['Space'] : []) };
    for (let i = 0; i < Math.round(seconds * fps); i++) driveMoto(b, 1 / fps, input, { world });
  }
  return { b, step, world };
}

function patch(b, f) {
  const d = f * b.scale;
  return { x: b.x - d * Math.sin(b.heading), z: b.z - d * Math.cos(b.heading),
    dir: b.heading - (f === YZ.frontF ? b.steer : 0) };
}

// Measure sideways speed at the actual contact points. A small drift state
// alone would not detect a bike translating outwards on both tyres.
function across(from, to, fps) {
  const mid = from.dir + .5 * angle(to.dir - from.dir);
  return ((to.x - from.x) * Math.cos(mid) - (to.z - from.z) * Math.sin(mid)) * fps;
}

test('front follows the fork, only the rear breaks away, on both sides and surfaces', () => {
  const fps = 120;
  for (const dirt of [false, true]) for (const kmh of [30, 60, 90]) for (const side of [-1, 1]) {
    const { b, step } = ride(dirt, kmh, fps);
    let tail = 0, peak = 0;
    for (let i = 0; i < fps; i++) {
      const front = patch(b, YZ.frontF), rear = patch(b, YZ.rearF);
      const held = i < .5 * fps, speed = b.v;
      step(1 / fps, held ? side : 0, held);
      const next = patch(b, YZ.frontF);
      close(across(front, next, fps), 0, .13);
      if (held) {
        assert.ok((next.x - front.x) * side >= -1e-8);
        assert.ok(b.v < speed && b.v > speed - 12 / fps);
        assert.equal(b.rearSpin, 0);
        tail = Math.max(tail, -side * across(rear, patch(b, YZ.rearF), fps));
        peak = Math.max(peak, side * b.drift);
      }
    }
    assert.equal(b.surface, dirt ? 'dirt' : 'road');
    assert.ok(tail > 1.5 && tail < 4.5);
    assert.ok(peak > .095 && peak < (dirt ? .4 : .22));
    assert.ok(b.rearSpin > 0 && b.spin > 0);
    close(b.drift, 0, .005);
  }
});

test('brief tap, longer lock, rear grip and high speed produce distinct slides', () => {
  function run(dirt, kmh, seconds, side = 1) {
    const { b, step } = ride(dirt, kmh);
    step(seconds, side, true);
    return b;
  }
  for (const dirt of [false, true]) {
    const tap = run(dirt, 60, .1), held = run(dirt, 60, .6), left = run(dirt, 60, .6, -1);
    assert.ok(tap.drift > .005 && tap.drift < held.drift * .3);
    assert.ok(run(dirt, 100, .6).drift < held.drift * .7);
    assert.ok(held.v < run(dirt, 60, .6, 0).v);
    close(held.x, -left.x, 1e-6);
    close(held.z, left.z, 1e-6);
    close(held.heading, -left.heading, 1e-6);
    close(held.drift, -left.drift, 1e-6);
  }
  assert.ok(run(true, 40, .4).drift > 1.5 * run(false, 40, .4).drift);
});

test('release spins the tyre back up progressively and opposite steering catches the slide', () => {
  for (const dirt of [false, true]) for (const side of [-1, 1]) {
    const { b, step } = ride(dirt, 60);
    step(.55, side, true, -1);
    const peak = b.drift, slip = b.slip;
    assert.ok(b.v < 14 && b.v > 10);
    step(1 / 120, -side, false);
    const rotation = b.rearSpin;
    assert.ok(rotation > 0 && rotation < .5 * b.v / (120 * YZ.rearR * b.scale));
    assert.ok(b.slip < slip && b.slip > .6 * slip);
    close(b.drift, peak, .01);
    step(.2, -side, false);
    assert.ok(Math.abs(b.drift) < Math.abs(peak) * .3 && b.steer * side < 0);
    const course = b.heading + b.drift;
    step(.2, -side, false);
    assert.ok(angle(b.heading + b.drift - course) * side > .15);
    close(b.drift, 0, .01);
  }
});

test('releasing mid-corner keeps steering, countersteering under lock brings the tail across', () => {
  for (const dirt of [false, true]) for (const side of [-1, 1]) {
    for (const reverse of [false, true]) {
      const { b, step } = ride(dirt, 50);
      step(.35, side, true);
      const course = b.heading + b.drift, start = b.drift;
      assert.ok(start * side > .16);
      for (let i = 0; i < 48; i++) {
        const front = patch(b, YZ.frontF), last = b.drift;
        step(1 / 120, reverse ? -side : side, reverse);
        close(across(front, patch(b, YZ.frontF), 120), 0, .15);
        close(b.drift, last, .021);
      }
      const turn = angle(course - b.heading - b.drift) * side;
      if (reverse) assert.ok(turn < -.2 && b.drift * side < -.14);
      else assert.ok(turn > .3 && Math.abs(b.drift) < .012);
    }
  }
});

test('no stationary pivot, launch on a locked wheel or sideways movement braking straight', () => {
  for (const dirt of [false, true]) for (const side of [-1, 1]) {
    const { b, step } = ride(dirt, 65);
    step(.8, 0, true, -1);
    assert.equal(b.x, 0);
    assert.equal(b.heading, 0);
    assert.equal(b.drift, 0);
    step(3, side, true);
    assert.equal(b.v, 0);
    const { x, z, heading } = b;
    step(2, -side, true, -1);
    step(1, side, false, 1);
    assert.deepEqual([b.x, b.z, b.heading, b.drift, b.slip], [x, z, heading, 0, 0]);
    const slow = ride(dirt, 7);
    slow.step(.2, side, true);
    assert.equal(slow.b.drift, 0);
    assert.ok(Math.abs(slow.b.heading) < .14);
  }
});

test('power can break rear grip without Space, normal steering and service braking stay available', () => {
  const power = ride(true, 18), coast = ride(true, 18), service = ride(true, 60), lock = ride(true, 60);
  power.step(.25, 1, false, -1);
  coast.step(.25, 1, false);
  assert.ok(power.b.wheelSlip > 0 && power.b.drift > coast.b.drift && power.b.drift < .16);
  service.step(.5, 1, false, 1);
  lock.step(.5, 1, true);
  assert.ok(service.b.v < lock.b.v && service.b.rearSpin > 0);
  assert.equal(service.b.drift, 0);
  for (const side of [-1, 1]) {
    const { b, step } = ride(false, 60, 60);
    for (let i = 0; i < 88; i++) {
      b.v = 60 / 3.6;
      step(1 / 60, side, false);
    }
    close(-side * b.heading, Math.PI / 2, .025);
  }
});

test('airborne steering and brake do not change the flight path, traction returns on landing', () => {
  const { b, step } = ride(true, 50);
  step(.32, 1, true);
  const { heading, drift, x, z } = b;
  b.air = true;
  b.y = b.height = .9;
  b.rise = 0;
  step(.25, -1, true);
  assert.ok(b.air && b.slip === 0);
  close(b.heading, heading, 1e-8);
  close(b.drift, drift, 1e-8);
  close(angle(Math.atan2(x - b.x, z - b.z) - heading - drift), 0, 1e-8);
  step(.7, 0, false);
  assert.ok(!b.air && Number.isFinite(b.pitch + b.y + b.v));
  close(b.drift, 0, .003);
});

test('a raised fork cannot steer a brake slide until the front tyre comes back down', () => {
  const { b, step } = ride(false, 40);
  b.lift = .4;
  step(.15, 1, true);
  assert.ok(b.lift > .1 && b.v < 40 / 3.6);
  close(b.heading, 0, 1e-8);
  close(b.drift, 0, 1e-8);
  step(.38, 1, true);
  assert.ok(b.lift < .02 && b.drift > .1 && b.heading < -.2);
});

test('a held slide and recovery stay consistent through long frames and a heading wrap', () => {
  const results = [20, 60, 120].map(fps => {
    const { b, step } = ride(true, 65, fps);
    b.heading = -3;
    step(.6, 1, true);
    assert.ok(b.heading > 1 && b.drift > .2);
    step(.4, 0, false);
    return b;
  });
  for (const b of results.slice(1)) {
    close(b.x, results[0].x, .06);
    close(b.z, results[0].z, .06);
    close(b.heading, results[0].heading, .01);
    close(b.v, results[0].v, .02);
  }
});

test('a wet rear tyre slips more than dry asphalt, a collision clears the skid', t => {
  const wet = climate.wet;
  t.after(() => { climate.wet = wet; });
  climate.wet = 0;
  const dry = ride(false, 45);
  dry.step(.32, 1, true);
  climate.wet = 1;
  const { b, step, world } = ride(false, 45);
  step(.32, 1, true);
  assert.ok(b.drift > dry.b.drift && b.gripR < dry.b.gripR);
  world.collide = () => true;
  step(1 / 120, 1, true);
  assert.ok(b.hit > 0);
  assert.deepEqual([b.v, b.drift, b.driftV, b.wheelSlip, b.slip], [0, 0, 0, 0, 0]);
});
