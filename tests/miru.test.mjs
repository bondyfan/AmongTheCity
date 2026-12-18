import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { onMiru, promenadeWalks } from '../js/miru.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { SP, treeSpec } = await import('../js/treeshapes.js');
const { avenueLinden } = await import('../js/treemodels.js');

const { climate } = await import('../js/climate.js');
const { trackSteps, trackUniforms } = await import('../js/miru-weather.js');
const { updateMiru, scans } = await import('../js/miru-material.js');

test('street footprint stays local and leaves other cities unloaded', () => {
  assert(onMiru(1244, -563.77));
  assert(onMiru(1395, -623.4));
  assert(!onMiru(1244, -533));
  assert(!onMiru(1550, -688.62));
  updateMiru({ x: -96400, y: 210, z: -6300 });
  assert(Object.values(scans).every((t) => !t.value));
});

test('both shopping paths stay on opposite pavements and have stable shared ids', () => {
  const way = {
    p: [
      [1438, -642.5],
      [1225.5, -555.9],
    ],
    d: 1,
    t: 'living_street',
  };
  const paths = promenadeWalks(way);
  assert.equal(paths.length, 2);
  assert.deepEqual(paths, promenadeWalks({ ...way, p: [...way.p].reverse() }));
  assert.notEqual(paths[0]._id, paths[1]._id);
  for (const [i, path] of paths.entries())
    for (const [x, z] of path.p) {
      assert(onMiru(x, z));
      assert((z + 547.45 + (x - 1204) * 0.408) * (i ? 1 : -1) > 4);
    }
  assert.equal(promenadeWalks({ ...way, t: 'motorway' }), null);
});

test('instanced lindens have finite leaf UVs in summer and bare winter branches', () => {
  const out = {};
  treeSpec({ seed: 82, x: 1255.6, z: -572, th: 5 }, 24, out);
  assert.equal(out.sp, SP.LINDEN);
  assert(out.h >= 5 && out.h <= 6.5);
  const old = climate.bare;
  try {
    for (const variant of [0, 1]) {
      climate.bare = false;
      const g = avenueLinden(variant);
      assert.equal(g.attributes.sprayUV.count, g.attributes.position.count);
      for (const attr of Object.values(g.attributes)) assert(attr.array.every(Number.isFinite));
      assert(g.index.array.every((i) => i < g.attributes.position.count));
      climate.bare = true;
      const bare = avenueLinden(variant);
      assert(!bare.attributes.sprayUV);
      assert(bare.index.count < g.index.count);
    }
  } finally {
    climate.bare = old;
  }
});

test('shoe marks are bounded, stationary-safe and reset with weather or a jump in location', () => {
  const old = climate.snow;
  const p = { pos: { x: 1250, z: -566 }, grounded: true };
  const u = trackUniforms.uStep.value;
  try {
    climate.snow = 1;
    trackSteps(p, true, 1);
    trackSteps(p, true, 2);
    assert.equal(u.z, 0);
    for (let i = 0; i < 24; i++) {
      p.pos.x += 0.7;
      p.pos.z -= 0.28;
      trackSteps(p, true, i + 3);
    }
    assert.equal(u.z, 16);
    p.pos.x += 5;
    trackSteps(p, true, 29);
    assert.equal(u.z, 0);
    p.pos.x += 0.85;
    trackSteps(p, true, 30);
    assert.equal(u.z, 1);
    climate.snow = 0;
    trackSteps(p, true, 31);
    assert.equal(u.z, 0);
  } finally {
    climate.snow = old;
  }
});

test('the avenue releases and reloads its two walkable paths with its road', async () => {
  const { Pedestrians } = await import('../js/pedestrians.js');
  const tile = {
    roads: [
      {
        _id: 62,
        d: 1,
        t: 'living_street',
        w: 4.5,
        p: [
          [1438, -642.5],
          [1225.5, -555.9],
        ],
      },
    ],
  };
  let reload;
  const crowd = new Pedestrians(
    { add() {}, remove() {} },
    {
      roads: tile.roads,
      onTileLoaded(fn) {
        reload = fn;
      },
    },
  );
  assert.equal(crowd.paths.length, 2);
  reload(tile);
  assert.equal(crowd.paths.length, 2);
  crowd.releaseTile(tile);
  assert.equal(crowd.paths.length, 0);
  assert.equal(crowd._cells.size, 0);
  assert.equal(crowd._ends.size, 0);
  reload(tile);
  assert.equal(crowd.paths.length, 2);
});

test('exterior draw range preserves shell, restores rooms and never hides damage', async () => {
  const { readFileSync } = await import('node:fs');
  const { Scene } = await import('three');
  const { buildingPlan, hasInterior } = await import('../js/interiors.js');
  const { BuildingModel } = await import('../js/destructible.js');
  const tile = JSON.parse(readFileSync(new URL('../public/data/tiles/0_-1.json', import.meta.url)));
  const f = tile.buildings.find((b) => b.n === 'Kanzelsberger' && hasInterior(b));
  assert(f);
  f._id = 213;
  const plan = buildingPlan(f, [], [], 220);
  // Textured signs use a DOM canvas, independent of the three room buffers.
  plan.sign = plan.brand = null;
  plan.facades = false;
  const model = new BuildingModel(new Scene(), f, plan, {}, { shellOnly: true });
  model.addShell();
  const counts = () => [model._solid, model._shell, model._glass].map((m) => m?.count ?? 0);
  const shell = counts();
  for (const _ of model.ensureInteriorGen()) {
  }
  const full = counts();
  assert.notDeepEqual(full, shell);
  const pieces = model.pieces.length;
  model.showRooms(false);
  assert.deepEqual(counts(), shell);
  assert.equal(model.pieces.length, pieces);
  model.showRooms(true);
  assert.deepEqual(counts(), full);
  model.damaged = true;
  model.showRooms(false);
  assert.deepEqual(counts(), full);
  model.dispose();
});
