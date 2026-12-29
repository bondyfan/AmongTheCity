import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
const THREE = await import('three');
const { CityWorld } = await import('../js/city.js');
const { roadReady } = await import('../js/road-demand.js');
const { buildChunkMeshes, makeMaterials } = await import('../js/meshes.js');
const { encode } = await import('../js/geomcodec.js');
const { freezeStatic } = await import('../js/scenegraph.js');

function fixture() {
  const world = Object.assign(Object.create(CityWorld.prototype), {
    scene: new THREE.Scene(), mats: {}, queue: [], workersFirst: true, landBytes: 900000,
    _inflight: new Map(), _ribbonFlights: new Map(), _farRibbons: new Map(),
    _detail: new Map(), _roadPlan: { needed: new Map() }, received: [],
    _finalizeBuild(flight) { this._detail.set(flight.key, flight.lod); },
  });
  world.enqueue = (key, lod, ...bytes) => {
    const job = { done: true, reply: { payload: { buffers: bytes.map(n => new ArrayBuffer(n)) } } };
    const pool = { finish() { world.received.push(key); return { group: new THREE.Group() }; } };
    if (lod === 'roads') {
      world._roadPlan.needed.set(key, 1);
      world._farRibbons.set(key, null);
      world._ribbonFlights.set(key, { job, pool });
    } else world._inflight.set(key, { key, lod, job, pool });
    return job;
  };
  return world;
}

test('four road replies at a Pardubice cell crossing share the driving upload budget', () => {
  const w = fixture();
  // Encoded road sizes from four owners added at x=720, z=-120.
  w.enqueue('11,-7', 'roads', 312024);
  w.enqueue('13,-3', 'roads', 936204);
  w.enqueue('12,-6', 'roads', 241332);
  w.enqueue('12,-2', 'roads', 494100);
  assert.equal(w._landMeshes(Infinity), true);
  assert.deepEqual(w.received, ['11,-7']);
  assert.equal(roadReady(w, '13,-3'), false);
  assert.equal(w._landMeshes(Infinity), true);
  assert.deepEqual(w.received, ['11,-7', '13,-3']);
  assert.equal(w._landMeshes(Infinity), false);
  assert.deepEqual(w.received, ['11,-7', '13,-3', '12,-6', '12,-2']);
  assert.equal(w.scene.children.length, 4);
});

test('a late reply cannot block a ready one, or an endless line of chunks starve roads', () => {
  const w = fixture();
  const late = w.enqueue('7,1', 'roads', 500000);
  late.done = false;
  w.enqueue('1,1', 'full', 300000, 200000);
  w.enqueue('2,1', 'shell', 400000);
  w.enqueue('3,1', 'ground', 1);
  w.enqueue('8,1', 'roads', 1000000);
  w._landMeshes(Infinity);
  assert.deepEqual(w.received, ['1,1', '2,1']);
  w._landMeshes(Infinity);
  assert.deepEqual(w.received, ['1,1', '2,1', '8,1']);
  late.done = true;
  w._landMeshes(-1);
  assert.equal(w.received.at(-1), '3,1');
  w._landMeshes(-1);
  assert.equal(w.received.at(-1), '7,1');
});

test('boot keeps unbounded throughput and a full cell supersedes a queued road', () => {
  const w = fixture();
  w.workersFirst = false;
  w.landBytes = Infinity;
  w.enqueue('0,0', 'full', 1000000);
  w.enqueue('0,0', 'roads', 1000000);
  w.enqueue('7,1', 'roads', 1000000);
  assert.equal(w._landMeshes(Infinity), false);
  assert.equal(w._ribbonFlights.size, 0);
  assert.equal(w._farRibbons.has('0,0'), false);
  assert.equal(w.scene.children.length, 1);
});

test('a declined road is sliced, keeps the old mesh until ready and matches an atomic build', t => {
  const w = fixture();
  const key = '0,0', old = new THREE.Group();
  const roads = [20, 40, 60, 80].map((z, i) => ({
    d: 1, t: 'residential', w: 7, p: [[5,z],[115,z]], _id: i+1, _home: key,
  }));
  const cell = { buildings: [], roads, rails: [], water: [], green: [], paved: [], trees: [], barriers: [] };
  w.city = { chunkIndex: new Map([[key, cell]]), tile: 4800 };
  w.mats = makeMaterials();
  w.mats.terrain = { res: 20, ready: () => true, heightAt: () => 221 };
  w._roadPlan.needed.set(key, 1);
  w._dirtyRibbons = new Set([key]);
  w._farRibbons.set(key, old);
  w.scene.add(old);
  w.pool = { ready: 1, free: () => 1, submit: () => null };
  const expected = encode(freezeStatic(buildChunkMeshes(w.city, 0, 0, w.mats, 'roads')), w.mats);
  let tick = 0;
  t.mock.method(performance, 'now', () => ++tick);
  w._sweepFarRibbons({x: 400, z: 0}, 2, w._roadPlan);
  assert.equal(w._syncFlight.lod, 'roads');
  // A chunk in another queue may have the same owner.
  const shell = w.enqueue(key, 'shell', 32);
  shell.done = false;
  let steps = 0;
  while (w._syncFlight && steps++ < 100) {
    assert.equal(w._farRibbons.get(key), old);
    assert.equal(old.parent, w.scene);
    assert.equal(roadReady(w, key), false);
    w._landMeshes(Infinity);
    w._pumpBuild(-1);
  }
  assert.ok(steps > 3 && steps < 100);
  assert.equal(old.parent, null);
  assert.equal(roadReady(w, key), true);
  assert.equal(w._inflight.get(key).job, shell);
  const actual = encode(w._farRibbons.get(key), w.mats);
  assert.deepEqual(actual.meta, expected.meta);
  assert.deepEqual(actual.buffers, expected.buffers);
});
