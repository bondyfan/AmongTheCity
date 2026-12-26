import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { register } from 'node:module';
import './car-canvas.mjs';
import { ARMS, Armory } from '../js/armory.js';
import { packVertices } from '../js/webgpu/geometry.js';

register(new URL('./three-alias.mjs', import.meta.url));
const THREE = await import('three');
const { makeViewPistol } = await import('../js/first-person/pistol.js');
const { FirstPerson } = await import('../js/first-person/view.js');

function page(t, search) {
  globalThis.window = { location: { search } };
  t.after(() => { delete globalThis.window; });
}

test('the comparison is opt-in and applies only to first-person P12', t => {
  page(t, '');
  t.mock.method(globalThis, 'fetch', () => assert.fail('unexpected fetch'));
  for (const search of ['', '?blenderAB=0', '?blenderAB=true', '?other=blenderAB=1']) {
    window.location.search = search;
    assert.equal(makeViewPistol(ARMS[1]).moving.geometry.index, null);
  }
  window.location.search = '?blenderAB=1';
  for (const slot of [11, 12, 13]) makeViewPistol(ARMS[slot]);
  assert.equal(window.__p12AB, undefined);
});

test('both P12 variants share the moving rig, camera, focus and sight line', async t => {
  page(t, '?test=1&blenderAB=1');
  const url = new URL('../js/first-person/p12.glb', import.meta.url);
  const fetch = t.mock.method(globalThis, 'fetch', async request => {
    assert.equal(request.url, url.href);
    const file = await readFile(url);
    return { status: 200, arrayBuffer: () => file.buffer.slice(file.byteOffset, file.byteOffset + file.length) };
  });
  const rig = new FirstPerson(), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const player = { speed: 0, walkT: 0, _cit: { look: {} } };
  const arms = new Armory();
  const step = () => {
    rig.step(1 / 60, scene, camera, player, null, null, true, { visit: {}, traceImpact: () => null },
      { stance: false, _blocking: false }, { arms });
    scene.updateMatrixWorld();
  };
  arms.equip(1);
  arms.step(1, { aim: true });
  step();
  const { root, moving, magazine, sight, tip } = rig.indoor.model;
  const frame = root.getObjectByName('Frame');
  const api = window.__p12AB;
  const meshes = [frame, moving, magazine];
  const surfaces = () => meshes.flatMap(m => [m.geometry, m.material]);
  const pose = () => [camera, root, tip, ...meshes, ...rig.rig.arms.map(a => a.hand)]
    .map(obj => obj.matrixWorld.toArray());
  const before = surfaces(), initial = pose();
  const pending = api.set(true);
  await api.set(false);
  assert.equal(await pending, false, 'a late load must not replace the original');
  assert.equal(await api.set(true), true);
  const after = surfaces();
  scene.updateMatrixWorld();
  assert.deepEqual(pose(), initial);
  assert.ok(rig.indoor.pistolFocus > .4);
  assert.deepEqual(root.children, [...meshes, tip]);
  assert.equal(frame.material.roughness > moving.material.roughness, true);
  assert.equal(frame.material.metalness < moving.material.metalness, true);
  let faces = 0;
  for (const { geometry, material } of meshes) {
    const { position, normal, color, uv } = geometry.attributes;
    faces += geometry.index.count / 3;
    assert.equal(geometry.groups.length, 0);
    assert.ok(material.isMeshStandardMaterial && material.vertexColors);
    for (const attr of [normal, color, uv]) assert.equal(attr.count, position.count);
    const packed = packVertices(geometry.attributes);
    const bytes = new Uint8Array(packed.buffer);
    const n = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      // Check floats as floats and unorm8x4 as bytes. Bright opaque colours
      // can represent NaN if interpreted as IEEE-754 numbers.
      assert.equal(packed[i * 12], position.getX(i));
      assert.equal(packed[i * 12 + 1], position.getY(i));
      assert.equal(packed[i * 12 + 2], position.getZ(i));
      assert.equal(bytes[i * 48 + 20], Math.round(255 * color.getX(i)));
      assert.equal(bytes[i * 48 + 23], 255);
      assert.ok(Math.abs(n.fromBufferAttribute(normal, i).length() - 1) < .001);
      assert.ok(uv.getX(i) > 0 && uv.getX(i) <= 1);
      assert.ok(uv.getY(i) >= 0 && uv.getY(i) < 1);
    }
    const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
    material.onBeforeCompile(shader);
    assert.match(shader.fragmentShader, /gl_FragColor.a = -1\./);
    assert.match(shader.fragmentShader, /metalnessFactor = vP12Finish.y/);
    assert.ok(shader.uniforms.p12Grain.value.generateMipmaps);
  }
  const box = new THREE.Box3().setFromBufferAttribute(moving.geometry.attributes.position);
  assert.ok(Math.abs(box.max.y - sight) < .00001 && box.max.x - box.min.x < .039);
  assert.ok(Math.abs(frame.geometry.boundingBox.min.z - tip.position.z) < .00001);
  const count = before[0].attributes.position.count + before[2].attributes.position.count + before[4].attributes.position.count;
  t.diagnostic(`P12 triangles: ${count / 3} -> ${faces}`);
  const muzzle = tip.position.clone();
  arms.step(1 / 60, { aim: true, pressed: true });
  step();
  assert.ok(moving.position.z > 0 && tip.position.equals(muzzle));
  assert.equal(rig.indoor.pistolFocus, 1);
  assert.ok(arms.startReload());
  arms.step(arms.gun.reload / 2, {});
  step();
  assert.ok(magazine.position.y < -.15);
  const mid = pose();
  assert.equal(await api.set(false), false);
  surfaces().forEach((value, i) => assert.equal(value, before[i]));
  assert.equal(await api.set(true), true);
  surfaces().forEach((value, i) => assert.equal(value, after[i]));
  scene.updateMatrixWorld();
  assert.deepEqual(pose(), mid);
  assert.equal(fetch.mock.callCount(), 1);
});
