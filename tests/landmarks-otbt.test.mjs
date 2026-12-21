// Staroměstská mostecká věž. Sample the shipped footprint, the actual
// visible mesh (including back-face culling), and the walkable prism.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));

const THREE = await import('three');
const { fitFrame } = await import('../js/landmarksframe.js');
const { K } = await import('../js/landmarkskit.js');
const { LANDMARKS, LandmarkBatch, matches, landmarkSolids, solidHas } = await import('../js/landmarks.js');
const tile = JSON.parse(readFileSync(new URL('../public/data/tiles/-21_-2.json', import.meta.url)));
const tower = LANDMARKS.find((l) => l.id === 'otbt');
const f = tile.buildings.find((b) => matches(tower, b));
const { F, hv } = fitFrame(null, f.o, -1, 0), G = F.sub(-1.5, 0);
const b = new LandmarkBatch();
b.add(tower, f, 0);
const mesh = new THREE.Mesh(b.geo(), new THREE.MeshBasicMaterial());

function ray(u, v, y, du, dv, dy) {
  const [dx, dz] = G.dir(du, dv);
  const from = new THREE.Vector3(...G.P(u, v, y));
  return new THREE.Raycaster(from, new THREE.Vector3(dx, dy, dz)).intersectObject(mesh)[0];
}

test('OTBT keeps a 5.2 m clear span through both reveals and the original 9.6 m crown', () => {
  const walls = landmarkSolids(f).filter((s) => !s.bot);
  for (const sign of [-1, 1]) {
    for (const v of [-hv + 0.1, -hv / 2, 0, hv / 2, hv - 0.1]) {
      const wall = (u) => walls.some((s) => solidHas(s, ...G.xz(u * sign, v)));
      assert.ok(!wall(2.59) && wall(2.61));
      const hit = ray(0, v, 3.2, sign, 0, 0);
      assert.ok(hit && hit.distance >= 2.59 && hit.distance < 2.79);
    }
    const crown = ray(0, sign * (hv - 0.1), 2, 0, 0, 1);
    assert.ok(Math.abs(crown.point.y - 9.6) < 0.01);
    for (const [u, y] of [[-2.58, 5.5], [2.58, 5.5], [0, 9.56]])
      assert.equal(ray(u, sign * (hv + 2), y, 0, -sign, 0), undefined);
  }
});

test('OTBT has a deep arch on both sides, with the eight shields facing the town alone', () => {
  const { pos, uv } = b.sink, shields = new Set();
  for (let i = 0; i < pos.length; i += 3) {
    if (uv[i / 3 * 2] !== K.metal / 16 || pos[i + 1] > 13) continue;
    const [u, v] = G.local(pos[i], pos[i + 2]);
    assert.ok(v < -hv && pos[i + 1] > 11, 'shield on the wrong side');
    shields.add(Math.floor(u + 4));
  }
  assert.equal(shields.size, 8);
  for (const sign of [-1, 1]) {
    const jamb = ray(3.6, sign * (hv + 2), 4, 0, -sign, 0);
    assert.ok(jamb && jamb.distance < 1.55);
  }
});

test('OTBT vault attenuates daylight and night lighting towards the centre and stays in one batch', () => {
  const { col, uv1, tris } = b.sink;
  const wallLight = (v) => {
    const i = ray(0, v, 3.2, 1, 0, 0).face.a;
    return [col[i * 3], uv1[i * 2]];
  };
  const centre = wallLight(0);
  for (const sign of [-1, 1]) {
    const entrance = wallLight(sign * (hv - 0.1));
    assert.ok(centre[0] < entrance[0] && centre[1] < entrance[1]);
  }
  assert.equal(mesh.geometry.groups.length, 0);
  assert.ok(tris < 20000, 'exceeds the Prague landmark budget');
});

test('OTBT gallery has deep openings, projecting supports and an unbroken soffit on four faces', () => {
  for (const sign of [-1, 1]) for (const side of [true, false]) {
    const half = side ? 5.65 : hv;
    const edge = (v, y, up = false) => {
      const along = (half + v) * sign, dir = up ? 0 : -sign;
      return side ? ray(0.25 + along, 0, y, dir, 0, +up) : ray(0.25, along, y, 0, dir, +up);
    };
    assert.ok(edge(2, 31.12).distance > 2, 'solid wall in place of the arcade');
    assert.ok(edge(2, 30.45).distance < 1.4, 'missing edge of walk');
    assert.ok(edge(2, 29.71).distance < 1.63, 'missing relieving arch');
    assert.ok(edge(0.31, 31.16, true).distance < 1, 'sky visible between the shaft and eaves');
  }
  mesh.geometry.computeBoundingBox();
  assert.ok(Math.abs(mesh.geometry.boundingBox.max.y - 47.15) < 0.01);
});

test('OTBT inclined paving reaches both mouths and keeps its flagstone coordinates through the shade', () => {
  const terrain = { heightAt(x, z) {
    const [u, v] = G.local(x, z);
    return 192 - 0.17 * v - 0.03 * u;
  } };
  const batch = new LandmarkBatch();
  batch.add(tower, f, 190, terrain);
  const { pos, uv, uv1, tris } = batch.sink;
  let town = -Infinity, bridge = Infinity;
  for (let i = 0, j = 0; i < pos.length; i += 3, j += 2) {
    if (uv[j] !== K.flagstone / 16) continue;
    const [x, y, z] = pos.slice(i, i + 3);
    const [u, v] = G.local(x, z);
    assert.ok(Math.abs((uv1[j] - 0.5) * 512 - u) < 1e-6);
    assert.ok(Math.abs((uv1[j + 1] - 0.5) * 512 - v) < 1e-6);
    if (Math.abs(v) > hv) assert.ok(Math.abs(y - terrain.heightAt(x, z) - 0.12) < 1e-6);
    if (v > hv) bridge = Math.min(bridge, y);
    if (v < -hv) town = Math.max(town, y);
  }
  assert.ok(town > bridge + 2);
  assert.ok(tris < 20000);
});
