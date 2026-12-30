import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));

const { driveStep } = await import('../js/vehicles.js');
const { startMotor, driveMoto } = await import('../js/motocross/drive.js');
const { MX, YZ } = await import('../js/motocross/spec.js');
const { motoTerrain } = await import('../js/motocross/terrain.js');
const { tyreRelief, rollingLoad } = await import('../js/tyre-relief.js');

const idle = { moveX: 0, moveZ: 0, keys: new Set() };
const coast = { gas: 0, steer: 0, brake: false };
const rms = a => Math.sqrt(a.reduce((sum, y) => sum + y*y, 0) / a.length);
const peak = a => Math.max(...a.map(Math.abs));

// Keep the height datum identical to isolate the response to tyre contact.
// The dirt track has a drivable deck, including before its mesh has loaded.
function rig(surface, x = 26.1, height = () => 0) {
  const world = {
    collide: () => false, supportY: height, heightAt: height,
    surfaceY(x, z, y, track) {
      const kind = surface(x, z);
      if (track) track.loose = kind === 'dirt' ? .56 : 0;
      return { road: kind !== 'meadow', y: height(x, z) };
    },
  };
  const pose = { x, y: 0, z: 0, heading: 0, steer: 0 };
  const c = { ...pose, len: 4.69, wid: 1.83, kind: 'octavia', speed: 0 };
  const b = { ...pose, type: MX, v: 0, scale: .9, floor: 0, grade: 0,
    gear: 0, stand: 0, spin: 0, sampleIn: 0 };
  startMotor(b);
  const env = { world };
  function step(dt, ctl = coast, input = idle) {
    driveStep(c, ctl, dt, world, []);
    driveMoto(b, dt, input, env);
  }
  return { c, b, step };
}

function pass(kind, speed, fps = 60, x) {
  const { c, b, step } = rig(() => kind, x);
  const car = [], bike = [], roll = [], carPitch = [], pitch = [], fork = [], swing = [];
  for (let i = 0; i < Math.round(240 * fps / speed); i++) {
    c.z = b.z = -speed * i / fps;
    c.speed = b.v = speed;
    step(1 / fps);
    assert.ok(!c.air && !b.air && c.y === 0 && b.height === 0 && !b.impact);
    car.push(c._heave);
    bike.push(b.y);
    roll.push(c._bRoll);
    carPitch.push(c._bPitch);
    pitch.push(b.pitch);
    fork.push(b.dive);
    swing.push(b.squat);
  }
  return { car, bike, roll, carPitch, pitch, fork, swing };
}

test('240 m straight, same line at three speeds, from a smooth deck to a rutted track', t => {
  let slow;
  for (const kmh of [12, 36, 72]) {
    const road = pass('asphalt', kmh / 3.6);
    const grass = pass('meadow', kmh / 3.6);
    const trail = pass('dirt', kmh / 3.6);
    for (const name of ['car', 'bike']) {
      assert.equal(peak(road[name]), 0);
      assert.ok(rms(grass[name]) > .001);
      assert.ok(rms(trail[name]) > 1.2 * rms(grass[name]));
      assert.ok(peak(trail[name]) < .09);
      if (kmh === 72) assert.ok(rms(grass[name]) > 1.35 * rms(slow[name]));
      t.diagnostic(kmh + ' km/h ' + name + ' RMS mm (asphalt, meadow, dirt) ' +
        [road, grass, trail].map(row => (1000 * rms(row[name])).toFixed(2)).join(', '));
    }
    if (kmh === 12) slow = grass;
    assert.ok(peak(trail.roll) < .05 && peak(trail.pitch) < .055);
    assert.ok(peak(trail.roll) > .001 && peak(trail.pitch) > .002);
    assert.ok(peak(trail.fork.map((v, i) => v - trail.swing[i])) > .01);
  }
});

test('bumps recur at the same place with quieter stretches and short isolated hits', () => {
  const run = pass('meadow', 10), repeat = pass('meadow', 10), other = pass('meadow', 10, 60, -8);
  for (const name of ['car', 'bike']) {
    const y = run[name];
    assert.deepEqual(y, repeat[name]);
    assert.ok(rms(y.map((v, i) => v - other[name][i])) > rms(y));
    const rates = y.slice(1).map((v, i) => 60 * (v - y[i]));
    const windows = Array.from({length: 23}, (_, i) => rms(rates.slice(i*60, i*60 + 60)));
    assert.ok(Math.max(...windows) > 3 * Math.min(...windows));
    assert.ok(peak(rates) > 3 * rms(rates));
  }
});

test('a meadow gives the car a short lift without continuous chatter', () => {
  const { car } = pass('meadow', 10);
  // Measure travel in 100 ms. Slow undulations alone can pass an RMS test.
  const lift = car.slice(6).map((y, i) => y - car[i]);
  assert.ok(Math.max(...lift) > .025 && peak(lift) < .055);
  assert.ok(lift.filter(d => Math.abs(d) < .01).length > .75 * lift.length);
});

