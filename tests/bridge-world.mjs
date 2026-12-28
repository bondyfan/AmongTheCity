import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { heightsFromBytes } from '../js/mapgrid.js';
import { loadCity, setStreetCity } from '../js/geo.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { Terrain } = await import('../js/terrain.js');
const { CityWorld, conformTerrainTile } = await import('../js/city.js');

const read = file => readFileSync(new URL('../public/'+file,import.meta.url));
export async function localWorld(t, keys, pos) {
  const manifest = JSON.parse(read('data/regions/cz/manifest.json'));
  manifest.tiles = manifest.tiles.filter(d=>keys.includes(d.tx+','+d.tz));
  const terrain = new Terrain();
  for (const key of keys) {
    const file = 'data/regions/cz/terrain/'+key.replace(',','_')+'.atg';
    terrain.grids.set(key, heightsFromBytes(gunzipSync(read(file)), terrain.n));
  }
  t.mock.method(globalThis,'fetch',async url=>url==='local' ? Response.json(manifest) : new Response(read(url)));
  const city = await loadCity('local');
  await city.ensureTiles(pos.x, pos.z);
  for (const d of city.manifestTiles) {
    assert.equal(d.state, 2);
    conformTerrainTile(terrain, city, d.tx, d.tz);
  }
  t.after(()=>setStreetCity(null));
  return Object.assign(Object.create(CityWorld.prototype),{city,terrain,ground:{classAt:()=>0}});
}
