// Run via atc-heavy. The M map has its own small packs, independent of the
// player's streamed scene. All inputs (including the ATC manifest) are read-only.
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { readPbf } from './lib/osmpbf.mjs';
import { REGION, TILE, xOf, zOf } from './lib/world-area.mjs';
import { polygons } from './survey-wetlands.mjs';
import { encodeMap } from './lib/encode-map.mjs';
import { readMapProps } from '../js/map-props/catalog.js';

if (!process.env.ATC_HEAVY_SLOT || REGION !== 'cz') throw Error('Run via atc-heavy in the Czech project');
const root = 'public/data/regions/cz/';
const dir = root + 'map-land/';
const json = file => JSON.parse(readFileSync(root + file, 'utf8'));
const credit = '© OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright';
const files = readdirSync('data/raw-osm').filter(f => f.endsWith('.osm.pbf')).sort();
const grid = new Set(json('manifest.json').tiles.map(t => t.tx + '_' + t.tz));
const packs = new Map(), tiles = {}, counts = {};
const packSize = TILE * 4;

// Store a whole shape only once, and index the pack from every tile it touches.
function add(t, o, i = [], name) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const [x,z] of o) {
    a = Math.min(a,x); b = Math.min(b,z); c = Math.max(c,x); d = Math.max(d,z);
  }
  const tx = Math.floor(a / packSize), tz = Math.floor(b / packSize);
  const key = tx + '_' + tz;
  let covered = false;
  for (let x = Math.floor(a / TILE); x <= Math.floor(c / TILE); x++)
    for (let z = Math.floor(b / TILE); z <= Math.floor(d / TILE); z++) {
      const tile = x + '_' + z;
      if (!grid.has(tile)) continue;
      (tiles[tile] ??= new Set()).add(key);
      covered = true;
    }
  if (!covered) return;
  if (!packs.has(key)) packs.set(key, {tx, tz, areas:[], atms:[]});
  const pack = packs.get(key);
  if (t === 'atm') pack.atms.push({p:o[0], name:name || ''});
  else pack.areas.push({t, o, ...(i.length && {i}), ...(name && {name})});
  counts[t] = (counts[t] || 0) + 1;
}

// Ordinary water in the base map has lost the pond tag. Rejoin original
// ways and multipolygons by node ID, preserving islands and disjoint parts.
function land(t) {
  if (t?.water === 'pond') return 'pond';
  if (t?.landuse === 'meadow') return 'meadow';
  if (t?.natural === 'grassland') return 'grassland';
}
function survey() {
  const scan = cb => { for (const f of files) readPbf('data/raw-osm/' + f, cb); };
  const relations = new Map(), single = new Map(), ways = new Map(), nodes = new Map();
  scan({onRelation(id,members,t) {
    if (!land(t) || t.type !== 'multipolygon' || relations.has(id)) return;
    const parts = members.filter(m => m.type === 'way' && ['','outer','inner'].includes(m.role));
    for (const m of parts) ways.set(m.ref, null);
    relations.set(id, {parts,t});
  }});
  scan({onWay(id,refs,t) {
    if (land(t)) single.set(id, t);
    else if (!ways.has(id)) return;
    if (ways.get(id)) return;
    ways.set(id, refs);
    for (const n of refs) nodes.set(n,null);
  }});
  scan({onNode(id,lat,lon) {
    if (nodes.has(id)) nodes.set(id, [Math.round(xOf(lon)*10)/10, Math.round(zOf(lat)*10)/10]);
  }});
  function emit(parts,t) {
    const shapes = polygons(parts,ways,nodes);
    if (!shapes) { counts.unresolved = (counts.unresolved || 0) + 1; return; }
    for (const {o,i} of shapes) add(land(t),o,i,t.water === 'pond' ? t.name : null);
    return true;
  }
  for (const {parts,t} of relations.values()) {
    if (emit(parts,t)) for (const m of parts) if (m.role !== 'inner' && land(single.get(m.ref)) === land(t)) single.delete(m.ref);
  }
  for (const [ref,t] of single) emit([{ref}],t);
}
survey();
for (const name of readdirSync(root+'wetlands').sort()) {
  if (name.endsWith('.json') && name !== 'index.json')
    for (const {t,o,i} of json('wetlands/'+name).areas) add('wetland',o,i,t);
}
// Plans are repeated across owner tiles. Ignore inferred tree species.
const seen = new Set();
for (const name of readdirSync(root+'orchards').sort()) {
  if (!name.endsWith('.bin')) continue;
  const data = JSON.parse(gunzipSync(readFileSync(root+'orchards/'+name)));
  for (const plots of Object.values(data)) for (const {plan,rings:[o,...i]} of plots) {
    const key = plan.id+':'+o[0];
    if (!seen.has(key)) add('orchard',o,i);
    seen.add(key);
  }
}
const props = json('map-props.json');
for (const key of Object.keys(props.tiles)) {
  const [x,z] = key.split('_').map(Number);
  for (const f of readMapProps(props,x,z,0)) if (f.k === 'atm') add('atm',f.p,[],f.meta?.operator || f.meta?.name);
}
for (const k of ['atm','pond','wetland','orchard','meadow']) if (!counts[k]) throw Error('Missing '+k);
mkdirSync(dir, {recursive:true});
for (const [key,pack] of packs) writeFileSync(dir+key+'.bin', gzipSync(encodeMap(pack,packSize)));
for (const key in tiles) tiles[key] = [...tiles[key]].sort();
writeFileSync(dir+'index.json', JSON.stringify({credit,files,tile:TILE,counts,tiles})+'\n');
console.log({counts,packs:packs.size});
