import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
register(new URL('./three-alias.mjs', import.meta.url));

const THREE = await import('three');
const { decodeMap } = await import('../js/mapcodec.js');
const { LandmarkBatch, LANDMARKS, matches } = await import('../js/landmarks.js');
const { FAR_SET, FarSkyline, buildFar, farMaterial, farNearMaterial } = await import('../js/landmarksfar.js');
const { TYN_HORIZON } = await import('../js/landmarks-tyn-horizon.js');
const { K } = await import('../js/landmarkskit.js');
const { chunkKey } = await import('../js/geo.js');
const { landmarkMaterial, WALL } = await import('../js/landmarksmat.js');

const tile = decodeMap(gunzipSync(readFileSync(new URL('../public/data/regions/cz/tiles/-20_-2.atc', import.meta.url))));
const church = LANDMARKS.find(e => e.id === 'tyn');
const footprint = tile.buildings.find(f => matches(church, f));
const proxy = FAR_SET.find(e => e.id === 'tyn');
const batch = new LandmarkBatch();
batch.add(church, footprint, proxy.ground);
const full = batch.geo(), far = buildFar(proxy);
far.translate(proxy.frame[0], 0, proxy.frame[1]);

// Slice the triangles horizontally, then project the outline onto eight
// different screen axes. Test the actual mesh, including the baked frame.
function profile(g, h) {
  const p = g.attributes.position, y = proxy.ground + h;
  const outline = Array(8).fill(-Infinity);
  for (let i = 0; i < p.count; i++) {
    const j = i % 3 === 2 ? i - 2 : i + 1;
    if ((p.getY(i) < y) === (p.getY(j) < y)) continue;
    const t = (y - p.getY(i)) / (p.getY(j) - p.getY(i));
    const x = p.getX(i) + t * (p.getX(j) - p.getX(i));
    const z = p.getZ(i) + t * (p.getZ(j) - p.getZ(i));
    for (let a = 0; a < 8; a++) {
      const angle = a * Math.PI / 4;
      outline[a] = Math.max(outline[a], x * Math.cos(angle) + z * Math.sin(angle));
    }
  }
  return outline;
}

test('Týn retains both crowns and both tiers of lanterns through the skyline handover', () => {
  for (const y of [51, 53, 56, 59, 61, 64, 68, 70, 76, 78.9]) {
    const a = profile(full, y), b = profile(far, y);
    for (let i = 0; i < a.length; i++) assert.ok(Math.abs(a[i] - b[i]) < .34, `profile at ${y} m, axis ${i}`);
  }
  for (const mesh of [full, far]) {
    const { position: p, uv, uv1 } = mesh.attributes;
    const knobs = [];
    for (let i = 0; i < p.count; i++) {
      if (uv.getX(i) !== K.metal / 16 || uv1.getY(i) !== 1) continue;
      assert.equal(uv.getY(i), 0);
      assert.equal(uv1.getX(i), .75);
      const x = p.getX(i), z = p.getZ(i), h = p.getY(i) - proxy.ground;
      if (!knobs.some(k => Math.hypot(k.x - x, k.z - z) < 1)) knobs.push({ x, z, h });
    }
    assert.deepEqual([63, 69, 79].map(h => knobs.filter(k => Math.abs(k.h - h) < 1).length), [8, 8, 2]);
  }
  assert.ok(far.attributes.position.count / 3 < 1100);
});

test('the two roof groups have no near landmark chunks and no night emission', () => {
  const neighbours = new THREE.Group(), haštal = new THREE.Mesh(full, landmarkMaterial());
  neighbours.add(haštal);
  const sky = new FarSkyline(new THREE.Scene(), { built: new Map([['-796,-56', neighbours]]) });
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(-95620, 226, -6180);
  sky.update(camera, 522);
  assert.equal(haštal.material, landmarkMaterial(), 'St Haštal unexpectedly taken over by the skyline');
  let triangles = 0;
  for (const e of TYN_HORIZON) {
    const { mesh, keys } = sky.items.find(item => item.e === e);
    assert.deepEqual(keys, []);
    assert.equal(mesh.material, farNearMaterial());
    const { position, uv, uv1 } = mesh.geometry.attributes;
    triangles += position.count / 3;
    assert.equal(mesh.castShadow, false);
    for (let i = 0; i < position.count; i++) {
      assert.equal(uv1.getY(i), 1);
      assert.equal(uv1.getX(i) + uv.getY(i), 0);
      assert.ok([K.tile, K.plaster].includes(uv.getX(i) * 16));
    }
  }
  assert.ok(triangles > 2000 && triangles < 4000);
});

test('Týn always has a model while approaching, receding and awaiting its streamed chunk', () => {
  const built = new Map(), sky = new FarSkyline(new THREE.Scene(), { built });
  const camera = new THREE.PerspectiveCamera(), home = chunkKey(...footprint.o[0]);
  const group = new THREE.Group(), mesh = new THREE.Mesh(full, landmarkMaterial());
  group.add(mesh);
  for (const r of [360, 600]) {
    for (const d of [1.2, 1, .9, .8, .7, .5, .2, .5, .7, .8, .9, 1, 1.2]) {
      camera.position.set(proxy.frame[0] - d * r, 226, proxy.frame[1]);
      built.set(home, group);
      sky.update(camera, r / WALL.value);
      const distant = sky.items.find(item => item.e === proxy).mesh;
      assert.ok(mesh.visible || distant.visible);
      assert.equal(distant.material, farMaterial());
      if (d === .8) assert.ok(mesh.visible && distant.visible);
      if (d === .2) assert.ok(mesh.visible && !distant.visible);
      if (d === 1.2) assert.ok(!mesh.visible && distant.visible);
      built.delete(home);
      sky.update(camera, r / WALL.value);
      assert.ok(distant.visible);
      assert.equal(distant.material, farNearMaterial());
    }
  }
});

test('the school does not trigger a handover and re-meshing keeps the same haze on the new towers', () => {
  const school = LANDMARKS.find(e => e.id === 'tynska-skola');
  const schoolKey = chunkKey(...tile.buildings.find(f => matches(school, f)).o[0]);
  const neighbour = new THREE.Group(), group = new THREE.Group();
  neighbour.add(new THREE.Mesh(full, landmarkMaterial()));
  const built = new Map([[schoolKey, neighbour]]);
  const sky = new FarSkyline(new THREE.Scene(), { built }), camera = new THREE.PerspectiveCamera();
  camera.position.set(-96029, 254, -6111);
  sky.update(camera, 600 / WALL.value);
  const distant = sky.items.find(item => item.e === proxy).mesh;
  assert.equal(distant.material, farNearMaterial());
  assert.equal(neighbour.children[0].material, landmarkMaterial());
  built.set(chunkKey(...footprint.o[0]), group);
  for (let i = 0; i < 2; i++) {
    const buildings = new THREE.Group(), model = new THREE.Mesh(full, landmarkMaterial());
    buildings.name = 'buildings';
    buildings.add(model);
    group.clear().add(buildings);
    sky.update(camera, 600 / WALL.value);
    assert.equal(distant.material, farMaterial());
    assert.equal(model.material, farNearMaterial());
    assert.ok(model.visible && distant.visible);
  }
  camera.position.set(-96160, 254, -6080);
  sky.update(camera, 600 / WALL.value);
  assert.equal(group.children[0].children[0].visible, false);
  assert.equal(distant.visible, true);
});
