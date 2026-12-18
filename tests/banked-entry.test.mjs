import test from 'node:test';
import assert from 'node:assert/strict';
import { bootCity, loadAround } from './flow-harness.mjs';

const city = await bootCity();
const { CityWorld, conformTerrainTile } = await import('../js/city.js');
const { Terrain } = await import('../js/terrain.js');
const { roadGradeY, bridgeDeckHeight, setStreetCity } = await import('../js/geo.js');
const { pointOn, geomOf } = await import('../js/corridorgeom.js');
const { makeMaterials, buildChunkMeshes } = await import('../js/meshes.js');
const { chunkSpec, applySpec, withJunctions } = await import('../js/chunkspec.js');
const { SURF } = await import('../js/surfaces.js');
const { sealedGrid, isHardWay } = await import('../js/sealed.js');
const { inVerge, motorwayVerge } = await import('../js/mwground.js');
const { GrassMask } = await import('../js/grassmask.js');
const { Raycaster, Vector3 } = await import('three');

await loadAround(city, 2333, -11833);
const terrain = new Terrain();
terrain.ensure(2333, -11833);
while (terrain._pending.size) await new Promise(resolve => setTimeout(resolve, 10));
assert.ok(terrain.ready(2333, -11833));
conformTerrainTile(terrain, city, 0, -3);
const cell = city.chunkIndex.get('19,-99');
const starts = (x, z) => cell.roads.find(r => r.p[0][0] === x && r.p[0][1] === z);
const entry = starts(2308, -11796.4);
const ring = starts(2329.6, -11867.9);
const span = starts(2370, -11862.4);
const L = geomOf(entry).L;
const mats = Object.assign(makeMaterials(), {
  terrain, trees: false, lamps: false, facades: false, hidden: new Set(),
});
const world = Object.assign(Object.create(CityWorld.prototype), {
  terrain, city, mats, ground: null,
  interiors: { supportY: () => -Infinity, hidden: new Set(), isActive: () => false },
});
const at = s => s < L ? pointOn(entry, s) : pointOn(span, s - L);

test('Opatovice: I/37 meets the bank on the inside of the curve and rolls onto the next span', () => {
  assert.equal(entry.t, 'trunk_link');
  assert.ok(ring.rb && span.br);
  const end = roadGradeY(entry, L, terrain);
  assert.ok(Math.abs(end - roadGradeY(ring, geomOf(ring).L, terrain)) < .01);
  assert.ok(Math.abs(end - bridgeDeckHeight(span, 0, terrain)) < .01);
  assert.ok(Math.abs(roadGradeY(entry, 0, terrain) - 233.55) < .1, 'upstream attachment moved');
  for (const dir of [-1, 1]) for (const d of [-2.9, 0, 2.9]) {
    const track = {};
    let prev;
    for (let k = 0; k <= 412; k++) {
      const s = dir === 1 ? k / 4 : 103 - k / 4;
      const p = at(s), x = p.x - p.tz * d, z = p.z + p.tx * d;
      const top = world.surfaceY(x, z).y;
      const wheel = world.surfaceY(x, z, prev ?? top, track);
      assert.ok(wheel.road && Math.abs(wheel.y - top) < .05, 'lost the surface at ' + s);
      if (prev != null) assert.ok(Math.abs(wheel.y - prev) < .17, 'step at ' + s + ', offset ' + d);
      prev = wheel.y;
    }
  }
  const low = world.surfaceY(2318.61, -11872.6, 231).y;
  const high = world.surfaceY(2318.61, -11872.6, 237).y;
  assert.ok(high - low > 5.5 && high - low < 6.5);
});

function checkMesh(flat, ...groups) {
  for (const group of groups) group.updateMatrixWorld(true);
  const meshes = groups.flatMap(group => group.children.filter(o => o.material === flat));
  const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0));
  for (const s of [44, 66, 72, 74, 74.5, 75, 76, 78, 80, 84, 89, 94, 97, 98.5, 99]) {
    const p = at(s);
    for (const d of [-3, 0, 3]) {
      const x = p.x - p.tz * d, z = p.z + p.tx * d;
      ray.ray.origin.set(x, 245, z);
      const hit = ray.intersectObjects(meshes, false)[0];
      const surf = hit.object.geometry.attributes.surf.getX(hit.face.a);
      assert.ok(surf === SURF.asphalt || surf === SURF.paint, 'bank on road at ' + s + ', offset ' + d);
      assert.ok(Math.abs(hit.point.y - world.surfaceY(x, z).y) < .16, 'mesh gap at ' + s + ', offset ' + d);
    }
  }
}

