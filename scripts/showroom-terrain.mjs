// The same local elevation grids as the game, read on demand for the
// dealership survey. Avoid loading the rest of the national height map.
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { heightsFromBytes, extendEdge } from '../js/mapgrid.js';
import { Terrain } from '../js/terrain.js';
import { applyStamp, makeStamp } from '../js/terrainstamps.js';
import { victoriaShowroom } from '../js/stores/showground.js';

export function showroomTerrain(root, id) {
  const terrain = new Terrain();
  const island = id === 'mahe';
  const stamp = island && makeStamp(victoriaShowroom);
  const height = terrain.heightAt.bind(terrain);
  const ready = terrain.ready.bind(terrain);
  function load(x,z) {
    const tx = Math.floor(x/terrain.tile), tz = Math.floor(z/terrain.tile);
    const key = tx+','+tz;
    if (terrain.grids.has(key)) return;
    const file = root+id+'/terrain/'+tx+'_'+tz+(island ? '.bin' : '.atg');
    if (!existsSync(file)) return terrain.grids.set(key,null);
    const bytes = readFileSync(file);
    const grid = island ? new Int16Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/2)
      : heightsFromBytes(gunzipSync(bytes),terrain.n);
    terrain.grids.set(key,extendEdge(grid,terrain.n) ? grid : null);
  }
  terrain.ready = (x,z) => { load(x,z); return ready(x,z); };
  terrain.heightAt = (x,z) => {
    load(x,z);
    const h = height(x,z);
    return stamp ? applyStamp(stamp,x,z,h) : h;
  };
  return terrain;
}
