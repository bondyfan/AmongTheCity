// Read-only survey of the named roads in the installed game tiles.
// Pass the seven Obec GeoJSON pages described in docs/PRISM.md as arguments.
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { municipalities } from './lib/map-municipalities.mjs';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const read = file => file.endsWith('.atc')
  ? decodeMap(gunzipSync(readFileSync(file))) : JSON.parse(readFileSync(file,'utf8'));
const credit = '© OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright';

function middle(p) {
  const len = i => Math.hypot(p[i][0]-p[i-1][0], p[i][1]-p[i-1][1]);
  let length = 0;
  for (let i=1;i<p.length;i++) length += len(i);
  let rest = length/2;
  for (let i=1;i<p.length;i++) {
    const d = len(i);
    if (d && rest<=d) {
      const [x,z] = p[i-1];
      return {x:x+(p[i][0]-x)*rest/d, z:z+(p[i][1]-z)*rest/d, length};
    }
    rest -= d;
  }
}

for (const region of ['cz','be-liege','mahe','us-cape']) {
  const root = 'public/data/regions/'+region+'/';
  const manifest = read(root+'manifest.json');
  const townAt = region === 'cz' ? municipalities(process.argv.slice(2),manifest) : null;
  const streets = new Map();
  for (const tile of manifest.tiles) {
    for (const road of read('public/'+tile.f).roads ?? []) {
      if (!road.n || (!road.d && !/^(pedestrian|footway|steps|cycleway|path)$/.test(road.t))) continue;
      const name = road.n.trim().normalize('NFC');
      const mid = middle(road.p);
      if (!name || !mid) continue;
      const town = townAt?.(mid.x,mid.z);
      const key = name+'|'+(town?.id ?? region);
      if (!streets.has(key)) streets.set(key,{name,town:town?.name ?? '',ways:[]});
      streets.get(key).ways.push({...mid, drive:!!road.d});
    }
  }
  const rows = [];
  for (const {name,town,ways} of streets.values()) {
    // Merge one-way lanes and OSM splits, preferring a drivable piece.
    // Snap to a real segment, since an average can lie inside a building.
    const choices = ways.some(w => w.drive) ? ways.filter(w => w.drive) : ways;
    let x=0, z=0, sum=0;
    for (const w of choices) {
      x += w.x*w.length; z += w.z*w.length; sum += w.length;
    }
    const dist = w => Math.hypot(w.x-x/sum,w.z-z/sum);
    const pin = choices.reduce((a,b) => dist(a) <= dist(b) ? a : b);
    rows.push([name,town,Math.round(pin.x),Math.round(pin.z)]);
  }
  rows.sort(([a],[b]) => a<b ? -1 : a>b ? 1 : 0);
  const source = credit + (townAt ? ', ČÚZK, RÚIAN Obec, 20. 12. 2026' : '');
  const bytes = gzipSync(JSON.stringify({source,rows}));
  writeFileSync(root+'map-streets.bin',bytes);
  console.log(region, rows.length, 'street pins,', bytes.length, 'bytes');
}
