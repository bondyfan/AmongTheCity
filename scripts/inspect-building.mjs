// Look up the footprint under a world point, including across tile seams.
// Read only. Usage: node scripts/inspect-building.mjs 1565.4 -700.4
import { register } from 'node:module';
import { readFile } from 'node:fs/promises';
register(new URL('../tests/three-alias.mjs', import.meta.url));
const { landmarkOf, matches } = await import('../js/landmarks.js');
const { ringCentroid, ringArea } = await import('../js/landmarkskit.js');
const { pointInPolygon } = await import('../js/geo.js');
const { stampDistricts, district, DISTRICTS } = await import('../js/czech-districts.js');
const { stampPartyWalls } = await import('../js/partywalls.js');
const [x, z] = process.argv.slice(2).map(Number);
if (![x,z].every(Number.isFinite)) {
  console.error('Použití: node scripts/inspect-building.mjs X Z');
  process.exit(1);
}
const read = async f => JSON.parse(await readFile(new URL('../public/'+f, import.meta.url), 'utf8'));
const manifest = await read('data/manifest.json');
const nearby = [];
for (const tile of manifest.tiles) {
  if (Math.abs(tile.tx-Math.floor(x/manifest.tile))>1 || Math.abs(tile.tz-Math.floor(z/manifest.tile))>1) continue;
  const data = await read(tile.f);
  for (const [index,f] of data.buildings.entries()) {
    if (!f.o || f.o.length < 3) continue;
    const at = ringCentroid(f.o);
    const d = Math.hypot(x-at[0],z-at[1]);
    const inside = pointInPolygon(x,z,f.o) && !f.i?.some(h => pointInPolygon(x,z,h));
    if (inside || d <= 60) nearby.push({ f, at, inside, d, index, tile: tile.f });
  }
}
nearby.sort((a,b) => Number(b.inside)-Number(a.inside) || a.d-b.d);
if (!nearby.length) {
  console.error('V okolí bodu není v dostupných dlaždicích žádná budova.');
  process.exit(1);
}
const out = [], loaded = new Map();
for (const item of nearby.slice(0,3)) {
  const {f, at, inside, tile} = item;
  if (!loaded.has(tile)) {
    const data = await read(tile);
    data.buildings.forEach((b,i) => {b._id = i+1;});
    stampPartyWalls(data.buildings);
    for (const step of stampDistricts(data.buildings,data.roads)) { /* drain */ }
    loaded.set(tile, data.buildings);
  }
  const a = loaded.get(tile)[item.index];
  const selector = { at: at.map(n => +n.toFixed(2)), area: +Math.abs(ringArea(f.o)).toFixed(2),
    kind: f.t, name: f.n, r: 2, tol: .1, ...(f.y>.5 ? { sky:true } : {}) };
  out.push({tile,inside, override:landmarkOf(f)?.id ?? null, district:DISTRICTS[district(a)],
    selector, hits:nearby.filter(o=>matches(selector,o.f)).length, height:f.h, vertices:f.o.length});
}
console.log(JSON.stringify(out,null,2));
