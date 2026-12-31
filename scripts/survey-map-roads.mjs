// Regional road survey from the existing Czech tiles. Keep the local road
// classes the national overview omits, with a tolerance below one screen
// pixel at the transition to detailed outlines. No names or routing data.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { encodeMap } from './lib/encode-map.mjs';
import { simplify } from './lib/osm-features.mjs';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const root = 'public/data/regions/cz/';
const out = root+'map-roads/';
const {tile,tiles} = JSON.parse(readFileSync(root+'manifest.json'));
const size = tile*8;
const groups = new Map(), index = {};
const credit = '© OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright';
for (const t of tiles) {
  const x = Math.floor(t.tx/8), z = Math.floor(t.tz/8);
  const key = x+'_'+z;
  if (!groups.has(key)) groups.set(key,{tx:x,tz:z,tiles:[]});
  groups.get(key).tiles.push(t);
}

let count = 0, bytes = 0;
const write = process.argv.includes('--write');
if (write) mkdirSync(out,{recursive:true});
for (const [key,group] of groups) {
  const roads = [];
  let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity;
  for (const tile of group.tiles) {
    const data = decodeMap(gunzipSync(readFileSync('public/'+tile.f)));
    for (const {t,p} of data.roads ?? []) {
      if (!/^(tertiary|unclassified|residential|living_street)$/.test(t)) continue;
      const way = simplify(p,7).map(([x,z])=>[Math.round(x),Math.round(z)]);
      for (const [x,z] of way) {
        x0=Math.min(x,x0); z0=Math.min(z,z0); x1=Math.max(x,x1); z1=Math.max(z,z1);
      }
      roads.push({t,p:way});
    }
  }
  if (!roads.length) continue;
  index[key] = [x0,z0,x1,z1];
  const pack = gzipSync(encodeMap({tx:group.tx,tz:group.tz,roads},size));
  const file = out+key+'.bin';
  if (write) writeFileSync(file,pack);
  else if (!readFileSync(file).equals(pack)) throw Error('Stale '+file);
  bytes+=pack.length;
  count+=roads.length;
}
const json = JSON.stringify({credit,tiles:index})+'\n';
if (write) writeFileSync(out+'index.json',json);
else if (readFileSync(out+'index.json','utf8')!==json) throw Error('Stale index');
console.log({tiles:Object.keys(index).length,count,bytes});
