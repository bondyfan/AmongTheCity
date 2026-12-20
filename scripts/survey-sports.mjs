// ATC_REGION=cz node --max-old-space-size=4096 scripts/survey-sports.mjs input.osm.pbf
// Also accepts Overpass JSON (out geom). Only writes the separate sports.json.
// © OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { readPbf } from './lib/osmpbf.mjs';
import { REGION } from './lib/world-area.mjs';
import { px, pz, sportAreas } from './lib/osm-features.mjs';
import { decodeMap } from '../js/mapcodec.js';
import { pitchStamp, tagCode } from '../js/sports/tags.js';

const path = process.argv[2],
  root = 'public/data/regions/' + REGION + '/';
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const manifest = json(root + 'manifest.json');
const tileOf = (x, z) => Math.floor(x / manifest.tile) + '_' + Math.floor(z / manifest.tile);
const keys = new Set(manifest.tiles.map((t) => t.tx + '_' + t.tz));
const wanted = (t) => ['pitch', 'playground', 'stadium'].includes(t?.leisure);
function fromPbf() {
  // Select relation members before ways, then resolve only their nodes.
  // Three streaming passes keep even the country-wide index small.
  const els = [],
    members = new Map(),
    coords = new Map();
  readPbf(path, {
    onRelation(id, list, tags) {
      if (!wanted(tags)) return;
      const ways = list.filter((m) => m.type === 'way');
      for (const m of ways) members.set(m.ref, null);
      els.push({ type: 'relation', id, tags, members: ways });
    },
  });
  readPbf(path, {
    onWay(id, refs, tags) {
      if (!wanted(tags) && !members.has(id)) return;
      for (const r of refs) coords.set(r, null);
      if (members.has(id)) members.set(id, refs);
      if (wanted(tags)) els.push({ type: 'way', id, refs, tags });
    },
  });
  readPbf(path, {
    onNode(id, lat, lon, tags) {
      if (coords.has(id)) coords.set(id, { lat, lon });
      if (tags?.leisure === 'playground') els.push({ type: 'node', id, lat, lon, tags });
    },
  });
  function resolve(refs) {
    if (!refs?.length) return;
    const geo = refs.map((r) => coords.get(r));
    if (geo.every(Boolean)) return geo;
  }
  for (const el of els) {
    if (el.refs) el.geometry = resolve(el.refs);
    if (el.members) for (const m of el.members) m.geometry = resolve(members.get(m.ref));
  }
  return els;
}
const elements = path.endsWith('.pbf') ? fromPbf() : json(path).elements;
const areas = sportAreas(elements);
const byRing = new Map(),
  points = new Map(),
  blocked = new Set();
const ringKey = (f) => JSON.stringify([f.o, f.i || []]);
// A node in or very near an area must not create a second playground.
const grid = (x, z) => Math.floor(x / 10) + ',' + Math.floor(z / 10);
for (const f of areas) {
  const key = ringKey(f);
  byRing.set(key, byRing.has(key) && tagCode(byRing.get(key)) !== tagCode(f) ? null : f);
  const x = f.o.map((p) => p[0]),
    z = f.o.map((p) => p[1]);
  for (let i = Math.min(...x) - 5; i < Math.max(...x) + 15; i += 10)
    for (let j = Math.min(...z) - 5; j < Math.max(...z) + 15; j += 10) blocked.add(grid(i, j));
}
for (const e of elements) {
  const t = e.tags;
  if (e.type !== 'node' || t?.leisure !== 'playground' || t.indoor === 'yes' || +t.level > 0 || t.location === 'roof')
    continue;
  const x = px(e.lon),
    z = pz(e.lat),
    k = tileOf(x, z);
  if (!keys.has(k) || blocked.has(grid(x, z))) continue;
  if (!points.has(k)) points.set(k, []);
  points.get(k).push([x, z]);
  blocked.add(grid(x, z));
}
const totals = {},
  surfaces = {},
  stats = {},
  tiles = {};
for (const t of manifest.tiles) {
  const k = t.tx + '_' + t.tz,
    file = 'public/' + t.f;
  const map = file.endsWith('.atc') ? decodeMap(gunzipSync(readFileSync(file))) : json(file);
  const pitches = map.green.filter((f) => f.t === 'pitch');
  if (!pitches.length && !points.has(k)) continue;
  const codes = pitches
    .map((f) => {
      const a = byRing.get(ringKey(f));
      totals[a?.game] = (totals[a?.game] || 0) + 1;
      surfaces[a?.finish] = (surfaces[a?.finish] || 0) + 1;
      if (f.sp === 'soccer') stats[a?.game] = (stats[a?.game] || 0) + 1;
      return tagCode(a);
    })
    .join('');
  const row = (tiles[k] = [pitchStamp(pitches), codes]);
  if (points.has(k)) row.push(points.get(k));
}
console.log(REGION, totals, surfaces, 'sp=soccer', stats, 'points', [...points.values()].flat().length);
if (!areas.length || !(Object.keys(totals).length > 1 || !totals.undefined)) throw Error('No matches');
writeFileSync(root + 'sports.json', JSON.stringify({ credit: '© OpenStreetMap contributors, ODbL 1.0', tiles }) + '\n');
