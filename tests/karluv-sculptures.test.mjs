import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
const { Kit, LandmarkSink, K } = await import('../js/landmarkskit.js');
const { bridgeSculpture } = await import('../js/landmarks-karluv-statues.js');
const { GOLD } = await import('../js/landmarks-parts.js');
const { buildKarluv, PIERS, axisAt } = await import('../js/landmarks-karluv.js');

function carving(i, side) {
  const kit = new Kit(new LandmarkSink(), 0);
  kit.floodFn = () => 0.9;
  bridgeSculpture(kit, [0, 0, 0], 1, 0, i, side, 0x3b3833, GOLD);
  return kit.s;
}

test('all thirty carvings have sound surfaces, a floodlight and no luminous panes', () => {
  for (let i = 0; i < PIERS.length; i++) for (const side of [-1, 1]) {
    const { pos, nrm, col, uv, uv1 } = carving(i, side);
    assert.ok(pos.every(Number.isFinite));
    assert.ok(col.every(c => c >= 0 && c <= 1));
    assert.equal(nrm.length, pos.length);
    assert.equal(col.length, pos.length);
    for (let j = 0; j < pos.length; j += 3) {
      assert.ok(Math.abs(Math.hypot(nrm[j], nrm[j + 1], nrm[j + 2]) - 1) < 1e-6);
      const k = j / 3 * 2;
      assert.ok([K.metal, K.stone].includes(uv[k] * 16));
      assert.equal(uv[k + 1], 0);
      assert.equal(uv1[k], 0.9);
    }
  }
});

test('the bridge keeps a plinth centred on both parapets of every pier and leaves the path clear', () => {
  const kit = new Kit(new LandmarkSink(), 0);
  buildKarluv(kit, { key: 'all', chunkOf: () => 'all', terrain: { heightAt: () => 186 }, roads: [] });
  const { pos, uv1 } = kit.s;
  const bases = new Map();
  for (let j = 0; j < pos.length; j += 3) {
    if (uv1[2 * j / 3] !== 0.9 || pos[j + 1] > 193.5) continue;
    const x = pos[j], z = pos[j + 2];
    const i = PIERS.findIndex(s => {
      const [cx, cz, dx, dz] = axisAt(s);
      return Math.abs(dx * (x - cx) + dz * (z - cz)) < 0.9;
    });
    assert.ok(i >= 0);
    const [cx, cz, , , nx, nz] = axisAt(PIERS[i]);
    const v = (x - cx) * nx + (z - cz) * nz;
    assert.ok(Math.abs(v) >= 4.15 - 1e-6 && Math.abs(v) <= 5.45 + 1e-6);
    const key = i + '/' + Math.sign(v);
    const extent = bases.get(key) || [Infinity, -Infinity];
    bases.set(key, [Math.min(extent[0], Math.abs(v)), Math.max(extent[1], Math.abs(v))]);
  }
  assert.equal(bases.size, 30);
  for (const [a, b] of bases.values()) assert.ok(Math.abs((a + b) / 2 - 4.8) < 1e-6);
});

// Scan a horizontal slice through the triangles from a specified angle.
// A hand, pole or second head must leave air between solid silhouettes.
function outlines({pos}, height, slope) {
  const edges = [];
  for (let j = 0; j < pos.length; j += 9) {
    const cuts = [];
    for (let t = 0; t < 3; t++) {
      const a = j + t * 3, b = j + (t + 1) % 3 * 3;
      if ((pos[a + 1] < height) === (pos[b + 1] < height)) continue;
      const u = (height - pos[a + 1]) / (pos[b + 1] - pos[a + 1]);
      cuts.push((pos[a] + slope * pos[a + 2]) * (1 - u) + (pos[b] + slope * pos[b + 2]) * u);
    }
    if (cuts.length === 2) edges.push([Math.min(...cuts), Math.max(...cuts)]);
  }
  const spans = [];
  for (const [a, b] of edges.sort((a, b) => a[0] - b[0])) {
    const prev = spans.at(-1);
    if (!prev || a > prev[1] + 0.045) spans.push([a, b]);
    else prev[1] = Math.max(prev[1], b);
  }
  return spans;
}

test('the large groups separate heads, the shaft of the cross and raised arms in more than one view', () => {
  const north = carving(2, 1), south = carving(2, -1);
  for (const slope of [0, 0.68]) {
    const heads = outlines(north, 4.32, slope);
    assert.equal(heads.length, 3, 'cross must clear both heads');
    assert.ok(heads[1][1] - heads[1][0] < 0.2, 'cross between the figures');
    assert.ok(outlines(north, 3.8, slope).length >= 2, 'offering hand');
    assert.ok(outlines(south, 4.24, slope).length >= 3, 'two heads and a blessing hand');
  }
});
