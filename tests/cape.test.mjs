import { register } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import test from 'node:test';
import assert from 'node:assert/strict';
import { REGIONS, mapUrl, project, regionKey, regionHref, _setRegionForTest } from '../js/regions.js';
import { sampleClimate } from '../js/climate.js';
import { decodeMap } from '../js/mapcodec.js';
import { heightsFromBytes } from '../js/mapgrid.js';
import { shipPublicFile } from '../scripts/lib/publish-data.mjs';
import { CAPE_PADS, CAPE_FRAME, VAB, HANGARS } from '../js/cape/site.js';
import { Structures } from '../js/cape/structures.js';
import { entryAt } from '../js/spaceflight/profile.js';

register(new URL('./three-alias.mjs',import.meta.url));
const id='us-cape', region=REGIONS[id], [nine,heavy]=CAPE_PADS;
_setRegionForTest(id);
const { WALK }=await import('../js/config.js');
const { Terrain }=await import('../js/terrain.js');
const { pointInPolygon,loadCity }=await import('../js/geo.js');
const { conformTerrainTile }=await import('../js/city.js');
const { Kit }=await import('../js/cape/kit.js');
const { launchSite }=await import('../js/cape/pads.js');
const { assembly,hangar }=await import('../js/cape/buildings.js');
const file=path=>new URL('../public/'+path,import.meta.url);
const read=path=>readFileSync(file(path));
const unpack=path=>gunzipSync(read(path));
const manifest=JSON.parse(read(mapUrl('manifest')));
const tiles=manifest.tiles.map(t=>decodeMap(unpack(t.f)));
const land=()=> {
  const t=new Terrain();
  for(const {tx,tz} of manifest.tiles)
    t.grids.set(tx+','+tz,heightsFromBytes(unpack(manifest.grids+'terrain/'+tx+'_'+tz+'.atg'),241));
  return t;
};
const terrain=land(), solids=new Structures();
for(const [p,model] of [...CAPE_PADS.map(p=>[p,launchSite]),[VAB,assembly],...HANGARS.map(p=>[p,hangar])]) {
  const k=new Kit(null,solids.site(p.x,p.z,p.groundY,230,p.heading));
  model(k,p);
  for(const batch of k.parts.values()) for(const [m] of batch)
    assert.ok(m.elements.every(Number.isFinite));
}
const sea=unpack(region.map+'sea.atg'), meta=JSON.parse(read(region.map+'sea.json'));
function depth(x,z) {
  const i=Math.round((x-meta.x0)/meta.res),j=Math.round((z-meta.z0)/meta.res);
  return sea[(j*meta.w+i)*2]/10;
}

test('Cape ships complete grids with matching seams and a buffer around the 10 km circle',()=>{
  assert.equal(manifest.region,id);
  assert.deepEqual(manifest.origin,CAPE_FRAME.origin);
  assert.deepEqual(manifest.offset,CAPE_FRAME.offset);
  assert.equal(manifest.tiles.length,36);
  for(const name of readdirSync(file(region.map),{recursive:true})) assert.ok(shipPublicFile(region.map+name));
  for(const {tx,tz} of manifest.tiles) {
    const g=terrain.grids.get(tx+','+tz);
    assert.ok(!g.includes(-32768));
    assert.equal(unpack(manifest.grids+'canopy/'+tx+'_'+tz+'.atg').length,481**2);
    const r=terrain.grids.get((tx+1)+','+tz), b=terrain.grids.get(tx+','+(tz+1));
    for(let i=0;i<241;i++) {
      if(r) assert.equal(g[i*241+240],r[i*241]);
      if(b) assert.equal(g[240*241+i],b[i]);
    }
  }
  for(let i=0;i<360;i++) {
    const a=i*Math.PI/180;
    assert.ok(terrain.ready(heavy.x+13000*Math.cos(a),heavy.z+13000*Math.sin(a)));
  }
  assert.ok(decodeMap(unpack(mapUrl('lights'))).runs.length);
  assert.ok(decodeMap(unpack(mapUrl('places'))).places.some(p=>p.n==='Vehicle Assembly Building'));
});

test('Atlantic and lagoons match the chart and the seabed, all dev arrivals are dry',()=>{
  const chart=decodeMap(unpack(mapUrl('overview'))).water;
  assert.equal(sea.length,meta.w*meta.h*2);
  for(const [x,z] of [[6000,-192000],[-1000,-192000],[1000,-187900]]) {
    assert.ok(depth(x,z)>0);
    assert.ok(Math.abs(terrain.heightAt(x,z)+depth(x,z))<.05);
    assert.ok(chart.some(f=>pointInPolygon(x,z,f.o)));
  }
  const buildings=tiles.flatMap(t=>t.buildings);
  for(const {x,z} of Object.values(region.spawns)) {
    assert.ok(terrain.heightAt(x,z)>0);
    assert.equal(depth(x,z),0);
    assert.equal(solids.collide({x,z},.5),false);
    assert.ok(!buildings.some(b=>pointInPolygon(x,z,b.o)));
  }
  const {x,z}=region.spawns.beach;
  assert.ok(tiles.some(t=>t.green.some(f=>f.t==='beach' && pointInPolygon(x,z,f.o))));
  assert.ok(depth(x+90,z)>0);
});

