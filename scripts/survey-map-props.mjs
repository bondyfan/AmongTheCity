// Run from the repository root under atc-heavy. Reads OSM and the CZ manifest.
// The only output is the independent map-props.json supplement.
// © OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright
import { readFileSync, readdirSync, writeFileSync, renameSync } from 'node:fs';
import { readPbf } from './lib/osmpbf.mjs';
import { KINDS, FIELDS, MAX_ROWS } from '../js/map-props/schema.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run under atc-heavy with node --max-old-space-size=3072');
const root = 'public/data/regions/cz/';
const map = JSON.parse(readFileSync(root+'manifest.json','utf8'));
const valid = new Set(map.tiles.map(t=>t.tx+'_'+t.tz));
const files = readdirSync('data/raw-osm').filter(n=>n.endsWith('.osm.pbf')).sort()
  .map(n=>'data/raw-osm/'+n);
const amenities = new Map([['hunting_stand','stand'],['parcel_locker','locker'],
  ['charging_station','charger'],['atm','atm'],['vending_machine','vending']]);
const points = new Map(), need = new Map(), members = new Map();
const counters = () => Object.fromEntries(KINDS.map(k=>[k,0]));
const found = counters(), omitted = counters(), written = counters(), types = {n:0,w:0,r:0};
let duplicates = 0, missing = 0, outside = 0;

function select(type,id,t,geometry) {
  if (!t) return;
  const k = amenities.get(t.amenity) ??
    (t.information==='guidepost' ? 'guidepost' : t.advertising==='billboard' ? 'billboard' :
      t.man_made==='street_cabinet' ? 'cabinet' : null);
  if (!k) return;
  const key = type+id;
  if (points.has(key)) { duplicates++; return; }
  found[k]++; types[type]++;
  // There is no corresponding interior, raised platform or underground level
  // in the exterior mesh. Do not move those machines out onto the street.
  if (/^(yes|room|area|corridor)$/.test(t.indoor) || /^(indoor|underground|roof|rooftop|underwater)$/.test(t.location)
    || (t.level && !t.level.split(';').includes('0')) || t.access==='private' && k!=='stand' && k!=='cabinet') {
    points.set(key,null);
    omitted[k]++;
    return;
  }
  if (type==='r') for (const m of geometry) {
    if (m.type==='way' && m.role!=='inner') members.set(m.ref,null);
    if (m.type==='node') need.set(m.ref,null);
  }
  if (type==='w') for (const r of geometry) need.set(r,null);
  points.set(key,{k,t,type,geometry});
}

function project(lat,lon) {
  return [(lon-map.origin.lon)*map.mPerLon+map.offset.x,
    (map.origin.lat-lat)*map.mPerLat+map.offset.z];
}

for (const path of files) {
  console.log(path);
  readPbf(path,{
    onNode(id,lat,lon,t) {
      if (t && (t.amenity || t.information || t.advertising || t.man_made))
        select('n',id,t,project(lat,lon));
    },
    onWay(id,refs,t) { select('w',id,t,refs); },
    onRelation(id,list,t) { select('r',id,t,list); },
  });
}
console.log({found,types,duplicates,omitted});
// Only index vertices of matching geometries, including cross-extract ways.
if (members.size) for (const path of files) readPbf(path,{
  onWay(id,refs) {
    if (!members.has(id)) return;
    members.set(id,refs);
    for (const r of refs) need.set(r,null);
  },
});
if (need.size) for (const path of files) readPbf(path,{
  onNode(id,lat,lon) { if (need.has(id)) need.set(id,project(lat,lon)); },
});

function anchor(refs) {
  if (!refs?.length) return;
  const p = refs.map(id=>need.get(id));
  if (!p.every(Boolean)) return;
  // A line uses its half-length point. For closed footprints take the middle
  // of the longest interior span across the middle (also inside concave rings).
  let len=0, max=0, yaw, lo=Infinity, hi=-Infinity;
  for (let i=1;i<p.length;i++) {
    const [x,z]=p[i], [a,b]=p[i-1], d=Math.hypot(x-a,z-b);
    len+=d;
    if (d>max) { max=d; yaw=Math.atan2(b-z,x-a); }
    lo=Math.min(lo,z,b); hi=Math.max(hi,z,b);
  }
  if (refs.length>=4 && refs[0]===refs.at(-1)) {
    const y=(lo+hi)/2, xs=[];
    for (let i=1;i<p.length;i++) {
      const [x,z]=p[i], [a,b]=p[i-1];
      if ((z>y)!==(b>y)) xs.push(a+(x-a)*(y-b)/(z-b));
    }
    xs.sort((a,b)=>a-b);
    let at, width=0;
    for (let i=1;i<xs.length;i+=2) if (xs[i]-xs[i-1]>width) {
      at=(xs[i]+xs[i-1])/2; width=xs[i]-xs[i-1];
    }
    if (width) return [at,y,yaw];
  }
  let gap=len/2;
  for (let i=1;i<p.length;i++) {
    const [x,z]=p[i], [a,b]=p[i-1], d=Math.hypot(x-a,z-b);
    if (d && gap<=d) return [a+(x-a)*gap/d,b+(z-b)*gap/d,yaw];
    gap-=d;
  }
}

