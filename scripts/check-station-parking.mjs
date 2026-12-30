// Offline audit of every police POI, including unnamed and municipal offices.
// Use atc-heavy. The survey checks mapped obstacles, not live terrain or props.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { register } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { CHUNK } from '../js/config.js';
import { chunkKey, loadCity } from '../js/geo.js';
import { _setRegionForTest } from '../js/regions.js';
import { islandWidth } from '../js/mahe/roads.js';
import { stationBay } from '../js/police-station/site.js';
import { stations } from '../js/police-station/stations.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run using atc-heavy');
register(new URL('../tests/three-alias.mjs',import.meta.url));
const { StationParking, stationCarId, OUTER_KERB }=await import('../js/police-station/parking.js');
const root=new URL('../public/',import.meta.url);
const regions=new URL('data/regions/',root);
const layers=['roads','buildings','water','waterways','rails','barriers','trees','furniture','signs'];

// Same feature bounds as the map bucket index, limited to station neighbourhoods.
function collect(data,map,needed) {
  for (const kind of layers) feature: for (const f of map[kind] ?? []) {
    const path=f.o ?? f.p ?? f;
    const ring=typeof path[0]==='number' ? [path] : path;
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
    for (const [x,z] of ring) {
      left=Math.min(left,x); top=Math.min(top,z);
      right=Math.max(right,x); bottom=Math.max(bottom,z);
    }
    for (let i=Math.floor(left/CHUNK);i<=Math.floor(right/CHUNK);i++)
      for (let j=Math.floor(top/CHUNK);j<=Math.floor(bottom/CHUNK);j++) {
        const key=i+','+j;
        if (!needed.has(key)) continue;
        data[kind].push(f);
        continue feature;
      }
  }
  for (const p of map.pois ?? []) if (p.t==='bus_stop') data.pois.push(p);
}

for (const region of readdirSync(regions,{withFileTypes:true}).filter(d=>d.isDirectory()).map(d=>d.name)) {
  const manifest=JSON.parse(readFileSync(new URL(region+'/manifest.json',regions)));
  const bytes=t=>{
    const file=readFileSync(new URL(t.f,root));
    return manifest.format==='ATC1' ? gunzipSync(file) : file;
  };
  const decode=data=>manifest.format==='ATC1' ? decodeMap(data) : JSON.parse(data);
  const pois=[],needed=new Set(),tiles=new Set();
  for (const tile of manifest.tiles) {
    const data=bytes(tile);
    if (!data.includes('police')) continue;
    for (const p of decode(data).pois ?? []) {
      if (p.t!=='police') continue;
      assert.ok(p.p && p.p.every(Number.isFinite));
      pois.push(p);
      const [x,z]=p.p;
      const r=OUTER_KERB+20;
      for (let i=x-r;i<x+r+CHUNK;i+=CHUNK) for (let j=z-r;j<z+r+CHUNK;j+=CHUNK)
        needed.add(chunkKey(i,j));
      for (const i of [x-r,x+r]) for (const j of [z-r,z+r])
        tiles.add(Math.floor(i/manifest.tile)+','+Math.floor(j/manifest.tile));
    }
  }
  _setRegionForTest(region);
  const data=Object.fromEntries(layers.map(k=>[k,[]]));
  data.pois=[...pois];
  for (const t of manifest.tiles) if (tiles.has(t.tx+','+t.tz)) collect(data,decode(bytes(t)),needed);
  // geo captures the island switch at import. Apply its regional width here
  // before the real city index smooths roads and indexes walls and junctions.
  if (region==='mahe') for (const r of data.roads) { r.w=islandWidth(r); r._paved=true; }
  const prev=globalThis.fetch;
  globalThis.fetch=async()=>({ok:true,json:async()=>data});
  let city;
  try { city=await loadCity('local-stations'); }
  finally { globalThis.fetch=prev; }
  for (const k of needed) if (!city.chunkIndex.has(k)) city.chunkIndex.set(k,{});
  const world={city,terrain:{ready:()=>true,heightAt:()=>0},surfaceY:()=>({y:0})};
  const vehicles={cars:new Set(),remove(c){this.cars.delete(c);}};
  const traffic={spawnPatrol(x,z,heading){
    const c={x,z,heading,y:0,len:5,wid:1.9,police:true};
    vehicles.cars.add(c);
    return c;
  }};
  const parked=[], lot=new StationParking(world,traffic,vehicles,parked);
  lot.index(pois);
  lot.index(structuredClone(pois));
  assert.equal(lot.stations.length,new Set(pois.map(p=>stationCarId(...p.p))).size);
  const named=stations[region] ?? [];
  for (const [x,z,name] of named) assert.ok(lot.sites.has(stationCarId(x,z)),name);
  let fixed=0;
  const skipped=[],outer=[];
  for (const p of lot.stations) {
    const [x,z]=p.p, id=stationCarId(x,z);
    // The parking manager checks a bounded batch of footprints every .5 s.
    for (let tick=0;tick<36 && !lot.sites.get(id).car;tick++) lot.update(x,z);
    lot.update(x,z);
    assert.equal(new Set(parked.map(c=>c.cid)).size,parked.length);
    assert.equal(vehicles.cars.size,parked.length);
    const car=parked.find(c=>c.cid===id);
    if (!car) {
      const {spots,extended}=lot.sites.get(id);
      skipped.push([p.n,x,z,spots?.length,spots?.filter(s=>s.clear).length,!!extended]);
    } else {
      const d=Math.hypot(car.x-x,car.z-z);
      assert.ok(d<=OUTER_KERB);
      if (d>70) outer.push([p.n,x,z,Math.round(d)]);
    }
    if (stationBay(x,z)) { assert.ok(car,'Missing dedicated bay '+id); fixed++; }
    lot.update(1e6,1e6);
    assert.ok(!parked.length && !vehicles.cars.size);
  }
  if (region==='cz') assert.equal(fixed,3);
  console.log(region,JSON.stringify({tiles:manifest.tiles.length,pois:pois.length,unique:lot.stations.length,named:named.length,
    parked:lot.stations.length-skipped.length,fixed,outer:outer.length,skipped:skipped.length}));
  if (process.argv.includes('--details')) console.log(JSON.stringify({skipped,outer}));
}