test('both crew paths stay at slab height after road grading and lead to the matching lift',async t=>{
  t.mock.method(globalThis,'fetch',async url=>new Response(read(url)));
  const city=await loadCity(mapUrl('manifest')), graded=land();
  for(const [pad,lat,lon] of [[nine,28.562,-80.5772],[heavy,28.6082,-80.6041]]) {
    const ref=project(lat,lon);
    assert.ok(Math.hypot(pad.x-ref.x,pad.z-ref.z)<12);
    const start=region.spawns[pad.id];
    await city.ensureTiles(start.x,start.z);
    assert.ok(city.roads.length);
    conformTerrainTile(graded,city,0,Math.floor(start.z/4800));
    assert.ok(Math.abs(start.x-pad.entry.x)<.01 && start.heading===0);
    assert.equal(solids.roof(pad.x,pad.z,100),pad.baseY);
    assert.ok(solids.collide({x:pad.x,z:pad.z},.4,pad.groundY));
    for(let z=start.z;z>=pad.entry.z;z-=.5) {
      const x=start.x;
      assert.ok(Math.abs(graded.heightAt(x,z)-pad.groundY)<.1,pad.id+' at '+z);
      assert.equal(solids.apronY(x,z),pad.groundY+.11);
      assert.equal(depth(x,z),0);
      assert.equal(solids.collide({x,z},.55,pad.groundY),false);
      assert.equal(city.buildings.some(b=>pointInPolygon(x,z,b.o)),false);
    }
    assert.equal(entryAt(CAPE_PADS,{pos:pad.entry,y:pad.groundY,grounded:true}),pad);
    for (const dx of [-1,0,1]) {
      const pos={x:pad.entry.x+dx,z:pad.z+pad.tower.width/2};
      assert.ok(solids.collide(pos,WALK.radius,pad.groundY));
      assert.equal(entryAt(CAPE_PADS,{pos,y:pad.groundY,grounded:true}),pad);
    }
  }
  assert.equal(solids.roof(VAB.x,VAB.z,200),VAB.groundY+160);
  for(const p of HANGARS) assert.ok(solids.collide({x:p.x,z:p.z},1,p.groundY));
});

test('two gravel Crawlerway tracks, separate drivable Saturn Causeway and dry roadbed',()=>{
  const roads=tiles.flatMap(t=>t.roads);
  const tracks=roads.filter(r=>r.n==='Crawlerway');
  assert.ok(tracks.length>=6 && tracks.every(r=>r.s==='gravel' && r.w===12.2));
  assert.ok(roads.some(r=>r.n==='Saturn Causeway' && r.d && r.v===56));
  assert.ok(roads.some(r=>r.n==='Kennedy Parkway North' && r.d));
  const {x,z,heading:h}=region.spawns.saturn;
  for(let i=0;i<1500;i+=10) {
    const a=x-i*Math.sin(h), b=z-i*Math.cos(h);
    assert.equal(depth(a,b),0);
    assert.ok(terrain.heightAt(a,b)>0);
  }
});

test('US driving, weather and saves are isolated, returning to CZ preserves dev mode',()=>{
  assert.equal(region.drive,'right');
  assert.notEqual(regionKey('atc-save-free'),regionKey('atc-save-free',REGIONS.cz));
  const winter=sampleClimate(Date.UTC(2026,0,2),region,{weather:'snow'});
  assert.equal(winter.snow+ winter.flakes,0);
  assert.equal(winter.rain,1);
  const base='https://example.test/?devmode';
  assert.equal(regionHref('cz',regionHref(id,base)),base);
});

test('shoreline overlays the minimap without a second physical water surface',async()=>{
  const { gatherTile,TILE_M }=await import('../js/maptiles.js');
  const chartWater=decodeMap(unpack(mapUrl('overview'))).water;
  const local=gatherTile({chartWater},Math.floor(-1941/TILE_M),Math.floor(-197820/TILE_M));
  assert.ok(local.water.length>0);
  assert.ok(tiles.every(t=>!t.water.length));
});

test('far land uses the same mosaic on either side of the LC-39A tile boundary',async()=>{
  const { buildPatchGeometry }=await import('../js/farterrain.js');
  const t=land();
  t.farCover={x0:meta.x0,z0:meta.z0,span:(meta.w-1)*meta.res};
  for(const tx of [-1,0]) {
    const geo=buildPatchGeometry(t,tx,-41);
    const {position,uv}=geo.attributes;
    for(let i=0;i<position.count;i++) {
      const x=position.getX(i)+tx*t.tile,z=position.getZ(i)-41*t.tile;
      assert.ok(Math.abs((x-meta.x0)/t.farCover.span-uv.getX(i))<1e-6);
      assert.ok(Math.abs(1-(z-meta.z0)/t.farCover.span-uv.getY(i))<1e-6);
    }
    geo.dispose();
  }
});
