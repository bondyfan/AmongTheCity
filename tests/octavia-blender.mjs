// Opt-in local A/B test. Run after the Blender export, through atc-heavy.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));

// Actual vendored Three and Vehicles. Only canvas drawing and the asset
// response need stand-ins in the headless test.
const ctx = new Proxy({}, {
  get: (_, k) => k === 'measureText' ? () => ({ width: 200 })
    : k === 'getImageData' ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) })
    : () => ({ addColorStop() {} }),
  set: () => true,
});
globalThis.document = { createElement: () => ({ style: {}, getContext: () => ctx, toDataURL: () => '' }) };
const THREE = await import('three');
const { Vehicles, setCarLod } = await import('../js/vehicles.js');
const { setCarState } = await import('../js/carmesh.js');
const { setDoor } = await import('../js/cardoor.js');
const { damageCar, repairParts } = await import('../js/shot-car.js');
const { packVertices, vertexLayout } = await import('../js/webgpu/geometry.js');

function checkFront(g, base) {
  const { position, cfx, duv, cpbr } = g.attributes;
  const packed = packVertices(g.attributes);
  const stride = vertexLayout.arrayStride / Float32Array.BYTES_PER_ELEMENT;
  // Match the head-on game shot. Compare projected widths, since parts
  // which fit in plan can still protrude in perspective.
  const camera = new THREE.PerspectiveCamera(30, 16 / 9, .1, 200);
  camera.position.set(0, 1.22, -5.24);
  camera.lookAt(0, .68, -1.7);
  camera.updateMatrixWorld();
  const point = new THREE.Vector3();
  let metal = 0, lamp = 0, led = 0, windows = 0;
  for (let i = 0; i < position.count; i++) {
    const cover = duv.getX(i) < 0;
    if (cover) {
      assert.equal(duv.getZ(i), 0, 'cover must not sample the decal atlas');
      assert.equal(packed[i*stride+6], -1, 'cover flag survives the GPU upload');
      if (cpbr.getZ(i) > 2) windows++;
    }
    if (position.getZ(i) > -1.7 || position.getY(i) < .55 || position.getY(i) > .851) continue;
    const x = Math.abs(point.fromBufferAttribute(position, i).project(camera).x);
    if (cfx.getX(i)) metal = Math.max(metal, x);
    if (cover) lamp = Math.max(lamp, x);
    if (cfx.getY(i)) led = Math.max(led, x);
  }
  assert.ok(windows > 0 && !base.attributes.duv.array.some(v => v < 0));
  assert.ok(led > metal*.82 && led <= lamp && lamp < metal*.96,
    'leave painted fender outside the lamp without losing its LED signature');
}

function validate(g) {
  const { position, normal } = g.attributes;
  for (const i of g.index.array) assert.ok(i < position.count);
  for (let i = 0; i < normal.count; i++) {
    assert.ok(Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) < .001);
  }
  g.computeBoundingBox();
  return g.boundingBox;
}

