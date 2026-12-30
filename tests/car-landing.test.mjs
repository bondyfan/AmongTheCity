import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import './car-canvas.mjs';
register(new URL('./three-alias.mjs', import.meta.url));

const { driveStep, Vehicles } = await import('../js/vehicles.js');
const { landingLayers, landingMix } = await import('../js/car-landing-sfx.js');
const { Scene } = await import('three');
const world = (height = () => 0) => ({
  collide: () => false, surfaceY: (x,z) => ({ road: true, y: height(x,z) }),
});
const road = world();
const ramp = world((x,z) => Math.max(0, Math.min(12, -z)) * .15);
const coast = { gas: 0, steer: 0, brake: false };
const car = () => ({ kind: 'octavia', len: 4.69, wid: 1.83,
  x: 0, y: 0, z: 0, heading: 0, steer: 0, speed: 26 });

test('airborne steering cannot change the path or store lock for touchdown', () => {
  for (const hz of [20, 30, 60, 120, 144]) {
    const cars = [car(), car(), car()];
    let flight = 0;
    for (let frame = 0; frame < hz*2.5; frame++) {
      for (const [i,c] of cars.entries()) {
        driveStep(c, { ...coast, steer: c.air ? i-1 : 0 }, 1/hz, ramp, []);
      }
      if (cars[1].air) flight++;
      const state = c => [c.x, c.z, c.heading, c.yaw, c.steer, c.air];
      assert.deepEqual(state(cars[0]), state(cars[1]));
      assert.deepEqual(state(cars[2]), state(cars[1]));
    }
    assert.ok(flight > .5*hz && cars[1]._thump && !cars[1].air, `jump at ${hz} Hz`);
    driveStep(cars[2], { ...coast, steer: 1 }, 1/hz, ramp, []);
    assert.ok(cars[2].steer > 0 && cars[2].yaw < 0);
  }
});

function touch(speed, hz, slope = 0) {
  const c = { ...car(), y: .055, speed: 10, _vy: -speed, air: .4, _wVy: 4 };
  driveStep(c, coast, 1/hz, world((x,z) => -z*slope), []);
  return c;
}

test('a single compression and damped rebound settle at the same time across frame rates', () => {
  for (const hz of [20, 30, 60, 144]) {
    let previous = 0;
    for (const speed of [2, 4, 8, 15]) {
      const c = touch(speed, hz);
      assert.ok(c._thump && !c.air);
      const trace = [];
      for (let i = 0; i < hz; i++) {
        trace.push(.14*c._sag - c._heave);
        assert.equal(c.y, 0);
        assert.equal(c.air, 0);
        driveStep(c, coast, 1/hz, road, []);
      }
      const peak = Math.max(...trace), rebound = -Math.min(...trace);
      const time = (trace.indexOf(peak) + .5)/hz;
      assert.ok(time > .045 && time < .10);
      assert.ok(peak >= previous && peak > .029 && peak < .131);
      assert.ok(rebound > peak*.13 && rebound < peak*.19);
      assert.ok(trace[0] < peak && trace.at(-1) === 0);
      assert.ok(Math.abs(peak - .128 * Math.min(1,speed/8)) < .007);
      previous = peak;
    }
  }
});

test('closing speed follows the slope, tiny hops and relocation stay quiet', () => {
  assert.ok(touch(4,60,-.15)._thump < touch(4,60)._thump);
  assert.ok(touch(4,60,.15)._thump > touch(4,60)._thump);
  const small = touch(.6,60);
  assert.ok(!small.air && !small._thump && !small._landing);
  const c = touch(5,60);
  c.x += 50;
  driveStep(c, coast, 1/60, road, []);
  assert.ok(!c._landing && !c._sag && !c._thump);
});

test('touchdown is consumed without dust and the shell settles after the driver leaves', () => {
  const fleet = new Vehicles(new Scene());
  const c = fleet.add('octavia',0,0,0,0x307bd4);
  Object.assign(c, { y: .06, _vy: -6, air: .5 });
  driveStep(c, coast, 1/60, road, []);
  assert.ok(c._thump && !fleet.dust);
  fleet.update(1/60);
  assert.equal(c._thump, 0);
  assert.ok(c.mesh.userData.body.position.y < 0);
  for (let i = 0; i < 60; i++) fleet.update(1/60);
  assert.equal(c.mesh.userData.body.position.y, 0);
  fleet.remove(c);
});

test('landing sound uses grounded tyres, car mass and a separate hard stop', () => {
  const wheels = [{ grounded: true, loose: 0 }, { grounded: false, loose: 1, grass: 1, mud: 0 }];
  const mix = (strength, mass = 1.45, snow = 0) =>
    landingMix({ _ride: { wheels }, offroad: 1 }, strength, { snow }, mass);
  const mild = mix(.3), hard = mix(.9);
  assert.ok(!mild.stop && hard.stop > 0 && hard.tyre > mild.tyre);
  assert.ok(mild.spring > 0 && hard.spring > mild.spring);
  assert.equal(hard.dirt, 0);
  assert.ok(mix(.9,10).rate < hard.rate);
  wheels[1].grounded = true;
  assert.ok(mix(.9).dirt > 0 && mix(.9).tyre < hard.tyre);
  assert.equal(mix(.9,1.45,1).dirt, 0);
});

test('suspension sound includes a delayed stop and a short rebound without clipping', () => {
  const wav = readFileSync(new URL('../public/assets/sounds/car_landing.wav', import.meta.url));
  assert.equal(wav.readUInt16LE(22), 1);
  assert.equal(wav.readUInt16LE(34), 16);
  const sampleRate = wav.readUInt32LE(24);
  const data = wav.subarray(wav.indexOf('data') + 8);
  const bank = {
    sampleRate, getChannelData: () => Float32Array.from({ length: data.length / 2 },
      (_,i) => data.readInt16LE(i*2)/32768),
  };
  const ctx = { createBuffer(channels, n) {
    const channel = new Float32Array(n);
    return { getChannelData: () => channel };
  } };
  const layers = landingLayers(ctx, bank);
  assert.deepEqual(Object.keys(layers), ['tyre', 'dirt', 'spring', 'stop']);
  for (const [name, clip] of Object.entries(layers)) {
    const audio = clip.getChannelData(0);
    const peak = audio.reduce((m,x) => Math.max(m, Math.abs(x)), 0);
    assert.ok(peak > .7 && peak < 1, name);
    const onset = audio.findIndex(x => Math.abs(x) > .05) / sampleRate;
    assert.ok(name === 'stop' ? onset > .056 && onset < .1 : onset < .05, name);
    if (name === 'spring') {
      const tail = audio.subarray(Math.round(sampleRate*.2), Math.round(sampleRate*.4));
      assert.ok(tail.some(v => Math.abs(v) > .05), 'rebound missing');
    }
    assert.ok(!audio[0] && !audio.at(-1));
  }
});
