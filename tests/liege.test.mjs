import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeMap } from '../js/mapcodec.js';
import { heightsFromBytes } from '../js/mapgrid.js';
import { REGIONS, regionIdFrom, mapUrl, project, unproject, regionKey, enterRegion, _setRegionForTest,
  _resetArrivalForTest, setCarryHook, arrival } from '../js/regions.js';
import { sampleClimate } from '../js/climate.js';
register(new URL('./three-alias.mjs', import.meta.url));

const id = 'be-liege', region = REGIONS[id];
_setRegionForTest(id);
const { pointInPolygon, bridgeDeckHeight } = await import('../js/geo.js');
const { LandmarkBatch, landmarkBridge, landmarkOf, landmarkSolids, solidHas } = await import('../js/landmarks.js');
const { LIEGE_FAR, LIEGE_MODELS } = await import('../js/liege/models.js');
const { bridgeAxis, deckAt } = await import('../js/liege/deck.js');
const { FRAGNEE, collideFragnee } = await import('../js/liege/fragnee.js');
const { buildFar } = await import('../js/landmarksfar.js');
const { Terrain } = await import('../js/terrain.js');
const { arrivalChoice, regionStartPoint, legacyFallback } = await import('../js/regionboot.js');
const { sameRegion } = await import('../js/netcity.js');
const { parse, serialize, blank } = await import('../js/savegame.js');
const read = p => readFileSync(new URL('../public/'+p,import.meta.url));
const decode = p => decodeMap(gunzipSync(read(p)));
const manifest = JSON.parse(read(mapUrl('manifest')));
const tiles = manifest.tiles.map(t=>decode(t.f));
const terrain = new Terrain();
const all = layer => tiles.flatMap(t=>t[layer]);
const buildings = all('buildings'), water = all('water');
const inside = (x,z,f) => pointInPolygon(x,z,f.o) && !f.i?.some(h=>pointInPolygon(x,z,h));
const wet = (x,z) => water.some(f=>inside(x,z,f));
const deck = all('roads').find(f=>f.n==='Pont de Fragnée' && f.br);
for (const {tx,tz} of manifest.tiles) {
  const name = manifest.grids+'terrain/'+tx+'_'+tz+'.atg';
  terrain.grids.set(tx+','+tz,heightsFromBytes(gunzipSync(read(name)),241));
}

test('Liège streams sixteen complete tiles and a continuous valley, with nearby town centres',()=>{
  assert.equal(manifest.region,id);
  assert.deepEqual(manifest.origin,region.origin);
  assert.equal(manifest.tiles.length,16);
  assert.equal(legacyFallback(),false);
  for(const {tx,tz,rt} of manifest.tiles) {
    for(const key of rt??[]) assert.ok(decode(manifest.routes+key+'.atc'));
    const g=terrain.grids.get(tx+','+tz);
    assert.ok(g && !g.includes(-32768));
    const r=terrain.grids.get((tx+1)+','+tz), b=terrain.grids.get(tx+','+(tz+1));
    for(let i=0;i<241;i++) {
      if(r) assert.equal(g[i*241+240],r[i*241]);
      if(b) assert.equal(g[240*241+i],b[i]);
    }
  }
  const places=decode(mapUrl('places')).places;
  for(const name of ['Liège','Herstal','Seraing','Ans']) {
    const {p:[x,z]}=places.find(t=>t.n===name);
    assert.ok(terrain.ready(x,z));
    assert.ok(all('roads').some(r=>r.d && r.p.some(([u,v])=>Math.hypot(u-x,v-z)<150)));
  }
  const hills=project(50.66,5.52);
  assert.ok(terrain.heightAt(hills.x,hills.z)>150);
  assert.ok(decode(mapUrl('overview')).water.length>1);
  assert.ok(decode(mapUrl('lights')).runs.length>0);
  assert.ok(sampleClimate(Date.UTC(2026,0,14),region).snow>0);
});

test('both banks and all arrivals are dry, clear and on the correct map',()=>{
  for (const {x,z} of [...Object.values(region.spawns),...region.hospitals]) {
    const p=unproject(x,z);
    assert.ok(p.lat>50.53 && p.lat<50.72 && p.lon>5.39 && p.lon<5.68);
    assert.ok(terrain.ready(x,z) && !wet(x,z));
    for (const f of buildings) if (inside(x,z,f))
      assert.ok(landmarkSolids(f)?.every(s=>s.bot>2 || !solidHas(s,x,z)),JSON.stringify([x,z,f.n]));
  }
  assert.ok(wet(3142,-143433) && !wet(3038,-143404) && !wet(3249,-143466));
  assert.ok(landmarkBridge(deck));
  assert.equal(all('roads').filter(landmarkBridge).length,3);
  assert.ok(bridgeDeckHeight(deck,89,terrain)-terrain.heightAt(3142,-143433)>6);
  assert.equal(water.some(f=>inside(2741,-146246,f)),false);
});

