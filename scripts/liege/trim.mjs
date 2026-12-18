// split-extracts keeps four extra tiles on each side so complete boundary
// relations are resolvable. Do not stream that whole collar into Liege.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { REGION, wantedTiles, TILE, xOf, zOf } from '../lib/world-area.mjs';

const [src, dest] = process.argv.slice(2);
if (REGION !== 'be-liege' || !src || !dest) throw Error('Set ATC_REGION=be-liege and pass input + new output');
mkdirSync(dest);
const tiles = wantedTiles();
const xs = tiles.map(([x]) => x), zs = tiles.map(([,z]) => z);
const margin = 80;
const left = Math.min(...xs)*TILE-margin, right = (Math.max(...xs)+1)*TILE+margin;
const top = Math.min(...zs)*TILE-margin, bottom = (Math.max(...zs)+1)*TILE+margin;
function overlaps(points) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const p of points) {
    const x = xOf(p.lon), z = zOf(p.lat);
    a = Math.min(a,x); b = Math.min(b,z); c = Math.max(c,x); d = Math.max(d,z);
  }
  return c >= left && a <= right && d >= top && b <= bottom;
}
for (const [x,z] of tiles) {
  const name = '/' + x + '_' + z + '.json';
  const tile = JSON.parse(readFileSync(src+name,'utf8'));
  tile.elements = tile.elements.filter(e => e.members ? e.members.some(m => overlaps(m.geometry)) :
    overlaps(e.geometry ?? [e]));
  // The Palace site groups two already mapped buildings. Rendering it
  // again creates a third shell sealing the second court. The station roof
  // is part of the manual model, including its long platform shelters.
  tile.elements = tile.elements.filter(e =>
    !(e.type === 'relation' && e.id === 21395766) &&
    !(e.type === 'way' && e.id === 43683048));
  for (const e of tile.elements) {
    // Measured from the separate paths on either side. Four lanes, no gap
    // between the road surface and the pedestrian decks.
    if (e.type === 'way' && e.id === 156512635) e.tags.width = '12.3';
    if (e.type === 'way' && [865069055,865160860].includes(e.id)) e.tags.width = '2.7';
  }
  writeFileSync(dest+name,JSON.stringify(tile));
}
copyFileSync(src+'/_routes.json',dest+'/_routes.json');
