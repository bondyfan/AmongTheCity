import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
const { treeReach, fitTree, wallDistance, FACADE_GAP, TREE_BORDER } = await import('../js/tree-clearance.js');
const { SP, SPECIES, treeSpec, mappedTree } = await import('../js/treeshapes.js');
const { nearModel, avenueLinden, shrubModel } = await import('../js/treemodels.js');
const { climate } = await import('../js/climate.js');
const { buildChunkMeshes, makeMaterials } = await import('../js/meshes.js');
const { chunkSpec, applySpec, withJunctions } = await import('../js/chunkspec.js');
const { CityWorld } = await import('../js/city.js');
const { TreeSolids } = await import('../js/treesolid.js');

const rect = (x, z, w, d) => [[x,z], [x+w,z], [x+w,z+d], [x,z+d]];

test('facade distance follows real edges, inner courtyards and corners', () => {
  const b = { o: rect(0,0,50,50), i: [rect(10,10,30,30)] };
  assert.equal(wallDistance([b], 5, 6), 0);
  assert.equal(wallDistance([b], 0, 10), 0);
  assert.equal(wallDistance([b], -3, -4), 5);
  assert.equal(wallDistance([b], 25, 25), 15);
  assert.equal(wallDistance([b], 12, 25), 2);
  const triangle = { o: [[0,0], [20,0], [0,20]] };
  assert.ok(Math.abs(wallDistance([triangle], 13, 13) - 3*Math.SQRT2) < 1e-6);
});

test('both trunks at the seven-storey Polabiny block are inside the balcony reserve', () => {
  const houses = [{ o: [[292.1,-2047.5], [368.9,-2060.3], [370.7,-2049.2], [294,-2036.5]] }];
  for (const [x,z,h] of [[302.52,-2037.44,12.59], [306.1,-2037.05,9.19]]) {
    const t = { x, z, h, wild: true, forest: true, seed: 33 };
    const d = wallDistance(houses, x, z);
    assert.ok(d > 0 && d < FACADE_GAP);
    assert.equal(fitTree(t, treeSpec(t, 0, {}), houses), false);
  }
});

test('pruning preserves position and leaves space for wind even on a measured tree', () => {
  const houses = [{ o: rect(0,0,30,30) }];
  const t = mappedTree({ p: [[35, 10, 0, 14, 6]], _id: 54 });
  const s = treeSpec(t, 0, {});
  assert.ok(treeReach(s) + FACADE_GAP > 5);
  assert.ok(fitTree(t, s, houses));
  assert.equal(t.fitted.h, 14);
  assert.equal(t.fitted.lean, 0);
  assert.ok(t.fitted.rx < s.rx);
  assert.ok(treeReach(t.fitted) + FACADE_GAP <= 5 + 1e-6);
  assert.deepEqual([t.x,t.z], [35,10]);
  const open = { ...t, x: 65, fitted: undefined };
  assert.ok(fitTree(open, s, houses));
  assert.equal(open.fitted, undefined);
});

test('the safety envelope contains both variants of each near model, foliage cards and bare branches', () => {
  const wasBare = climate.bare;
  try {
    for (const bare of [false,true]) {
      climate.bare = bare;
      for (let sp = 0; sp < SPECIES.length; sp++) for (const variant of [0,1]) {
        const geometries = [sp === SP.SHRUB ? shrubModel(variant) : nearModel(sp, variant)];
        if (!bare && ![SP.POPLAR,SP.SPRUCE,SP.PINE,SP.PALM,SP.SHRUB].includes(sp))
          geometries.push(avenueLinden(variant, sp));
        for (const g of geometries) {
          const a = g.attributes.position.array;
          let r = 0, top = 0;
          for (let j = 0; j < a.length; j += 3) {
            r = Math.max(r, Math.hypot(a[j], a[j+2]));
            top = Math.max(top, a[j+1]);
          }
          const s = { sp, h: 45, lean: sp === SP.PALM ? .26 : .075, rx: 12 };
          assert.ok(r <= treeReach({ sp, h: 0, rx: 1, lean: 0 }) - .12, SPECIES[sp].name);
          assert.ok((top-1)*(1-SPECIES[sp].b)*.5 <= .4);
          assert.ok(treeReach(s) + FACADE_GAP <= TREE_BORDER);
          g.dispose();
        }
      }
    }
  } finally { climate.bare = wasBare; }
});

const cell = () => ({ roads: [], rails: [], buildings: [], water: [], green: [], paved: [],
  trees: [], signs: [], crossings: [], furniture: [], barriers: [], power: [], calming: [] });

test('a neighbouring building prunes or rejects mapped trees identically on the main thread and worker', () => {
  const a = cell(), b = cell();
  a.trees = [[119,12], [30,40], [119,80]].map(([x,z],i) =>
    ({ p: [[x,z,0,23,24]], _id: i+1, _home: '0,0' }));
  b.buildings.push({ o: rect(120.3,1,25,25) }, { o: rect(135,60,30,40) });
  const city = { chunkIndex: new Map([['0,0',a],['1,0',b]]), tile:4800, pois:[], waterways:[] };
  const mats = makeMaterials();
  Object.assign(mats, { trees:true, facades:false, lamps:false, hidden:new Set() });
  const { spec } = chunkSpec({city,mats},0,0,'full',null);
  assert.equal(spec.cells['1,0'].houses.length,2);
  const posted = applySpec(structuredClone(spec), {});
  const here = buildChunkMeshes(city,0,0,mats,'full');
  const there = withJunctions(posted.junctions, posted.clusters,
    () => buildChunkMeshes(posted.city,0,0,posted.mats,'full'));
  const crowns = group => group.getObjectByName('trees-far');
  assert.equal(crowns(here).count,2);
  assert.deepEqual(crowns(here).instanceMatrix.array,crowns(there).instanceMatrix.array);
  const m = crowns(here).instanceMatrix.array;
  assert.ok(Math.hypot(m[16],m[17],m[18]) < 12);
  const trunks = new TreeSolids();
  CityWorld.prototype._registerTrees.call({trunks,mats}, '0,0', here);
  assert.equal(trunks.near(119,12,1,undefined,[]),0);
  assert.equal(trunks.near(30,40,1,undefined,[]),1);
  assert.equal(trunks.near(119,80,1,undefined,[]),1);
  for (const group of [here,there]) group.traverse(o => o.geometry?.dispose());
});

test('a late building tile invalidates diagonal tree neighbours and pending builds only', () => {
  const pending = { stale:false };
  const w = Object.assign(Object.create(CityWorld.prototype), {
    city:{ chunkIndex:new Map([['1,1',{ buildings:[{o:rect(121,121,5,5)}] }]]) },
    trunks:{ recs:new Map([['0,0',{}], ['4,4',{}]]) }, mats:{ trees:true },
    built:new Map([['0,0',{}], ['4,4',{}]]), _inflight:new Map([['1,0',pending]]),
    viewChunks:8, shellChunks:1, farChunks:1,
  });
  w._recheckTreeBorders(new Set(['1,1']));
  assert.deepEqual([...w._stale], ['0,0']);
  assert.equal(pending.stale,true);
});