test('matched models replace the original station and two wings, passages stay usable and LOD is cheaper',()=>{
  const models = new Map();
  for(const f of buildings) {
    const l=landmarkOf(f);
    if(!LIEGE_MODELS.includes(l) || l.hide) continue;
    assert.ok(!models.has(l.id));
    models.set(l.id,f);
  }
  assert.equal(models.size,3);
  const tris = {};
  for(const [key,f] of models) {
    const b=new LandmarkBatch();
    b.add(landmarkOf(f),f,key==='guillemins'?64:65,terrain);
    assert.ok(b.sink.tris>500 && b.sink.tris<26000,key+' '+b.sink.tris);
    assert.ok(b.sink.pos.every(Number.isFinite));
    assert.ok(b.sink.uv1.some(x=>x>0));
    tris[key]=b.sink.tris;
  }
  const batch=new LandmarkBatch();
  batch.extra(FRAGNEE,{key:'centre',chunkOf:()=> 'centre',terrain,roads:[deck]});
  tris.fragnee=batch.sink.tris;
  assert.ok(tris.fragnee>500 && batch.sink.pos.every(Number.isFinite));
  for (const f of LIEGE_FAR) {
    const far=buildFar(f);
    assert.ok(far.attributes.position.count/3 < tris[f.id]/2);
    far.dispose();
  }
  const blocked=(id,x,z)=>landmarkSolids(models.get(id)).some(s=>s.bot<1 && solidHas(s,x,z));
  for(let z=-146199;z>=-146245;z--) assert.equal(blocked('palais',2741,z),false);
  assert.ok(blocked('palais',2735,-146213));
  assert.ok(!blocked('guillemins',2246,-143823));
  assert.equal(buildings.filter(f=>inside(2246,-143823,f)).length,1);
});

test('the dev round trip isolates saves and co-op, drops stale tp and resumes at the requested pose',()=>{
  const disk=new Map(), env={sessionStorage:{setItem:(k,v)=>disk.set(k,v),getItem:k=>disk.get(k),removeItem:k=>disk.delete(k)},
    location:{href:'https://example.test/?devmode&tp=1,2&x=3',assign(href){this.href=href}}};
  const save={...blank(),pos:{...region.spawns.palais,h:0,rg:id}};
  assert.equal(parse(serialize(save)).state.pos.rg,id);
  assert.notEqual(regionKey('atc-save-free'),regionKey('atc-save-free',REGIONS.cz));
  setCarryHook(()=>({choice:{mode:'single',start:'praha',freeroam:true},name:'Test'}));
  try {
    for(const [from,to,pose] of [['cz',id,region.spawns.guillemins],[id,'cz',{x:25,z:-122,heading:Math.PI}]]) {
      _setRegionForTest(from);
      enterRegion(to,pose,{devPlace:'Dev'},env);
      _setRegionForTest(to);
      _resetArrivalForTest();
      assert.equal(arrival(env).to,to);
      assert.equal(arrivalChoice().freeroam,true);
      assert.equal(regionStartPoint(()=>({place:{name:'CZ'},saved:true,x:0,z:0})).z,pose.z);
      assert.equal(sameRegion({rg:from}),false);
      assert.equal(sameRegion({rg:to}),true);
      assert.ok(env.location.href.includes('devmode') && !env.location.href.includes('tp='));
    }
  } finally {setCarryHook(null);_resetArrivalForTest();_setRegionForTest(id)}
});

