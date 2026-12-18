import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { buildingPlan, streetPlan } from '../js/interiors.js';
import { chunkKey } from '../js/geo.js';
import { emitBalconies } from '../js/pieces.js';
register(new URL('./three-alias.mjs', import.meta.url));
const { Scene } = await import('three');
const { Interiors } = await import('../js/interiorsim.js');

function block() {
  const o = [[-296.1, -1271], [-283.4, -1273.1], [-266.6, -1173.2], [-279.3, -1171.1]];
  return { _id: 21, _home: chunkKey(...o[0]), o, t: 'residential', lv: 11, h: 35.3 };
}
const roads = [{ d: 1, p: [[-303, -1272], [-286, -1172]] }];
function setup() {
  const f = block();
  const cell = { buildings: [f], roads };
  const scene = new Scene();
  const city = { chunkIndex: new Map([[f._home, cell]]) };
  const terrain = { ready: () => true, heightAt: () => 217 };
  const sim = new Interiors(scene, city, { terrain, heightAt: terrain.heightAt });
  sim.setPrefetch(false);
  sim.drawR = 80;
  return { sim, f, scene, terrain };
}

test('Brožíkova uses identical balcony bays and five addresses before and after the visit', () => {
  const f = block();
  const street = streetPlan(f, roads, [f], 217);
  assert.equal(f._plan, undefined);
  assert.ok(!street.floors && !street.block.cores);
  assert.equal(street.block.entrances.length, 5);
  assert.ok(street.entrance.nx < -0.9, 'door must face the road');
  const visitor = buildingPlan(block(), roads, [f], 217);
  assert.deepEqual(street.block.entrances, visitor.block.entrances);
  const balconies = p => {
    const out = Object.assign([], { _seed: f._id, _seq: 0 });
    emitBalconies(out, { ...p, wallHex: 0xb5b0aa });
    return out;
  };
  const pieces = balconies(street);
  assert.ok(pieces.length > 100 && pieces.some(p => p.hz > 0.6 && p.balcony));
  assert.deepEqual(pieces, balconies(visitor));
});

test('one instanced draw on a drive past, no rooms or occupants, reused until release', () => {
  const { sim, f, scene } = setup();
  const pos = { x: -258, z: -1180 };
  for (let i = 0; i < 36; i++) sim.update(1 / 30, pos, false);
  const front = sim.exteriors.get(f._id);
  assert.equal(front.doors.length, 5);
  assert.equal(Object.keys(front.batch.meshes).length, 1);
  const mesh = front.batch.meshes.paint;
  assert.ok(mesh.isInstancedMesh && mesh.count > 400);
  assert.equal(mesh.parent, scene);
  assert.equal(sim.hidden.size, 0);
  assert.equal(sim.models.size, 0);
  assert.equal(f._plan, undefined);
  assert.equal(sim.occupants.length, 0);
  for (let i = 0; i < 20; i++) sim.update(1 / 30, pos, true);
  assert.equal(sim.exteriors.get(f._id), front);
  assert.equal(sim._fullQ?.length ?? 0, 0);
  sim.update(0.3, { x: 0, z: 0 }, false);
  assert.equal(mesh.parent, null);
  assert.equal(sim.exteriors.size, 0);
  sim.dispose();
});

test('walking up to any secondary entrance queues the real building, including a cold spawn', () => {
  for (const door of buildingPlan(block(), roads, [], 217).block.entrances) {
    for (const preload of [false, true]) {
      const { sim, f } = setup();
      sim.setPrefetch(preload);
      sim.update(1 / 30, { x: door.x + 1.4 * door.nx, z: door.z + 1.4 * door.nz }, true);
      assert.equal(sim._fullQ?.[0], f);
      assert.ok(f._ent.nx < -0.9);
      assert.equal(sim._shellQ?.length ?? 0, 0);
      sim.dispose();
    }
  }
});