function position({type,geometry}) {
  if (type==='n') return geometry;
  if (type==='w') return anchor(geometry);
  const label = geometry.find(m=>m.type==='node' && m.role==='label');
  const shape = geometry.filter(m=>m.type==='way' && m.role!=='inner')
    .map(m=>members.get(m.ref)).filter(Boolean).sort((a,b)=>b.length-a.length)[0];
  // A site relation can group individual charge points without a perimeter.
  const nodes=geometry.filter(m=>m.type==='node').map(m=>need.get(m.ref)).filter(Boolean);
  return need.get(label?.ref) ?? anchor(shape) ?? (nodes.length ?
    [0,1].map(i=>nodes.reduce((sum,p)=>sum+p[i],0)/nodes.length) : undefined);
}

// No free-form notes, contact details, machine identifiers or addresses.
// Keep destination labels on signs and recognisable public networks only.
const network = /^(alza|z.box|z-box|zásilkovna|packeta|ppl|dpd|gls|balíkovna|česká pošta|one by allegro|we.do|allwyn|dhl|čez|pre\b|pražská energetika|e\.on|ionity|tesla|shell|orlen|komerční banka|česká spořitelna|čsob|moneta|air bank|fio banka|raiffeisenbank|unicredit|euronet|kb\b|bankomat|kčt\b|klub českých turistů|lesy čr|cetin|o2\b|t-mobile|vodafone|pražská plynárenská|eg\.d|rwe\b)/i;
function value(field,k,t) {
  let s=t[field]?.trim();
  if (!s || s.length>80 || /[@<>+\n]|https?:|\d{7}/i.test(s)) return;
  if (field==='operator') return network.test(s) ? s : undefined;
  if (field==='name') {
    if (k==='guidepost') return s;
    if (k==='locker'||k==='charger'||k==='atm') return network.exec(s)?.[0];
    return;
  }
  if (field==='ref') return k==='guidepost' && !/^(none|no)$/i.test(s) && /^[a-z0-9_.\/-]{1,14}$/i.test(s) ? s : undefined;
  if (field==='direction') return /^[a-z0-9.; °,-]{1,28}$/i.test(s) ? s : undefined;
  if (field==='height'||field==='width') return /^\d{1,2}([.,]\d+)?\s*m?$/.test(s) ? s : undefined;
  return /^[a-z0-9_:;.-]+$/i.test(s) ? s : undefined;
}

const rows={}, strings=[], ids=new Map();
for (const [source,el] of points) {
  if (!el) continue;
  const pt=position(el);
  if (!pt) {console.warn('Missing geometry',source,el.k);missing++;continue;}
  const [x,z]=pt.map(n=>Math.round(n*10)), side=map.tile*10;
  const tx=Math.floor(x/side), tz=Math.floor(z/side), key=tx+'_'+tz;
  if (!valid.has(key)) {outside++;continue;}
  const meta=[];
  for (let j=0;j<FIELDS.length;j++) {
    const s=value(FIELDS[j],el.k,el.t);
    if (!s) continue;
    if (!ids.has(s)) ids.set(s,strings.push(s)-1);
    meta.push(ids.get(s)*FIELDS.length+j);
  }
  const row=[KINDS.indexOf(el.k),x-tx*side,z-tz*side,source,...meta];
  if (Number.isFinite(pt[2])) row.push(-1-Math.round((pt[2]+Math.PI)*1000));
  (rows[key]??=[]).push(row);
  written[el.k]++;
}
// Tile strings defer all row and metadata allocation until the tile is needed.
const tiles={};
for (const key of Object.keys(rows).sort()) {
  if (rows[key].length>MAX_ROWS) throw Error('Too many props in '+key);
  tiles[key]=JSON.stringify(rows[key].sort((a,b)=>a[3].localeCompare(b[3],'en')));
}
if (files.length<7 || Object.values(written).some(n=>!n)) throw Error('Incomplete source');
const data={version:1,region:'cz',tile:map.tile,credit:'© OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright',
  sources:files.map(n=>n.split('/').pop()),strings,tiles};
const path=root+'map-props.json';
writeFileSync(path+'.tmp',JSON.stringify(data)+'\n');
renameSync(path+'.tmp',path);
console.log({written,missing,outside,tiles:Object.keys(tiles).length,strings:strings.length});
