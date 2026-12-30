// Read a CZ PBF or a filtered OSM out-geom JSON. Only the supplement changes.
// © OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright
import { readFileSync,writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { outlineKey } from '../js/cemetery/catalog.js';
import { burialAreas,isBurial,simplify } from './lib/osm-features.mjs';
import { readPbf } from './lib/osmpbf.mjs';
import { REGION } from './lib/world-area.mjs';

const [path,report,cache]=process.argv.slice(2);
if(!process.env.ATC_HEAVY_SLOT || REGION!=='cz' || !path) throw Error('Run under atc-heavy with a Czech extract');
const root='public/data/regions/cz/';
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const manifest=read(root+'manifest.json');
const valid=new Set(manifest.tiles.map(t=>t.tx+'_'+t.tz));
function existing() {
  const base=[];
  for(const t of manifest.tiles) {
    const bytes=gunzipSync(readFileSync('public/'+t.f));
    if(!bytes.includes('cemetery')) continue;
    for(const f of decodeMap(bytes).green) if(f.t==='cemetery') base.push([t.tx+'_'+t.tz,f]);
  }
  return base;
}

function fromPbf() {
  const els=[],ways=new Map(),nodes=new Map();
  readPbf(path,{onRelation(id,list,tags){
    if(!isBurial(tags)) return;
    const members=list.filter(m=>m.type==='way');
    for(const m of members) ways.set(m.ref,null);
    els.push({type:'relation',id,tags,members});
  }});
  readPbf(path,{onWay(id,refs,tags){
    if(!isBurial(tags) && !ways.has(id)) return;
    ways.set(id,refs);
    for(const n of refs) nodes.set(n,null);
    if(isBurial(tags)) els.push({type:'way',id,tags});
  }});
  readPbf(path,{onNode(id,lat,lon,tags){
    if(nodes.has(id)) nodes.set(id,{lat,lon});
    if(isBurial(tags)) els.push({type:'node',id,tags});
  }});
  for(const el of els) for(const m of el.members ?? [el]) if(m.type==='way') {
    const pts=ways.get(m.ref ?? m.id)?.map(id=>nodes.get(id));
    if(pts?.every(Boolean)) m.geometry=pts;
  }
  return els;
}
function rite(t) {
  const n=t.name || '';
  if(t.religion==='jewish' || /židov|jüdisch|izraelit/i.test(n)) return 'j';
  if(/animal|pet/.test(t.cemetery) || /zvíř|psí hřbitov|animální/i.test(n)) return 'pet';
  if(t.cemetery==='war_cemetery' || /vojensk|válečn/i.test(n)) return 'w';
  if(['none','muslim','buddhist','hindu'].includes(t.religion) || /muslim|islám/i.test(n)) return 'neutral';
  return '';
}
function pack(points) {
  const numbers=[];
  let a=0,b=0;
  for(const [x,z] of points) {
    const u=Math.round(x*10),v=Math.round(z*10);
    numbers.push(u-a,v-b);
    a=u; b=v;
  }
  return numbers;
}
const base=cache ? read(cache) : existing(), tiles={}, plots=[], skipped=[];
const byPoint=new Map(), used=new Set();
// The first node of these two boundaries moved between the installed
// national tiles and the 28 December survey. Only match the known revision.
const previous = new Map([['way/765385364','27251.5,18438.6'],['way/158797765','-210650.5,-24098.1']]);
for(const row of base) {
  const k=row[1].o[0].join();
  if(!byPoint.has(k)) byPoint.set(k,[]);
  byPoint.get(k).push(row);
}
const elements=path.endsWith('.pbf') ? fromPbf() : read(path).elements;
// Prefer relation holes if the same outline was also tagged as a way.
elements.sort((a,b)=>Number(b.type==='relation')-Number(a.type==='relation'));
let matched=0, corrected=0, added=0;
for(const el of elements) {
  if(!isBurial(el.tags)) continue;
  const areas=burialAreas([el]);
  const id=el.type+'/'+el.id;
  if(!areas.length) skipped.push(id);
  for(const f of areas) {
    const [x,z]=f.o[0], k=Math.floor(x/4800)+'_'+Math.floor(z/4800);
    // The distributed 2026 tiles used a 1.2 m Douglas-Peucker tolerance.
    const simple=simplify([...f.o,f.o[0]],1.2).slice(0,-1);
    const key=outlineKey({o:simple.length<3 ? f.o : simple});
    const options=(byPoint.get(f.o[0].join()) ?? byPoint.get(previous.get(id)) ?? []).filter(r=>!used.has(r));
    const match=options.find(r=>outlineKey(r[1])===key) ??
      options.find(r=>outlineKey(r[1])===outlineKey(f)) ?? (options.length===1 ? options[0] : null);
    const tile=match?.[0] ?? k, code=rite(el.tags);
    if(!valid.has(tile)) {skipped.push(id); continue;}
    const same=match && JSON.stringify([match[1].o,match[1].i])===JSON.stringify([f.o,f.i]);
    if(match) { used.add(match); matched++; if(!same) corrected++; } else added++;
    if(!same || code) {
      const row=[match ? outlineKey(match[1]) : '',code];
      if(!same) {
        row.push(pack(f.o));
        if(f.i) row.push(f.i.map(pack));
      }
      (tiles[tile] ??= []).push(row);
    }
    plots.push({id,tile,first:f.o[0],key:outlineKey(f),code,new:!match,
      yard:el.tags.amenity==='grave_yard',holes:f.i?.length ?? 0});
  }
}
const unmatched=base.filter(r=>!used.has(r)).map(r=>[r[0],r[1].o[0]]);
const summary={existing:base.length,matched,corrected,added,areas:plots.length,
  yards:plots.filter(p=>p.yard).length,holes:plots.filter(p=>p.holes).length,
  relations:plots.filter(p=>p.id.startsWith('relation')).length,unmatched:unmatched.length,skipped:skipped.length};
console.log(JSON.stringify(summary));
if(report) writeFileSync(report,JSON.stringify({summary,unmatched,skipped,plots}));
if(matched<base.length*.97 || !added && !matched) throw Error('Mismatched data');
for(const tile in tiles) tiles[tile]=JSON.stringify(tiles[tile]);
writeFileSync(root+'cemeteries.json',JSON.stringify({version:1,credit:'© OpenStreetMap contributors, ODbL 1.0',tiles})+'\n');