test('street details wait for ground, ignore sealed buildings and release on shutdown', () => {
  const { sim, f, terrain } = setup();
  const pos = { x: -258, z: -1180 };
  terrain.ready = () => false;
  sim.update(0.3, pos, false);
  sim.update(0.3, pos, false);
  assert.equal(sim.exteriors.size, 0);
  terrain.ready = () => true;
  sim.update(0.3, pos, false);
  const mesh = sim.exteriors.get(f._id).batch.meshes.paint;
  sim.dispose();
  assert.equal(mesh.parent, null);
  const other = setup();
  other.f.sealed = true;
  other.sim.update(0.3, pos, false);
  other.sim.update(0.3, pos, false);
  assert.equal(other.sim.exteriors.size, 0);
  other.sim.dispose();
});

test('street details do not float when the city rebuilds the walls', () => {
  const { sim, f } = setup();
  const pos = { x: -258, z: -1180 };
  sim.world.built = new Map();
  sim.update(0.3, pos, false);
  sim.update(0.3, pos, false);
  assert.equal(sim.exteriors.size, 0);
  sim.world.built.set(f._home, {});
  sim.update(0.3, pos, false);
  const mesh = sim.exteriors.get(f._id).batch.meshes.paint;
  sim.world.built.clear();
  sim.update(1 / 60, pos, false);
  assert.equal(mesh.visible, false);
  sim.world.built.set(f._home, {});
  sim.update(1 / 60, pos, false);
  assert.equal(mesh.visible, true);
  sim.dispose();
});

test('queued street replacements never cover a damaged or currently occupied model', () => {
  const { sim, f } = setup();
  const pos = { x: -258, z: -1180 };
  const m = { f, house: {}, bb: {minX:-297, maxX:-266, minZ:-1274, maxZ:-1171}, dispose() {} };
  sim.models.set(f._id, m);
  sim.hidden.add(f._id);
  sim.update(0.3, pos, false);
  sim.visit.house = m.house;
  sim.update(0.3, pos, false);
  assert.equal(sim.models.get(f._id), m);
  sim.visit.house = null;
  m.damaged = true;
  sim.update(0.3, pos, false);
  assert.equal(sim.models.get(f._id), m);
  assert.equal(sim.exteriors.size, 0);
  m.damaged = false;
  sim.update(0.3, pos, false);
  sim.update(0.3, pos, false);
  assert.equal(sim.models.size, 0);
  assert.equal(sim.hidden.size, 0);
  assert.ok(sim.exteriors.has(f._id));
  sim.dispose();
});

test('arriving by car sees the vestibule and lift through each door without loading flats', async () => {
  // Initialise the same solid-colour fallback used if canvas allocation fails.
  const { facadeCells } = await import('../js/meshes.js');
  globalThis.document = { createElement: () => ({ getContext: () => null }) };
  try { facadeCells(block()); } finally { delete globalThis.document; }
  for (const preload of [false, true]) {
    const { sim, f } = setup();
    sim.setPrefetch(preload);
    for (const e of streetPlan(f, roads, [], 217).block.entrances) {
      const focus = { x: e.x + e.nx * 9, z: e.z + e.nz * 9 };
      for (let i = 0; i < 10; i++) sim.update(1 / 30, focus, false);
      const m = sim.models.get(f._id);
      assert.equal(m.interiorBuilt, false);
      assert.equal(m.house.preview, 'shell');
      assert.ok(m.house.floor.doors.some(d => d.role === 'vestibule'));
      assert.ok(m.house.floor.doors.some(d => d.role === 'lift'));
      assert.ok(m.house.fixed.meshes.paint.count > 100 && m.house.moving.meshes.glass.visible);
      assert.equal(sim.exteriors.has(f._id), false);
      assert.equal(sim.occupants.length, 0);
    }
    const model = sim.activate(f);
    assert.equal(model.house.preview, 'built');
    model.house.show(0, true);
    assert.equal(model.house.preview, null);
    model.house.leave();
    assert.equal(model.house.preview, 'built');
    for (let i = 0; i < 20; i++) sim.update(1 / 30, { x: -258, z: -1180 }, false);
    assert.ok(!sim.models.get(f._id)?.house.lobby);
    sim.dispose();
  }
});
