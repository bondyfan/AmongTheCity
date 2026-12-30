// Scan the shipped game map. No network, tile edits or game build.
// ~/.local/bin/atc-heavy -- node scripts/scan-showrooms.mjs [--write]
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { displayRows } from './showroom-lots.mjs';
import { showroomTerrain } from './showroom-terrain.mjs';
import { _setRegionForTest } from '../js/regions.js';
import { decodeMap } from '../js/mapcodec.js';
import { handoverSpot } from '../js/stores/showdelivery.js';
import { footprintClear } from '../js/parkspot.js';
import { chainById, standalone } from '../js/stores/chains.js';
import { carParcel, openDriveway } from '../js/stores/showgates.js';
import { sellsCars } from '../js/stores/showtags.js';
import { storeKey, inRing, makeSite } from '../js/stores/site.js';
import { pickShowFront, ringDist, showLayout } from '../js/stores/showlayout.js';

const chain = chainById('autosalon');
const root = 'public/data/regions/';
const fmt = n => Math.round(n * 10) / 10;
const results = {};

const entrances = new Map([
  ['-172713.9,34080.2',[-172713.1,34077.2]], ['-86696.4,-3966.2',[-86696.1,-3966]],
  ['-91219.3,114520',[-91219.3,114520.3]], ['-93248.1,-50',[-93246,-48.8]],
  ['-100820,-6876.7',[-100820,-6867.7]], ['62391,92867.6',[62401,92850.3]],
  // Keep the wider forecourts accessible even when a single delivery
  // space is found sooner by the finer steering probes.
  ['-79840.1,68090',[-79840.9,68094.3]], ['-89346.7,-9078.3',[-89350.6,-9092.6]],
]);

const near = (a,b) => Math.hypot(a[0]-b[0], a[1]-b[1]);

// Limit the obstacle checks to the immediate surroundings of each sale.
function surroundings(t, [x,z], range) {
  const local = ([a,b]) => Math.abs(a-x) < range && Math.abs(b-z) < range;
  const cell = {};
  for (const layer of ['buildings','water','barriers','roads','rails','trees','furniture','signs']) {
    cell[layer] = (t[layer] ?? []).filter(f => {
      const p = f.o ?? f.p ?? f;
      return Array.isArray(p[0]) ? p.some(local) : local(p);
    });
  }
  return { ...cell, chunkIndex: { get: () => cell, has: () => true }, pois: t.pois };
}

function access(city,site) {
  const barriers = openDriveway(city.barriers,site);
  if (barriers===city.barriers) return city;
  const cell = { ...city, barriers };
  cell.chunkIndex = { get:()=>cell, has:()=>true };
  return cell;
}