test('Octavia A/B loads on demand, swaps one real car and keeps live driving state', async t => {
  let requests = 0;
  t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(url, '/assets/octavia-iv.bin');
    ++requests;
    return new Response(await readFile(new URL('../public/assets/octavia-iv.bin', import.meta.url)));
  });
  const scene = new THREE.Scene();
  const cars = new Vehicles(scene);
  const car = cars.add('octavia', 0, -6, .2, 0x3162a3, 0);
  const other = cars.add('octavia', -2, -11, 0, 0x3162a3, 0);
  const combi = cars.add('octaviaCombi', 4, -15, 0);
  const group = car.mesh;
  const { carState: state, indicator, members } = group.userData;
  const { body, far } = state;
  const before = body.geometry, distant = far.geometry, lamps = indicator.near;
  const wheels = [...car.wheels], originalWheels = wheels.map(w => w.geometry);
  const specs = members.map(m => m.spec);
  const start = group.position.clone();
  globalThis.window = { location: { search: '?other=1' } };
  await import('../js/vehicles.js?default');
  assert.equal(window.__octaviaAB, undefined);
  window.location.search += '&blenderAB=1';
  await import('../js/vehicles.js?blender');
  const { set } = window.__octaviaAB;
  assert.equal(await set(false, car), false);
  await assert.rejects(set(true, combi), /liftback/);
  other.ai = {};
  await assert.rejects(set(true, other), /traffic/);
  other.ai = null;
  assert.equal(requests, 0);
  const mat = body.material;
  assert.equal(await set(true, car), true);
  assert.equal(await set(true, car), true);
  assert.equal(requests, 1);
  assert.equal(group, car.mesh);
  assert.deepEqual(group.position, start);
  assert.equal(body.material, mat);
  const model = body.geometry;
  assert.notEqual(model, before);
  assert.equal(other.mesh.userData.carState.body.geometry, before);
  assert.equal(model.userData.panes.length, before.userData.panes.length);
  assert.notEqual(indicator.near, lamps);
  validate(indicator.near);
  const bounds = validate(model);
  checkFront(model, before);
  assert.ok(bounds.min.z < -2.22 && bounds.max.z > 2.40);
  assert.ok(bounds.max.y > 1.43 && bounds.max.y < 1.49);
  assert.equal(far.geometry, distant);
  const { cfx, duv } = model.attributes;
  assert.ok(cfx.array.some((v,i) => i%4 === 1 && v === 1));
  assert.ok(cfx.array.some((v,i) => i%4 === 2 && v === 1));
  assert.ok(cfx.array.some((v,i) => i%4 === 2 && v === 2));
  assert.ok(duv.array.some((v,i) => i%3 === 2 && v === 1));
  const camera = new THREE.PerspectiveCamera(70, 1.5, .1, 200);
  scene.updateMatrixWorld(true);
  scene.onBeforeRender(null, scene, camera);
  for (let i = 0; i < 4; ++i) {
    const w = car.wheels[i];
    assert.equal(w, wheels[i]);
    assert.notEqual(w.geometry, originalWheels[i]);
    assert.equal(other.wheels[i].geometry, originalWheels[i]);
    assert.ok(w.geometry.userData.tyreEnd > 0);
    assert.ok(Math.abs(validate(w.geometry).min.y + .32) < .001);
    const pool = scene.getObjectByName('carpool:wheel|octavia-blender|' + (i & 1));
    assert.equal(pool.count, 2);
    assert.equal(pool.geometry.attributes.position, w.geometry.attributes.position);
  }
  car.speed = 8;
  car.steer = .13;
  cars.update(1/60);
  assert.notEqual(wheels[0].rotation.x, 0);
  assert.equal(wheels[0].rotation.y, -.13);
  setCarState(group, true, true);
  assert.equal(state.brake, true);
  assert.notEqual(body.material, mat);
  setCarLod(group, true);
  assert.equal(group.userData.lod.near.visible, false);
  assert.equal(far.geometry, distant);
  setCarLod(group, false);
  setDoor(car, 0, .7);
  assert.equal(state.leaf.geometry, model);
  const rot = wheels[0].quaternion.clone();
  assert.equal(await set(false, car), false);
  assert.equal(body.geometry, before);
  assert.equal(state.leaf.geometry, before);
  assert.equal(indicator.near, lamps);
  assert.ok(wheels[0].quaternion.equals(rot), 'toggling preserves wheel rotation');
  for (const [i,m] of members.entries()) assert.equal(m.spec, specs[i]);
  for (const [i,w] of wheels.entries()) assert.equal(w.geometry, originalWheels[i]);
  setDoor(car, 0, 0);
  await set(true, car);
  damageCar({ object: car, part: 'tyre', index: 0 });
  assert.equal(car.flatTyres, 1);
  await set(false, car);
  repairParts(car);
  assert.equal(wheels[0].geometry, originalWheels[0]);
  assert.equal(requests, 1);
  cars.remove(car);
  cars.remove(other);
  cars.remove(combi);
  delete globalThis.window;
});