test('the bridge sculptures and railings stand on the deck, clear of the street below',async()=>{
  const { Frame } = await import('../js/landmarksframe.js');
  const F=new Frame(null,...bridgeAxis);
  assert.equal(buildings.filter(f=>landmarkOf(f)?.id.startsWith('fragnee-')).length,2);
  for (const foot of all('roads').filter(f=>!f.d && landmarkBridge(f))) {
    assert.ok(Math.abs(bridgeDeckHeight(foot,89,terrain)-deckAt(0))<.02);
  }
  for(const f of buildings.filter(f=>f.o.some(([x,z])=>Math.hypot(x-3142,z+143433)<110))) {
    for(let u=-89;u<=89;u++) for(const v of [-7,-4,0,4,7]) {
      const [x,z]=F.xz(u,v);
      if(inside(x,z,f)) assert.deepEqual(landmarkSolids(f),[]);
    }
  }
  const point=(u,v)=>{const [x,z]=F.xz(u,v);return {x,z}};
  const batch=new LandmarkBatch();
  batch.extra(FRAGNEE,{key:'deck',chunkOf:()=> 'deck',terrain,roads:[deck]});
  const heights=batch.sink.pos.filter((_,i)=>i%3===1);
  assert.ok(Math.max(...heights)>79 && Math.min(...heights)>45);
  for(const s of [-1,1]) {
    const feet=point(0,s*8.46);
    assert.ok(collideFragnee(feet,.3,deckAt(0)+.3));
    assert.ok(Math.abs(F.local(feet.x,feet.z)[1])<8.2);
    assert.ok(collideFragnee(point(82,s*7.5),.4,deckAt(0)+.3));
    assert.ok(!collideFragnee(point(82,s*7.5),.4,57));
    assert.ok(!collideFragnee(point(10,s*4.5),1,deckAt(0)+.3));
  }
});

test('boot can accept a settled partial grade only for a bounded extract',async()=>{
  const { CityWorld }=await import('../js/city.js');
  const t={ready:()=>true,_loads:12,_pending:new Set(),grids:new Map(),_conformTried:new Map()};
  const world={terrain:t,city:{tile:4800},ready:()=>true,bootProgress:()=>({built:49,total:49})};
  const ready=bounded=>CityWorld.prototype.readyFull.call(world,region.spawns.guillemins,bounded);
  assert.equal(ready(true),false);
  t._conformTried.set('0,-30',12);
  assert.equal(ready(),false);
  assert.equal(ready(true),true);
  t._pending.add('0,-31');
  assert.equal(ready(true),false);
  t._pending.clear();
  t._loads++;
  assert.equal(ready(true),false);
});

test('the split lanes at the eastern bridgehead share one smooth grade',async()=>{
  const { approachProfile }=await import('../js/liege/deck.js');
  const legs=all('roads').filter(f=>!f.br && f.n==='Pont de Fragnée');
  const ends=new Map();
  for(const leg of legs) {
    const source={n:12,ds:1,y:new Float32Array(12).fill(60)};
    const {y}=approachProfile(leg,source);
    assert.ok(y.every((v,i)=>!i || Math.abs(v-y[i-1])<.08));
    for (const i of [0,-1]) {
      const key=leg.p.at(i).join();
      if(ends.has(key)) assert.equal(y.at(i),ends.get(key));
      ends.set(key,y.at(i));
    }
    assert.equal(source.y[0],60);
  }
  assert.equal(legs.length,3);
  assert.ok(Math.abs(ends.get('3227.4,-143460.8')+.2-deckAt(89))<.001);
});

test('module workers know the map before meshing their first cell',async()=>{
  const { makeMeshPool }=await import('../js/meshpool.js');
  const previous=globalThis.Worker;
  let spawned;
  try {
    globalThis.Worker=class {
      constructor(url,options) { spawned={url,options}; }
      terminate() {}
    };
    for(const rg of ['cz','mahe',id]) {
      _setRegionForTest(rg);
      const pool=makeMeshPool({max:1});
      pool.dispose();
      assert.equal(spawned.options.type,'module');
      assert.equal(regionIdFrom(spawned.url.search,spawned.options.name),rg);
    }
    assert.equal(regionIdFrom('','atc-mesh-missing'),'cz');
    assert.equal(regionIdFrom('?region=mahe','atc-mesh-be-liege'),'mahe');
  } finally {
    if (previous===undefined) delete globalThis.Worker;
    else globalThis.Worker=previous;
    _setRegionForTest(id);
  }
});

test('Place Nicolaï reports Ans, while the nearby suburb retains its own name',async()=>{
  const { PlaceFinder, preparePlaces }=await import('../js/place.js');
  const raw=decode(mapUrl('places')).places;
  const finder={places:preparePlaces(raw)};
  const at=(x,z)=>PlaceFinder.prototype._scanTown.call(finder,x,z);
  assert.equal(at(411,-147036),'Ans');
  assert.equal(at(397,-146989),'Ans');
  assert.equal(at(486,-146470),'Glain');
  assert.equal(at(-1846,-142800),'Seraing');
  assert.equal(at(6787,-148371),'Herstal');
  const original=preparePlaces(raw,REGIONS.cz.placeRadiusLimits ?? {});
  assert.equal(original.find(p=>p.n==='Glain').R,700);
});
