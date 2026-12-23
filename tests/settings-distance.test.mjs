import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { TREE_RANGES, STREET_RANGES } from '../js/settings-distance.js';
import { streetDetail, updateStreetDetail } from '../js/street-detail.js';

register(new URL('./three-alias.mjs', import.meta.url));
const THREE = await import('three');
const { Trees, treeQuality } = await import('../js/trees.js');
const { farTemplate } = await import('../js/treeshapes.js');
const { installStreetFade } = await import('../js/settings-street.js');
const { renderDetail, scans } = await import('../js/miru-material.js');

test('street furniture fades separately from the deck and even newly loaded cells obey the live range', () => {
  const mats = {};
  for (const name of ['flat','streetDeco','terrace','lampPost']) mats[name] = new THREE.MeshLambertMaterial();
  const world = { mats, built: new Map() };
  installStreetFade(world);
  const eye = { x: 0, z: 0 };
  const s = { viewChunks: 6, streetDetailR: STREET_RANGES.at(-1) };
  updateStreetDetail(world, eye, 900, s);
  const cell = new THREE.Group();
  cell.position.x = 660;
  const deck = new THREE.Mesh(new THREE.BufferGeometry(), mats.flat);
  deck.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(18), 3));
  deck.userData.streetEnd = 3;
  const signs = new THREE.Mesh(new THREE.BufferGeometry(), mats.streetDeco);
  signs.name = 'streetDeco';
  cell.add(deck, signs);
  streetDetail(cell, world.streetFocus, world.streetFocus.range);
  world.built.set('5,0', cell);
  assert.deepEqual([...deck.geometry.attributes.atcFurniture.array], [0,0,0,1,1,1]);
  assert.equal(signs.visible, true, 'the nearest corner is still in the dissolve');
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader,
    fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
  mats.flat.onBeforeCompile(shader);
  assert.match(shader.vertexShader, /if \(atcFurniture > .5\)/);
  assert.match(shader.fragmentShader, /vFurnitureFade >=/);
  assert.equal(shader.uniforms.uFurnitureRange.value, 600);
  s.streetDetailR = 270;
  updateStreetDetail(world, eye, 900, s);
  assert.equal(shader.uniforms.uFurnitureRange.value, 270);
  assert.equal(signs.visible, false);
  assert.equal(deck.geometry.drawRange.count, 3);
  updateStreetDetail(world, { x: 630, z: 0 }, 900, s);
  assert.equal(deck.geometry.drawRange.count, Infinity);
  s.streetDetailR = 600;
  s.viewChunks = 3;
  updateStreetDetail(world, eye, 900, s);
  assert.equal(world.streetFocus.range, 360);
  assert.equal(s.streetDetailR, 600);
  updateStreetDetail(world, eye, 246, s);
  assert.equal(world.streetFocus.range, 246);
});

test('tree distance and atlas are independent of building and street distance', () => {
  let cap = 0;
  for (const treeDetailR of TREE_RANGES) {
    const q = treeQuality({ treeDetailR, streetDetailR: 210, buildingR: 80 });
    assert.deepEqual(q, treeQuality({ treeDetailR, streetDetailR: 600, buildingR: 450 }));
    assert.equal(q.radius, treeDetailR);
    assert.ok(q.cap > cap && q.cap <= 1400);
    cap = q.cap;
  }
});

test('dense moving stand respects both model budgets and keeps an overlap on every step', t => {
  const world = { built: new Map(), terrain: { heightAt: () => 0 }, mats: { crown: new THREE.MeshBasicMaterial() } };
  const trees = new Trees(new THREE.Scene(), world, null);
  trees.landscape = null;
  trees._impPx = 256;
  const saved = [scans.alpha.value, scans.leaves.value, renderDetail.value];
  t.after(() => { [scans.alpha.value, scans.leaves.value, renderDetail.value] = saved; });
  scans.alpha.value = scans.leaves.value = {};
  renderDetail.value = 1;
  trees.radius = 220;
  trees.cap = treeQuality({ treeDetailR: 220 }).cap;
  const group = new THREE.Group();
  const crown = new THREE.InstancedMesh(farTemplate(), world.mats.crown, 45 * 45);
  const m = new THREE.Matrix4(), c = new THREE.Color(0x000000);
  for (let i = 0; i < crown.count; i++) {
    crown.setMatrixAt(i, m.makeTranslation((i % 45 - 22) * 2, 4, (Math.floor(i / 45) - 22) * 2));
    crown.setColorAt(i, c);
  }
  group.add(crown);
  world.built.set('0,0', group);
  const camera = new THREE.PerspectiveCamera();
  let prev;
  for (let i = 0; i < 80; i++) {
    camera.position.set(i * .6, 2, 1);
    trees.update(camera, 1 / 30);
    const outer = trees.uniforms.uTreeNear.value, inner = trees.uniforms.uTreeSpray.value;
    assert.ok(trees.count > 0 && trees.count <= trees.cap);
    assert.ok(outer.w > outer.z && outer.w <= trees.rNow && outer.w < 220);
    assert.ok(inner.y <= outer.z && inner.y > inner.x);
    assert.ok(trees.pools.get(64).count <= 32);
    if (prev) assert.ok(outer.w <= prev + .601);
    prev = outer.w;
  }
  camera.position.y = 249;
  trees.update(camera, 1 / 30);
  assert.ok(trees.uniforms.uTreeNear.value.w < 1);
  camera.position.y = 251;
  trees.update(camera, 1 / 30);
  assert.equal(trees.count, 0);
});
