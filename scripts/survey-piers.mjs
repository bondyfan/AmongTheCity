// "$HOME/.local/bin/atc-heavy" -- node --max-old-space-size=4096 scripts/survey-piers.mjs
// Read-only inputs, separate CZ supplement. © OpenStreetMap contributors, ODbL 1.0.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { readPbf } from './lib/osmpbf.mjs';
import { REGION, TILE, xOf, zOf } from './lib/world-area.mjs';

const dir = 'data/raw-osm/';
const files = readdirSync(dir).filter(f => f.endsWith('.osm.pbf')).sort();
if (REGION !== 'cz' || !files.length) throw Error('Expected CZ OSM extracts');
const project = (lat, lon) => [xOf(lon), zOf(lat)].map(v => Math.round(v * 100) / 100);
const pass = handlers => { for (const f of files) readPbf(dir + f, handlers); };

// Keep only references actually needed by these sparse features. Deduplicate
// by (type, id) across the overlapping extracts before resolving geometry.
const ways = new Map(), relations = new Map(), nodes = new Map(), coords = new Map();
const pier = t => t?.man_made === 'pier';
pass({
  onNode(id, lat, lon, t) { if (pier(t)) nodes.set(id, {id, p: project(lat,lon), t}); },
  onWay(id, refs, t) { if (pier(t)) ways.set(id, {id, refs, t}); },
  onRelation(id, members, t) { if (pier(t)) relations.set(id, {id, members, t}); },
});
const missing = new Set();
for (const {members} of relations.values()) for (const m of members)
  if (m.type === 'way' && !ways.has(m.ref)) missing.add(m.ref);
if (missing.size) pass({onWay(id, refs, t) {
  if (missing.has(id)) ways.set(id, {id, refs, t});
}});
for (const {refs} of ways.values()) for (const ref of refs) coords.set(ref, null);
pass({onNode(id, lat, lon) {
  if (coords.has(id)) coords.set(id, project(lat,lon));
}});

import { decodeMap } from '../js/mapcodec.js';
import { gunzipSync } from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { plot } from '../js/brezuvky/site.js';

const root = 'public/data/regions/cz/';
const manifest = JSON.parse(readFileSync(root+'manifest.json'));
const tileKey = (x,z) => Math.floor(x/TILE)+'_'+Math.floor(z/TILE);
const tiles = new Set(manifest.tiles.map(t => t.tx+'_'+t.tz));
const input = {features:[], water:[], roads:[], buildings:[], channels:[], footways:[]};
const bounds = [];
const counts = {ways:0, relations:relations.size, nodes:nodes.size, excluded:0};
function add(id, t, paths, area=false) {
  const p = paths.flat();
  if (!p.length || p.some(a=>!a || !tiles.has(tileKey(...a)) || plot(...a)) ||
      t.building || t.disused === 'yes' || /^bývalé/i.test(t.name ?? '')) {
    counts.excluded++;
    return;
  }
  input.features.push({id, paths, area, t});
  const x = p.map(a=>a[0]), z = p.map(a=>a[1]);
  bounds.push([Math.min(...x)-20,Math.min(...z)-20,Math.max(...x)+20,Math.max(...z)+20]);
}

const consumed = new Set();
for (const {id, members, t} of relations.values()) {
  const paths = [];
  for (const role of ['outer','inner']) {
    const parts = members.filter(m=>m.type==='way' && (m.role || 'outer')===role)
      .map(m=>{ consumed.add(m.ref); return ways.get(m.ref).refs; });
    while (parts.length) {
      let refs = parts.pop();
      while (refs[0]!==refs.at(-1)) {
        const i = parts.findIndex(p=>p[0]===refs.at(-1) || p.at(-1)===refs.at(-1));
        if (i<0) throw Error('Open pier ring r'+id);
        const [part] = parts.splice(i,1);
        refs = refs.concat((part[0]===refs.at(-1) ? part : [...part].reverse()).slice(1));
      }
      paths.push(refs.map(ref=>coords.get(ref)));
    }
  }
  add('r'+id,t,paths,true);
}
for (const {id, refs, t} of ways.values()) if (pier(t)) {
  counts.ways++;
  if (!consumed.has(id)) add('w'+id,t,[refs.map(ref=>coords.get(ref))], refs[0]===refs.at(-1) && t.area!=='no');
}
for (const {id,p,t} of nodes.values()) add('n'+id,t,[[p]]);