function location(t, f, terrain, verify = false) {
  const city = surroundings(t, f.o?.[0] ?? f.p, 100 + (f.o ? Math.max(...f.o.map(p => near(p, f.o[0]))) : 0));
  const fences = city.barriers.filter(b => b.p?.length >= 4 && near(b.p[0],b.p.at(-1)) < .2);
  const outside = (x,z) => !fences.some(b => inRing(b.p,x,z));
  const clear = (x,z) => terrain.ready(fmt(x),fmt(z)) && outside(x,z) && footprintClear(city,x,z,0,1,1,{rails:true,paths:false})
    && (!verify || bay(city,f,point(x,z),terrain));
  const point = (x,z) => f.o ? [fmt(x),fmt(z),storeKey(f)] : [fmt(x),fmt(z)];
  // Above a two-metre fall the shop's foundation can no longer keep
  // the tiled floor above the hillside. Retain the original building.
  const span = f.o && terrain.underRing(f.o);
  if (!verify && f.o && span.hi-span.lo <= 2.05 && standalone(f,chain)) {
    const front = pickShowFront(f,chain,{ buildings:city.buildings, clearExit(site) {
      // Clear space from the gate to the first several metres of road.
      const [x,z] = site.dw(0,3.8);
      const yard = access(city,site);
      return terrain.ready(x,z) && (outside(x,z) || fences.every(b => !inRing(b.p,x,z) || !yard.barriers.includes(b)))
        && footprintClear(yard,x,z,Math.atan2(site.nx,site.nz),6.6,3.4,{lanes:false,rails:true})
        && showLayout(site).stands.length > 0;
    }});
    if (front >= 0) {
      const s = makeSite(f,chain,front);
      return [...s.dw(0,1.8).map(fmt),storeKey(f),front];
    }
  }
  // Existing frontage for mixed-use or too small buildings. A standalone
  // sales point on an open lot can also have no footprint at all.
  const ring = f.o ?? city.buildings.find(b => b.o && inRing(b.o,...f.p))?.o;
  const edges = (ring ?? []).map((a,i) => {
    const b = ring[(i+1)%ring.length], len = near(a,b) || 1;
    return { x:(a[0]+b[0])/2, z:(a[1]+b[1])/2, dx:(b[1]-a[1])/len, dz:(a[0]-b[0])/len, len };
  }).sort((a,b) => b.len-a.len);
  if (f.p && clear(...f.p)) return point(...f.p);
  for (const r of (verify ? [6,10,16,24,3] : [1.6,2.8,4,6])) for (const e of edges) for (const sign of [-1,1]) {
    const x=e.x+sign*r*e.dx, z=e.z+sign*r*e.dz;
    if (clear(x,z)) return point(x,z);
  }
  const [x,z] = f.p ?? f.o[0];
  for (let r=verify?6:1;r<160;r+=verify?5:2) for (let i=0;i<24;i++) {
    const a=x+r*Math.sin(i*Math.PI/12), b=z+r*Math.cos(i*Math.PI/12);
    if (clear(a,b)) return point(a,b);
  }
  throw Error('No accessible point near '+[x,z]);
}

// Survey the static map with the actual parking and door checks.
// The game also checks the live surface, trees, vehicles and other players.
function bay(city,f,row,terrain) {
  const [x,z,key,front]=row;
  const list=[];
  if (front!=null) {
    const site=makeSite(f,chain,front);
    city = access(city,site);
    list.push({key,site,doorX:site.door.x,doorZ:site.door.z});
  }
  const walkY=(x,z)=>terrain.heightAt(x,z);
  const world={city,terrain,stores:{list},walkY,surfaceY:(x,z)=>({y:walkY(x,z)})};
  const h={world,vehicles:{cars:[]},player:{pos:{x,z},heading:0}};
  return handoverSpot(h,{x,z,key});
}

// A venue on the edge of a map tile can face a road or a wall stored in
// the next one. Use the same 52 m neighbourhood as the streaming dealer.
function frontage(dir,row) {
  const [x,z]=row;
  const layers={};
  for(let i=Math.floor((x-52)/4800);i<=Math.floor((x+52)/4800);i++) {
    for(let j=Math.floor((z-52)/4800);j<=Math.floor((z+52)/4800);j++) {
      const path=dir+i+'_'+j;
      const tile=existsSync(path+'.atc') ? decodeMap(gunzipSync(readFileSync(path+'.atc'))) :
        existsSync(path+'.json') ? JSON.parse(readFileSync(path+'.json')) : null;
      if (!tile) continue;
      tile.buildings=tile.buildings?.filter(b=>!carParcel(b));
      const cell=surroundings(tile,row,100);
      for (const [k,v] of Object.entries(cell)) if(Array.isArray(v)) (layers[k]??=[]).push(...v);
    }
  }
  return { ...layers,chunkIndex:{get:()=>layers,has:()=>true} };
}

function survey(t,f,terrain,dir) {
  let row = location(t,f,terrain);
  let city=surroundings(t,row,100);
  let spot=bay(city,f,row,terrain);
  if (!spot) {
    row=location(t,f,terrain,true);
    city=surroundings(t,row,100);
    spot=bay(city,f,row,terrain);
  }
  // Surveyed sign positions. The original points were in the neighbouring
  // building or rounded onto the edge of the road. Recompute the stalls
  // using the corrected entrance rather than translating the old layout.
  if (row[3]==null) {
    const corrected=entrances.get(row.slice(0,2).join(','));
    if (corrected) {
      row.splice(0,2,...corrected);
      city=frontage(dir,row);
      spot=bay(city,f,row,terrain);
      if (!spot || !footprintClear(city,...corrected,0,1,1,{rails:true,paths:false}))
        throw Error('Obstructed dealership entrance at '+corrected);
    }
  }
  const site=row[3]==null ? null : makeSite(f,chain,row[3]);
  row.lot=displayRows(site ? access(city,site) : city, terrain, f, row, site, spot);
  return row;
}