test('one verge, opposite body roll and the same bump one wheelbase later', () => {
  function run(side, base, speed) {
    // Both passes put just one pair of wheels on the very same line x=0.
    const { c, step } = rig(x => Math.abs(x) < .1 ? 'meadow' : 'asphalt', -side * .8);
    c.wheels = Array.from({ length: 4 }, (_, i) => ({
      position: { x: i & 1 ? .8 : -.8, z: (i < 2 ? -1 : 1) * base / 2 },
    }));
    const front = [], roll = [], pitch = [], wheel = side > 0 ? 1 : 0;
    const lag = Math.round(base * 120 / speed);
    for (let i = 0; i < 600; i++) {
      c.speed = speed;
      c.z = -speed * i / 120;
      step(1 / 120);
      const { wheels } = c._ride;
      front.push(wheels[wheel].hub);
      // Allow the two filters to settle from different starting points.
      if (i > lag + 120) {
        assert.ok(Math.abs(wheels[wheel + 2].hub - front[i - lag]) < 1e-8);
      }
      roll.push(c._bRoll);
      pitch.push(c._bPitch);
    }
    return { roll, pitch };
  }
  for (const [base, speed] of [[2.4, 12], [3.2, 6]]) {
    const left = run(-1, base, speed), right = run(1, base, speed);
    assert.ok(peak(right.roll) > .005);
    assert.ok(peak(left.roll.map((r, i) => r + right.roll[i])) < 1e-9);
    assert.deepEqual(left.pitch, right.pitch);
  }
});

test('a split surface acts independently of centre grip and front/rear contacts', () => {
  const { c, b, step } = rig((x, z) => x > 0 || z < -.5 ? 'dirt' : 'asphalt', 0);
  c.speed = b.v = 8;
  step(1 / 60);
  assert.equal(c._roadContact.loose, 0);
  assert.deepEqual(c._ride.wheels.map(w => !!w.rough), [true, true, false, true]);
  assert.ok(b.front.rough > 0 && b.rear.rough === 0);
  assert.ok(b.terrain.front && !b.terrain.rear && b.dive !== b.squat);
});

test('both hubs read the same feature one wheelbase apart and unload in flight', () => {
  const { b } = rig(() => 'meadow');
  b.v = 14;
  b.front.rough = b.rear.rough = 1;
  const dt = 1 / 120, k = 1 - Math.exp(-56 * dt);
  const f = motoTerrain(b, dt).front;
  const expected = tyreRelief(b.x, b.z - YZ.frontF * b.scale, rollingLoad(b.v) / b.scale);
  assert.ok(Math.abs(f - expected * k) < 1e-10 && Math.abs(f) > 1e-6);
  b.z -= (YZ.frontF - YZ.rearF) * b.scale;
  b.terrain.rear = 0;
  b.lift = .25;
  const t = motoTerrain(b, dt);
  assert.equal(t.front, 0);
  assert.ok(Math.abs(t.rear - f) < 1e-10);
  b.air = true;
  motoTerrain(b, dt);
  assert.equal(t.heave, 0);
});

test('a real crest still launches both vehicles and the dirt below cannot pump the springs in flight', () => {
  const ramp = (x, z) => .21 * Math.max(0, Math.min(-z - 10, 15));
  const { c, b, step } = rig(() => 'dirt', 12, ramp);
  let flight = 0, bikeFlight = 0, landed = false;
  for (let i = 0; i < 240; i++) {
    c.speed = b.v = 18;
    step(1 / 60);
    if (c.air) {
      flight = Math.max(flight, c.y - c._surf);
      assert.ok(c._ride.wheels.every(w => !w.grounded && w.hub == null));
    }
    if (b.air) {
      bikeFlight = Math.max(bikeFlight, b.height - b.floor);
      assert.equal(b.terrain.heave, 0);
    }
    if (b.impact > 1) landed = true;
  }
  assert.ok(flight > .2 && bikeFlight > .1 && landed && c._thump > 0);
  assert.ok(!c.air && !b.air && c.y === c._surf && b.height === b.floor);
});

test('rough-ground response remains comparable on long and short frames', () => {
  const reference = pass('dirt', 20, 120);
  for (const fps of [20, 30, 60]) {
    const run = pass('dirt', 20, fps);
    for (const name of ['car', 'bike', 'pitch', 'roll']) {
      assert.ok(Math.abs(rms(run[name]) / rms(reference[name]) - 1) < .12, name);
    }
    // Compare the phase of each impulse too, at coincident sample times.
    for (const name of ['car', 'carPitch', 'roll']) {
      const errors = run[name].map((v, i) => v - reference[name][(i + 1) * 120 / fps - 1]);
      assert.ok(rms(errors) < .05 * rms(reference[name]), name + ' at ' + fps);
    }
  }
});

test('release onto asphalt rings down and braking to rest stays quiet at 20, 60 and 120 Hz', () => {
  for (const fps of [20, 60, 120]) {
    const { c, b, step } = rig(() => 'dirt');
    const dt = 1 / fps;
    for (let i = 0; i < fps * 2; i++) {
      c.speed = b.v = 14;
      step(dt);
    }
    for (let i = 0; i < fps * 4; i++) step(dt, { ...coast, both: true }, { ...idle, moveZ: 1 });
    assert.ok(Math.abs(c.speed) < .01 && b.v === 0);
    for (let i = 0; i < fps; i++) {
      step(dt);
      assert.ok(peak([c._heave, c._bRoll, b.y, b.dive, b.squat, b.pitch]) < .0001);
    }
    const cross = rig((x, z) => z < -20 ? 'asphalt' : 'meadow');
    const tail = [[], []];
    for (let i = 0; i < fps * 5; i++) {
      cross.c.speed = cross.b.v = 10;
      cross.step(dt);
      // Start each trace when its last tyre leaves the meadow. Wheelbases
      // and the material sample intervals differ between the two vehicles.
      if (!cross.c._ride.active) tail[0].push(cross.c._heave);
      if (!cross.b.front.rough && !cross.b.rear.rough) tail[1].push(cross.b.y);
    }
    for (const trace of tail) {
      assert.ok(trace.length >= 2 * fps);
      const release = peak(trace.slice(0, fps / 4));
      assert.ok(release > .0001, JSON.stringify({ fps, release }));
      assert.ok(peak(trace.slice(-fps)) < .00001);
    }
  }
});