// Water can be owned by a distant tile. Query its full extent in the shipped
// manifest, then keep the complete rings (a tile seam is never a bank).
const near = ([a,b,c,d]) => bounds.some(([l,t,r,u])=>l<=c && r>=a && t<=d && u>=b);
function relevant(p) {
  let a=Infinity,b=Infinity,c=-Infinity,d=-Infinity;
  for (const [x,z] of p) { a=Math.min(a,x); b=Math.min(b,z); c=Math.max(c,x); d=Math.max(d,z); }
  return near([a,b,c,d]);
}
for (const {f,tx,tz,wb} of manifest.tiles) {
  const local = near([tx*TILE,tz*TILE,(tx+1)*TILE,(tz+1)*TILE]);
  if (!local && !(wb && near(wb))) continue;
  const tile = decodeMap(gunzipSync(readFileSync('public/'+f)));
  for (const w of tile.water) if (relevant(w.o)) input.water.push(w);
  for (const r of tile.waterways) if (r.w>=10 && relevant(r.p)) input.channels.push(r.p);
  for (const r of tile.roads) {
    if (r.d || r.br) {
      if (relevant(r.p)) input.roads.push([r.p,r.w]);
    } else if (['path','footway','steps','pedestrian'].includes(r.t) && !r.tunnel &&
        [r.p[0],r.p.at(-1)].some(([x,z])=>near([x,z,x,z]))) input.footways.push([r.p,r.w]);
  }
  for (const b of tile.buildings) if (relevant(b.o)) input.buildings.push(b.o);
}

// GEOS handles self intersections, unions and real multipolygon holes offline.
// uv uses binary wheels only. There are no Python dependencies in the game.
const result = spawnSync('uv', ['run','--no-project','--no-build','--python','3.12',
  '--with','shapely==2.2.0','--with','numpy==2.5.5','python','js/piers/survey.py'], {
  input:JSON.stringify(input), encoding:'utf8', maxBuffer:16*1024*1024,
  env:{...process.env, OMP_NUM_THREADS:'1', OPENBLAS_NUM_THREADS:'1', VECLIB_MAXIMUM_THREADS:'1'},
});
if (result.status !== 0) throw result.error ?? Error(result.stderr);
const {decks,cuts} = JSON.parse(result.stdout);
const packs = new Map(), index = {}, used = new Set(), split = new Map();
for (const deck of decks) {
  const id = deck.ids[0], n = split.get(id) ?? 0;
  split.set(id,n+1);
  deck.id = n ? id+'.'+n : id;
  for (const ref of deck.ids) used.add(ref);
  const [a,b] = deck.bank.map(x=>Math.floor(x/(TILE*6)));
  const pack = a+'_'+b;
  if (!packs.has(pack)) packs.set(pack,[]);
  packs.get(pack).push(deck);
  const x = deck.o.map(p=>p[0]/TILE), z = deck.o.map(p=>p[1]/TILE);
  for (let i=Math.floor(Math.min(...x)); i<=Math.floor(Math.max(...x)); i++)
    for (let j=Math.floor(Math.min(...z)); j<=Math.floor(Math.max(...z)); j++) {
      const row = index[i+'_'+j] ??= [];
      if (!row.includes(pack)) row.push(pack);
    }
}
const out = root+'piers/';
const attribution = '© OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright';
// Tiny deterministic trim table is synchronous in the worker and on the
// main thread. Geometry and all pier metadata still stream separately.
writeFileSync('js/piers/path-cuts.js','// Generated by scripts/survey-piers.mjs. '+attribution+'\n'+
  'export const cuts = '+JSON.stringify(cuts)+';\n');
mkdirSync(out,{recursive:true});
for (const [key,items] of packs)
  writeFileSync(out+key+'.json',JSON.stringify({attribution,items})+'\n');
writeFileSync(out+'index.json',JSON.stringify({attribution,files,tile:TILE,index})+'\n');
console.log({...counts,represented:used.size,decks:decks.length,packs:packs.size,tiles:Object.keys(index).length});