for (const region of readdirSync(root).sort()) {
  _setRegionForTest(region);
  const terrain = showroomTerrain(root,region);
  const dir = root+region+'/tiles/';
  const buildings=[], venues=[];
  let raw=0;
  for (const file of readdirSync(dir).sort()) {
    if (!/\.(atc|json)$/.test(file)) continue;
    const bytes=readFileSync(dir+file);
    const t=file.endsWith('.atc') ? decodeMap(gunzipSync(bytes)) : JSON.parse(bytes);
    const lots = (t.buildings ?? []).filter(carParcel);
    if (lots.length) {
      t.buildings=t.buildings.filter(b=>!carParcel(b));
      for (const lot of lots) {
        if (t.buildings.some(b=>sellsCars(b) && b.o.some(p=>inRing(lot.o,...p)))) continue;
        (t.venues ??= []).push({ t:'car', p:lot.o[0], n:lot.n });
      }
    }
    for (const f of t.buildings ?? []) {
      if (process.env.SHOW_SAMPLES && f.u?.includes(';') && f.u.split(';').includes('car')) console.log(f.u, f.n);
      if (f.u!=='car') continue;
      raw++;
      if (sellsCars(f)) buildings.push({f,row:survey(t,f,terrain,dir)});
    }
    for (const f of t.venues ?? []) {
      if (f.t!=='car') continue;
      raw++;
      if (sellsCars(f,f.t)) venues.push({f,row:survey(t,f,terrain,dir)});
    }
  }
  // A sales floor can have several brands at different points inside.
  // Compare across tile boundaries too. Keep distinct neighbouring lots.
  const unique=[];
  for (const {f,row} of [...buildings,...venues]) {
    if (f.p && buildings.some(({f:b}) => inRing(b.o,...f.p)
        || ringDist(b.o,...f.p) < (f.n && b.n===f.n ? 12 : 2))) continue;
    if (unique.some(q=>near(q,row)<5)) continue;
    unique.push(row);
  }
  results[region]=unique.map(r=>[r[0],r[1],r[2]??null,r[3]??null,r.lot]);
  const count = r => r.lot.filter((v,i)=>i>0 && i%3===0 && v).length;
  console.log('Outdoor stock',region,unique.filter(r=>count(r)).length,'large',unique.filter(r=>count(r)>=8).length,
    'empty counters',unique.filter(r=>!count(r) && r[3]==null).length);
  console.log(region, {raw,excluded:raw-buildings.length-venues.length,duplicates:buildings.length+venues.length-unique.length,
    stores:unique.length,halls:unique.filter(row=>row.length===4).length,points:unique.filter(row=>row.length===2).length});
  if (process.env.SHOW_SAMPLES) for (const {f,row} of [...buildings,...venues])
    if (/Olfin|TRENDCARS|BARTH|Tesla Prague|Freds Garage|^Autobazar$/.test(f.n)) console.log(f.n,row);
}

const file='js/stores/showplaces-data.js';
const code='// scripts/scan-showrooms.mjs. Rows: x, z, building key, gate edge, [angle * 1e4, ...(u dm, v dm, facing)].\nexport default {\n'+
  Object.entries(results).map(([id,rows])=>'  '+JSON.stringify(id)+': [\n'+rows.map(r=>'    '+JSON.stringify(r)+',').join('\n')+'\n  ],').join('\n')+'\n};\n';
if (process.argv.includes('--write')) writeFileSync(file,code);
else if (readFileSync(file,'utf8')!==code) throw Error('Showroom coordinates changed');
