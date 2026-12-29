// ---- earthworks: the terrain conforms to the roads --------------------------
// Every visual disaster this project fought — terrain lying across a
// carriageway, torn edges, two-metre kerb walls — came from roads negotiating
// with a fixed terrain. The survey is not ground anyone built on; a real road
// comes with earthworks. These tests pin the contract: under a deck the ground
// IS the deck's grade, the shoulder blends smoothly back into the survey, and
// ground no road reaches keeps every decimetre the surveyor measured.

import test from 'node:test';
import assert from 'node:assert';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));

const { Terrain } = await import('../js/terrain.js');
const { conformTerrainTile } = await import('../js/city.js');
const { roadGradeY, polylineLength, chunkKey } = await import('../js/geo.js');

const TILE = 4800, RES = 20;

/** A tile whose survey is a lumpy sine field — creases everywhere. */
function lumpyTerrain() {
  const t = new Terrain(TILE, RES);
  const g = new Int16Array(t.n * t.n);
  for (let j = 0; j < t.n; j++) {
    for (let i = 0; i < t.n; i++) {
      g[j * t.n + i] = Math.round((2200 + 8 * Math.sin(i * 0.9) + 6 * Math.sin(j * 1.3)));
    }
  }
  t.grids.set('0,0', g);
  return t;
}

function cityWith(roads) {
  let id = 0;
  const chunkIndex = new Map();
  for (const r of roads) {
    r._id = ++id;
    r._len = polylineLength(r.p);
    for (const [x, z] of r.p) {
      const k = chunkKey(x, z);
      let c = chunkIndex.get(k);
      if (!c) chunkIndex.set(k, c = { buildings: [], roads: [], rails: [], water: [], green: [], paved: [], trees: [] });
      if (!c.roads.includes(r)) c.roads.push(r);
    }
    // …and every chunk between consecutive points, the way bucketize does
    for (let k = 0; k < r.p.length - 1; k++) {
      const [ax, az] = r.p[k], [bx, bz] = r.p[k + 1];
      const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 60);
      for (let s = 0; s <= steps; s++) {
        const kk = chunkKey(ax + (bx - ax) * (s / steps), az + (bz - az) * (s / steps));
        let c = chunkIndex.get(kk);
        if (!c) chunkIndex.set(kk, c = { buildings: [], roads: [], rails: [], water: [], green: [], paved: [], trees: [] });
        if (!c.roads.includes(r)) c.roads.push(r);
      }
    }
  }
  return { chunkIndex };
}

test('under the deck, the ground IS the grade', () => {
  const t = lumpyTerrain();
  const road = { d: 1, t: 'primary', w: 9, p: [[200, 600], [1000, 600]] };
  const city = cityWith([road]);
  assert.equal(conformTerrainTile(t, city, 0, 0), true, 'the bake reported nothing moved');

  let worst = 0;
  for (let x = 260; x <= 940; x += RES) {
    const gy = roadGradeY(road, x - 200, t);
    worst = Math.max(worst, Math.abs(t.heightAt(x, 600) - gy));
  }
  assert.ok(worst < 0.06,
    `ground under the carriageway strays ${worst.toFixed(2)} m from the deck grade`);
});

test('the shoulder blends, and the far field keeps the survey', () => {
  const t = lumpyTerrain();
  const raw = t.grids.get('0,0').slice();
  const road = { d: 1, t: 'primary', w: 9, p: [[200, 600], [1000, 600]] };
  conformTerrainTile(t, cityWith([road]), 0, 0);
  const g = t.grids.get('0,0');
  // 30 m out: beyond hw 4.5 + fall 14, the survey must be untouched
  let touched = 0;
  for (let j = 0; j < t.n; j++) {
    for (let i = 0; i < t.n; i++) {
      const z = j * RES;
      if (Math.abs(z - 600) < 30) continue;
      if (g[j * t.n + i] !== raw[j * t.n + i]) touched++;
    }
  }
  assert.equal(touched, 0, `${touched} samples moved outside the earthworks`);
});

test('a second bake starts from the survey, not from the last bake', () => {
  const t = lumpyTerrain();
  const road = { d: 1, t: 'primary', w: 9, p: [[200, 600], [1000, 600]] };
  const city = cityWith([road]);
  conformTerrainTile(t, city, 0, 0);
  const after1 = t.grids.get('0,0').slice();
  // a data tile arrives; the world re-marks the terrain tile un-conformed
  t._conformed.clear();
  conformTerrainTile(t, city, 0, 0);
  const after2 = t.grids.get('0,0');
  let drift = 0;
  for (let o = 0; o < after1.length; o++) if (after1[o] !== after2[o]) drift++;
  assert.equal(drift, 0, `${drift} samples drifted on re-bake — it compounded`);
});

