import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { register } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { airPavement } from '../js/airfield-paving.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { loadCity, roadGradeY } = await import('../js/geo.js');
const { CityWorld } = await import('../js/city.js');
const { makeMaterials, buildChunkMeshes } = await import('../js/meshes.js');
const { SURF } = await import('../js/surfaces.js');
const { CHUNK, LAYER_Y } = await import('../js/config.js');
const { runwayPaint } = await import('../js/runway.js');

const terrain = { res: 20, ready: () => true, heightAt: (x, z) => 221 + .002*x + .003*z, missed: false };
async function field(roads) {
  const saved = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ buildings: [], trees: [], roads }) });
  try {
    const city = await loadCity('runway-fixture');
    return Object.assign(Object.create(CityWorld.prototype), {
      city, terrain, ground: { classAt: () => 0 },
    });
  } finally { globalThis.fetch = saved; }
}

const runway = (t = 'runway', s = 'concrete') =>
  ({ t, s, w: 75, ref: '09/27', d: 0, v: 0, p: [[10, 112], [2510, 112]] });

test('tyres ride the levelled asphalt across a cell border, with square thresholds and no street traffic', async () => {
  const r = runway(), w = await field([r]);
  for (const z of [75, 112, 149]) {
    const track = {};
    for (let x = 10; x <= 2510; x += 2) {
      const expected = roadGradeY(r, x - 10, terrain) + LAYER_Y.road;
      const s = w.surfaceY(x, z, track.y, track);
      assert.ok(s.road && Math.abs(s.y - expected) < .001, 'lost contact at ' + [x, z]);
    }
  }
  for (const [x, z] of [[9, 112], [2511, 112], [1250, 72], [1250, 152]])
    assert.equal(w.surfaceY(x, z).road, false);
  assert.equal(r.d, 0);
});

test('taxiways are paved but soft strips and footpaths keep their own surface', async () => {
  for (const [kind, surface, paved] of [['taxiway', 'concrete', true], ['taxilane', undefined, true],
    ['runway', 'grass', false], ['airstrip', 'gravel', false], ['footway', 'asphalt', false]]) {
    const r = runway(kind, surface);
    const w = await field([r]);
    assert.equal(airPavement(r), paved);
    assert.equal(w.surfaceY(750, 112).road, paved);
    assert.equal(r.d, 0);
  }
});

test('a taxiway on rising terrain does not put a step across the runway edge', async () => {
  const r = runway();
  const taxi = { t: 'taxiway', s: 'asphalt', d: 0, w: 23, p: [[300, 410], [300, 150]] };
  const w = await field([r, taxi]);
  const grade = roadGradeY(r, 290, terrain) + LAYER_Y.road;
  for (let x = 285; x <= 315; x++) {
    const s = w.surfaceY(x, 148);
    assert.ok(s.road && Math.abs(s.y - grade) < .04);
  }
});

test('real airport ways keep continuous stationing, including the reversed Mahé end', async () => {
  for (const [path, lengths] of [['cz/tiles/-1_0.atc', { '09/27': 2499 }],
    ['cz/tiles/-23_-2.atc', { '06/24': 3724, '12/30': 3255 }],
    ['mahe/tiles/1_-20.json', { '13/31': 2987 }]]) {
    const bytes = await readFile(new URL('../public/data/regions/' + path, import.meta.url));
    const data = path.endsWith('atc') ? decodeMap(gunzipSync(bytes)) : JSON.parse(bytes);
    const ways = data.roads.filter(r => r.t === 'runway' && r.ref in lengths);
    const w = await field(ways);
    for (const [ref, expected] of Object.entries(lengths)) {
      const sections = ways.filter(r => r.ref === ref);
      assert.ok(sections.length);
      const stations = [];
      for (const r of sections) {
        const { length, offset, near, far, reverse } = r._runway;
        assert.ok(Math.abs(length - expected) < 3, ref + ' length ' + length);
        assert.equal(near + '/' + far, ref);
        stations.push(reverse ? [offset - r._len, offset] : [offset, offset + r._len]);
        for (let i = 1; i < r.p.length; i++) {
          const [x,z] = r.p[i-1], [ex,ez] = r.p[i];
          const n = Math.ceil(Math.hypot(ex-x,ez-z) / 5);
          for (let k = 0; k <= n; k++) {
            const px = x + (ex-x)*k/n, pz = z + (ez-z)*k/n;
            assert.equal(w.surfaceY(px, pz).road, true, ref + ' at ' + [px,pz]);
          }
        }
      }
      stations.sort((a,b) => a[0]-b[0]);
      for (let i = 1; i < stations.length; i++) assert.ok(Math.abs(stations[i][0] - stations[i-1][1]) < 1e-5);
    }
  }
});

test('the middle of a runway draws locally at full and shell detail, with paint following the asphalt', async () => {
  const r = runway(), w = await field([r]);
  const mats = { ...makeMaterials(), trees: false, facades: false, terrain };
  const cx = 10;
  for (const lod of ['full', 'shell', 'ground', 'roads']) {
    const group = buildChunkMeshes(w.city, cx, 0, mats, lod);
    let paint = 0, tar = 0;
    for (const m of group?.children ?? []) {
      const { position, surf, uv, normal } = m.geometry?.attributes ?? {};
      if (!surf || !uv) continue;
      for (let i = 0; i < position.count; i++) {
        const s = surf.getX(i);
        if (s !== SURF.paint && s !== SURF.asphalt) continue;
        const x = position.getX(i) + group.position.x + m.position.x;
        assert.ok(x >= cx * CHUNK - 2 && x <= (cx + 1) * CHUNK + 2);
        assert.ok(normal.getY(i) > .99);
        const deck = roadGradeY(r, x - 10, terrain);
        if (s === SURF.paint) {
          paint++;
          assert.ok(Math.abs(position.getY(i) - deck - LAYER_Y.marking) < .01);
        } else {
          tar++;
          assert.ok(uv.getY(i) <= -1, 'cleared asphalt UV lost');
          assert.ok(Math.abs(position.getY(i) - deck - LAYER_Y.road) < .01);
        }
      }
    }
    if (lod === 'roads') assert.equal(tar + paint, 0, 'overlay duplicates runway');
    else assert.ok(paint > 0 && tar > 0, lod + ' needs paint and asphalt');
  }
});

test('paint respects both thresholds and never restarts at a centre seam', () => {
  const marks = s => {
    const lines = [];
    runwayPaint(s, s + 1, 22.5, { length: 3000, near: '13', far: '31' },
      (a, b, l, r) => { if (a <= s && s < b) lines.push([l, r]); });
    return lines;
  };
  assert.equal(marks(15).length, 14);
  assert.equal(marks(2985).length, 14);
  assert.ok(marks(1500).length <= 3);
  assert.ok(marks(64).length > 2);
});
