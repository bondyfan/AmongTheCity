import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { buildingPlan } from '../js/interiors.js';
import { pointInPolygon } from '../js/geo.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { PerspectiveCamera, ShaderLib, UniformsUtils } = await import('three');
const { EyeExposure } = await import('../js/exposure.js');

// Western address of the Polabiny slab, facing into the vestibule.
function fixture() {
  const plan = buildingPlan({
    o: [[292.1, -2047.5], [368.9, -2060.3], [370.7, -2049.2], [294, -2036.5]],
    t: 'residential', lv: 7, h: 22.9, _id: 18,
  }, [], [], 204);
  const d = plan.block.entrances.find(e => e.x < 310);
  const camera = new PerspectiveCamera(65, 16 / 9, .075, 500);
  const model = { plan };
  const world = { interiors: {
    modelAt: (x, z) => pointInPolygon(x, z, plan.ring) ? model : null,
    nearestEntrance: (x, z, radius) => Math.hypot(x - d.x, z - d.z) < radius ? model : null,
  } };
  const eye = new EyeExposure();
  const sky = { exposure: .86, sunI: 3.12, nightK: 0, sunDir: { y: .8 } };
  const renderer = { toneMappingExposure: sky.exposure };
  const uniforms = UniformsUtils.clone(ShaderLib.lambert.uniforms);
  function place(m, out = false) {
    const y = plan.y0 + 1.55;
    camera.position.set(d.x - d.nx * m, y, d.z - d.nz * m);
    const s = out ? 1 : -1;
    camera.lookAt(camera.position.x + d.nx * s, y, camera.position.z + d.nz * s);
  }
  function step(n = 1, dt = 1 / 60) {
    let gain, room;
    for (let i = 0; i < n; i++) {
      const base = sky.exposure;
      renderer.toneMappingExposure = base;
      eye.begin(renderer, sky, world, camera, dt);
      gain = renderer.toneMappingExposure / base;
      room = gain * (1 - uniforms.atcShade.value[0]);
      eye.end(renderer);
      assert.equal(sky.exposure, base);
      assert.equal(renderer.toneMappingExposure, base);
      assert.equal(uniforms.atcShade.value[0], 0);
    }
    return { gain, room };
  }
  return { place, step, sky, world, camera, plan, model };
}

test('street to vestibule to sun, bounded adaptation in both directions', () => {
  const { place, step } = fixture();
  place(-1.4);
  const pavement = step(120);
  assert.equal(pavement.gain, 1);
  assert.ok(pavement.room < .15, 'the vestibule is already dark through the open door');
  place(1.35);
  const first = step(10), middle = step(30), settled = step(240);
  assert.ok(first.room < .25 && first.gain < 1.3);
  assert.ok(first.room < middle.room && middle.room < settled.room);
  assert.ok(settled.room > .6 && settled.room < 1);
  assert.ok(settled.gain > 6 && settled.gain < 8);
  place(1.35, true);
  const door = step(120);
  assert.ok(door.gain < settled.gain && door.gain > 3);
  place(-1.4, true);
  assert.ok(step().gain > 3);
  assert.ok(step(29).gain < 1.6);
  assert.equal(step(150).gain, 1);
});

test('cloud cover, pane size and view direction change the reading without pumping', () => {
  const { plan, model, camera, sky, step } = fixture();
  const { fr } = plan, floor = plan.floors[1];
  const flat = floor.units.find(u => u.windows.length > 1);
  model.house = { flat, floor };
  const w = flat.windows[1];
  const u = flat.door.u + (w.left + w.right) / 2, v = flat.door.v + flat.side * (flat.depth - .75);
  const x = fr.cx + fr.ux * u + fr.vx * v, z = fr.cz + fr.uz * u + fr.vz * v;
  const y = floor.y + 1.55;
  camera.position.set(x, y, z);
  camera.lookAt(x - fr.vx * flat.side, y, z - fr.vz * flat.side);
  const dark = step(300);
  camera.lookAt(x + fr.vx * flat.side, y, z + fr.vz * flat.side);
  const bright = step(180);
  assert.ok(dark.gain > bright.gain + .5);
  assert.ok(Math.abs(step(90).gain - bright.gain) < .001);
  sky.sunI = 0;
  assert.ok(step(180).gain < bright.gain);
});

test('midnight clears residual gain immediately, regardless of sky or camera pitch', () => {
  const { place, camera, sky, step } = fixture();
  place(1.35);
  assert.ok(step(180).gain > 4);
  sky.nightK = 1;
  sky.exposure = 2.45;
  sky.sunDir.y = -.45;
  sky.sunI = 0;
  for (const pitch of [Math.PI / 2, 0, -.7]) {
    camera.rotation.x = pitch;
    assert.deepEqual(step(), { gain: 1, room: 1 });
    place(-3);
    assert.deepEqual(step(30), { gain: 1, room: 1 });
  }
});

test('no adaptation above a roof or under an open canopy, little change from a fleeting glimpse', () => {
  const { place, step, world, plan, camera } = fixture();
  place(1);
  camera.position.y = plan.top + .01;
  assert.equal(step(40).gain, 1);
  world.stationPassages = { covered: () => true, inside: () => false };
  place(-1);
  assert.equal(step(40).gain, 1);
  place(.05);
  step();
  place(-.05);
  assert.ok(step(8).gain < 1.06);
});

test('the same passage takes the same time at 20, 60 and 120 fps', () => {
  function run(fps) {
    const { place, step } = fixture();
    const phases = [];
    for (const pos of [-1.4, 1.5, -1.4]) {
      place(pos);
      for (let i = 0; i < 10; i++) phases.push(step(fps / 5, 1 / fps).gain);
    }
    return phases;
  }
  const reference = run(60);
  for (const fps of [20, 120]) {
    // At a turnaround the derivative can change sign within a frame.
    run(fps).forEach((value, i) => assert.ok(Math.abs(value / reference[i] - 1) < .002));
  }
});

test('a shop, a station passage and a glazed terminal use different daylight levels', () => {
  const { world, camera, step } = fixture();
  camera.position.set(0, 221.6, 0);
  const site = { floor: 0, ox: 0, oz: 0, hu: 10, hv: 15, ux: 1, uz: 0,
    hF: 5, hB: 6, door: { x: 0, z: 15, w: 2 } };
  const shop = { site, base: 220, doorX: site.door.x, doorZ: site.door.z };
  world.stores = { at: () => shop, near: () => shop, lid: () => 225 };
  const store = step(300);
  camera.position.y = 226;
  assert.equal(step(180).gain, 1);
  delete world.stores;
  camera.position.y = 221.6;
  world.stationPassages = { inside: () => true, nearby: () => ({ bottom: 220 }) };
  const subway = step(300);
  delete world.stationPassages;
  world.airport = { covered: () => true, floor: () => 220, lid: () => 230 };
  const hall = step(300);
  assert.ok(subway.gain > store.gain && store.gain > hall.gain && hall.gain > 1);
  camera.position.y = 231;
  assert.equal(step(180).gain, 1);
});