// ---- in play, a tile's roads are levelled over frames before it is baked ----
// Measured in wave 3 on the drive out of the station: the bake was the first
// ask for the profile of every road of a tile, 400 to 840 ms of the main
// thread in one frame, one tile a second for the first seconds of play. The
// streamer now asks for those profiles a few milliseconds a frame and bakes
// when the last one is in (CityWorld._warmRoads).
test('with a frame budget the roads of a tile are levelled in slices, and all of them', async () => {
  const { CityWorld } = await import('../js/city.js');
  const t = lumpyTerrain();
  const roads = [];
  for (let k = 0; k < 400; k++)
    roads.push({ d: 1, t: 'residential', w: 6, p: [[100 + k * 10, 300], [100 + k * 10, 2300]] });
  const city = cityWith(roads);
  const w = Object.assign(Object.create(CityWorld.prototype), { terrain: t, city });

  // no budget (boot, and every other test): nothing to wait for
  assert.equal(w._warmRoads('0,0', 0, 0), true);
  assert.equal(w._warm, undefined, 'an unbudgeted world kept warm-up state');

  // a budget no levelling fits in: one road a call, never none (or it stalls)
  w.conformBudgetMs = 1e-6;
  let calls = 0;
  while (!w._warmRoads('0,0', 0, 0)) {
    calls++;
    assert.equal(w._warm.i, calls, 'a slice made no progress');
    assert.ok(calls < 1000, 'the warm-up never finished');
  }
  assert.ok(calls >= 100, `the whole tile was levelled in ${calls} slices: nothing was paced`);
  for (const r of roads) assert.ok(r._prof, 'a road was left unlevelled');

  // and the bake that follows gives the ground the unpaced bake gives
  conformTerrainTile(t, city, 0, 0);
  const t2 = lumpyTerrain();
  const roads2 = roads.map((r) => ({ d: r.d, t: r.t, w: r.w, p: r.p }));
  conformTerrainTile(t2, cityWith(roads2), 0, 0);
  assert.deepEqual(t.grids.get('0,0'), t2.grids.get('0,0'));
});

test('spawn ground yields before building meshes and matches a full survey bake', async () => {
  const { CityWorld } = await import('../js/city.js');
  const roads = () => Array.from({ length: 170 }, (_, i) =>
    ({ d: 1, t: 'residential', w: 6, p: [[200 + i * 10, 300], [200 + i * 10, 2300]] }));
  const terrain = lumpyTerrain();
  const world = Object.assign(Object.create(CityWorld.prototype), {
    terrain, city: { ...cityWith(roads()), tile: TILE }, built: new Map(),
    viewChunks: 3, shellChunks: 1, farChunks: 0, conformBudgetMs: Infinity,
  });
  const point = {x: 400, z: 1250};
  const progress = [];
  let yields = 0;
  const pause = async () => { yields++; };
  terrain._pending.add('1,0');
  await world.prepareGround(point, pause, value => progress.push(value));
  assert.equal(yields, 0);
  terrain._pending.clear();
  await world.prepareGround(point, pause, value => progress.push(value));
  assert.ok(yields > 0);
  assert.equal(world.conformBudgetMs, Infinity);
  assert.ok(!world._warm && !world._bake);
  assert.equal(progress.at(-1), 1);
  assert.ok(progress.every((v,i) => v >= (progress[i-1] ?? 0) && v <= 1));
  const reference = lumpyTerrain();
  conformTerrainTile(reference, cityWith(roads()), 0, 0);
  assert.deepEqual(terrain.grids.get('0,0'), reference.grids.get('0,0'));
  await world.prepareGround(point, () => assert.fail('already baked'), () => {});
});

test('a failed spawn preparation restores the original streaming budget', async () => {
  const { CityWorld } = await import('../js/city.js');
  const world = Object.assign(Object.create(CityWorld.prototype), {
    terrain: lumpyTerrain(), city: { tile: TILE }, conformBudgetMs: 3,
    _pickBake() { throw new Error('incomplete survey'); },
  });
  await assert.rejects(world.prepareGround({x:1, z:1}, async () => {}, () => {}), /incomplete survey/);
  assert.equal(world.conformBudgetMs, 3);
});
