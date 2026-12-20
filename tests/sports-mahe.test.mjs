import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { register } from 'node:module';
import test from 'node:test';

test('Mahé touchline stays above the bank at the end of the footpath', async (t) => {
  const saved = { location: globalThis.location, fetch: globalThis.fetch };
  t.after(() => Object.assign(globalThis, saved));
  globalThis.location = { search: '?region=mahe' };
  const assets = new URL('../public/', import.meta.url);
  globalThis.fetch = async (path) => new Response(readFileSync(new URL(path, assets)));
  register(new URL('./three-alias.mjs', import.meta.url));
  const { loadCity } = await import('../js/geo.js');
  const { worldPoint } = await import('../js/sports/plan.js');
  const { buildChunkMeshes, makeMaterials } = await import('../js/meshes.js');
  const { Terrain } = await import('../js/terrain.js');
  const { Raycaster, Vector3 } = await import('three');
  const terrain = new Terrain();
  const dir = new URL('data/regions/mahe/terrain/', assets);
  for (const file of readdirSync(dir).filter((file) => file.endsWith('.bin'))) {
    const bytes = readFileSync(new URL(file, dir));
    terrain.grids.set(file.slice(0, -4).replace('_', ','), new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2));
  }
  const city = await loadCity('data/regions/mahe/manifest.json');
  await city.ensureTiles(640, -99907);
  const field = city.green.find((f) => f.game === 'soccer' && Math.abs(f._sport?.x - 640) < 1);
  assert.ok(field);
  const b = field._sport;
  const mats = { ...makeMaterials(), terrain, trees: false, lamps: false, hidden: new Set() };
  const groups = [];
  for (let i = 4; i <= 5; i++) {
    for (let j = -834; j <= -833; j++) {
      const group = buildChunkMeshes(city, i, j, mats, 'full');
      group.updateMatrixWorld(true);
      groups.push(group);
    }
  }
  const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0));
  for (let u = -48; u <= 48; u += 0.5) {
    const [x, z] = worldPoint(b, u, b.d);
    ray.ray.origin.set(x, 13, z);
    const hit = ray.intersectObjects(groups, true)[0];
    assert.ok(hit?.object.userData.streetEnd != null, 'paint buried at ' + u + ' m');
  }
});