test('the drawn bank stays clear of both edge lines in the full mesh and worker copy', () => {
  const build = lod => buildChunkMeshes(city, 19, -99, mats, lod);
  checkMesh(mats.flat, build('full'));
  checkMesh(mats.flat, build('shell'), build('roads'));
  const spec = structuredClone(chunkSpec(world, 19, -99, 'full', null).spec);
  setStreetCity(null);
  try {
    const a = applySpec(spec, {});
    const g = withJunctions(a.junctions, a.clusters, () => buildChunkMeshes(a.city, 19, -99, a.mats, 'full'));
    checkMesh(a.mats.flat, g);
  } finally { setStreetCity(city); }
});

test('the interchange does not generate a plaza on the bank or across a chunk boundary', () => {
  const grid = sealedGrid(cell, 19, -99, terrain, city);
  const verge = motorwayVerge(cell, 19, -99, city);
  assert.equal(isHardWay(entry), false);
  for (let s = 25; s < 68; s += 2) {
    const p = at(s), x = p.x + 12 * p.tz, z = p.z - 12 * p.tx;
    assert.ok(inVerge(verge, 19, -99, x, z));
    assert.ok(!grid?.[Math.floor((z + 11880) / 2) * 60 + Math.floor((x - 2280) / 2)]);
  }
  const next = { roads: [{ t: 'trunk', w: 10, p: [[123, 10], [123, 110]] }] };
  const border = { chunkIndex: new Map([['0,0', { roads: [] }]]) };
  const streamed = Object.assign(Object.create(CityWorld.prototype), { city: border, _tilesIn: new Set() });
  assert.equal(streamed._inferredVerge(115, 60), false);
  border.chunkIndex.set('1,0', next);
  streamed._tileIn({ tx: 0, tz: 0 }, true);
  assert.ok(streamed._inferredVerge(115, 60));
  assert.ok(!streamed._inferredVerge(65, 60));
});

test('a highway shoulder stays bare while the bank keeps its grass', () => {
  const ramp = { d: true, t: 'trunk_link', w: 6, p: [[10, 60], [110, 60]] };
  const c = { roads: [ramp], green: [], buildings: [], water: [], paved: [], rails: [] };
  const grass = new GrassMask({ chunkIndex: new Map([['0,0', c]]) });
  grass._build('0,0');
  assert.equal(grass.heightAt(50, 64), 0);
  assert.ok(grass.heightAt(50, 68) > 0);
  grass.clearTile(1, 0, 120);
  assert.equal(grass.heightAt(50, 68), -1);
});

test('both I/37 carriageways pass under the parapet and between the abutments', () => {
  const keys = [[18, -99], [19, -99], [19, -100], [18, -100]];
  for (const worker of [false, true]) {
    const meshes = [];
    for (const [cx, cz] of keys) {
      let group;
      if (worker) {
        const spec = structuredClone(chunkSpec(world, cx, cz, 'full', null).spec);
        setStreetCity(null);
        try {
          const a = applySpec(spec, {});
          group = withJunctions(a.junctions, a.clusters, () => buildChunkMeshes(a.city, cx, cz, a.mats, 'full'));
        } finally { setStreetCity(city); }
      } else group = buildChunkMeshes(city, cx, cz, mats, 'full');
      group.updateMatrixWorld(true);
      meshes.push(...group.children.filter(o => o.geometry?.attributes.surf));
    }
    const cast = (x, y, z, dx, dz, length) => {
      const ray = new Raycaster(new Vector3(x, y, z), new Vector3(dx, 0, dz).normalize(), 0, length);
      return ray.intersectObjects(meshes, false)[0]?.distance;
    };
    for (const x of [2306.7, 2315.8]) {
      const z = x < 2310 ? -11873.6 : -11867.3;
      for (const d of [-3, 0, 3]) for (const h of [231.7, 233, 235]) {
        const hit = cast(x - 2.8 + .89 * d, h, z + 5.34 + .46 * d, .46, -.89, 15);
        assert.equal(hit, undefined, 'obstacle across I/37 at ' + [x, d, h, worker]);
      }
    }
    for (const [x, z] of [[2298.4, -11884.9], [2329.6, -11867.9]]) {
      const dx = x - 2313, dz = z + 11875.2, L = Math.hypot(dx, dz);
      const hit = cast(2313, 234.8, -11875.2, dx, dz, L + 1);
      assert.ok(Math.abs(hit - L) < .3, 'unsupported end ' + [x, z, hit, L, worker]);
    }
  }
});
