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

test('the station, palace and both VITEZ lots match once, passages stay usable and LOD is cheaper',()=>{
  const models = new Map();
  for(const f of buildings) {
    const l=landmarkOf(f);
    if(!LIEGE_MODELS.includes(l) || l.hide) continue;
    assert.ok(!models.has(l.id));
    models.set(l.id,f);
  }
  assert.deepEqual([...models.keys()].sort(),['guillemins','palais','palais-provincial','vitez','vitez-salle']);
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

test('Outremeuse street lots keep their outlines, street windows and surveyed levels',async()=>{
  const {stampLiege,inOutremeuse}=await import('../js/liege/streets.js');
  const {classify,signBrandOf,buildingPlan}=await import('../js/interiors.js');
  const {facadeRows,typologyOf,roofOf,edgeRoles}=await import('../js/typology.js');
  const {shellPieces}=await import('../js/pieces.js');
  const roads=all('roads');
  const local=buildings.filter(f=>inOutremeuse(...f.o[0]));
  const sample=local.map((f,i)=>({...f,_id:i+1}));
  for(const _ of stampLiege(sample,roads)) {}
  const fronts=sample.filter(f=>f._liege?.front>=0);
  assert.ok(fronts.length>1000);
  assert.ok(fronts.filter(f=>f._liege.shop).length>20);
  assert.ok(fronts.some(f=>f._liege.modern && f.h>16));
  const types=new Set();
  for(const f of fronts) {
    const orig=local[f._id-1];
    assert.equal(f.o,orig.o);
    if(orig.lv || orig.h!==7.4) assert.equal(f.h,orig.h);
    const use=classify(f),typ=typologyOf(f,use),rows=facadeRows(f,use);
    if(typ!=='tenement') continue;
    types.add(f._liege.variant);
    assert.deepEqual(rows.mid.band,[.22,.80]);
    assert.ok(Number.isFinite(roofOf(f,typ).hex));
    if(f._liege.shop) {
      assert.ok(signBrandOf(f,use)?.label);
      assert.equal(edgeRoles(f.o,rows)[f._liege.front],1);
    }
  }
  assert.equal(types.size,4);
  const road={p:[[3320,-145707],[3350,-145707]],n:'Rue Puits-en-Sock',w:9,d:1};
  const lot={_id:7,t:'yes',h:7.4,r:'gabled',o:[[3325,-145701],[3329,-145701],[3329,-145690],[3325,-145690]]};
  const batch=[{...lot,u:'bakery'},{...lot,t:'garage'},{...lot,lv:2},{...lot,_liege:null}];
  for(const _ of stampLiege(batch,[road])) {}
  const [house,garage,surveyed,override]=batch;
  assert.equal(garage._liege,undefined);
  assert.equal(override._liege,null);
  assert.equal(surveyed.h,7.4);
  assert.equal(classify(garage),'garage');
  assert.equal(signBrandOf(house,classify(house)).label,'BOULANGERIE');
  const plan=buildingPlan(house,[road],batch.slice(0,1),61);
  assert.equal(plan.rows.street,0);
  assert.equal(plan.roof.swap,true);
  assert.ok(shellPieces(plan).every(p=>Number.isFinite(p.y)));
});

test('Outremeuse skyline and open railings add bounded visual geometry only',async()=>{
  const {PHOLIEN}=await import('../js/liege/pholien.js');
  const {rail}=await import('../js/liege/details.js');
  const batch=new LandmarkBatch();
  const ctx={key:'church',terrain,chunkOf:()=> 'church',roads:[]};
  batch.extra(PHOLIEN,{...ctx,key:'next'});
  assert.equal(batch.sink.pos.length,0);
  batch.extra(PHOLIEN,ctx);
  assert.ok(batch.sink.tris>100 && batch.sink.tris<1500);
  assert.ok(batch.sink.pos.every(Number.isFinite));
  const q=[],sink={quad:(...p)=>q.push(p)};
  rail(sink,0,0,8,2,61,62,true);
  assert.ok(q.length<50 && q.flat().every(Number.isFinite));
});

test('Liège walking cast is repeatable with a 30/30/40 mix across seeds and a missing-bank fallback',async()=>{
  const {liegePedestrian}=await import('../js/liege/crowd.js');
  const {setCatalog,entry}=await import('../js/characters/cast.js');
  const actors=JSON.parse(read('assets/people/manifest.json')).avatars;
  const counts={arab:0,black:0,white:0};
  setCatalog(actors);
  try {
    for(let i=0;i<100000;i++) {
      const arch=['m30','f30','m60','f60','m90'][i%5];
      const p=liegePedestrian(i,arch);
      counts[p.group]++;
      assert.equal(entry(p.avatar).sex,arch[0]);
      assert.equal(entry(p.avatar).kind,'adult');
      if(i<50) assert.deepEqual(p,liegePedestrian(i,arch));
    }
    for(const [k,n] of Object.entries({arab:30000,black:30000,white:40000}))
      assert.ok(Math.abs(counts[k]-n)<550,JSON.stringify(counts));
  } finally {setCatalog([])}
  const p=liegePedestrian(39,'f30');
  assert.ok(!p.avatar && p.skin>0);
});

test('road centre lines across the island and three bridge decks stay clear of houses',async()=>{
  const {stampLiege,inOutremeuse}=await import('../js/liege/streets.js');
  const roads=all('roads');
  const lots=buildings.filter(f=>!f.y && inOutremeuse(...f.o[0])).map((f,i)=>({...f,_id:i+1}));
  for (const _ of stampLiege(lots,roads)) {}
  const boxes=lots.map(f=>{
    const x=f.o.map(p=>p[0]),z=f.o.map(p=>p[1]);
    return {f,x0:Math.min(...x),x1:Math.max(...x),z0:Math.min(...z),z1:Math.max(...z)};
  });
  for (const name of ['Rue Puits-en-Sock','Rue Louis Jamme','Rue Georges Simenon','Quai de Longdoz',
    'Quai de Gaulle','Place du Congrès','Pont des Arches',"Pont d'Amercœur",'Pont Longdoz']) {
    const legs=roads.filter(r=>r.d && r.n===name);
    assert.ok(legs.length,name);
    for(const {p} of legs) for(let i=1;i<p.length;i++){
      const [x,z]=p[i-1],[a,b]=p[i],n=Math.max(1,Math.ceil(Math.hypot(a-x,b-z)));
      const nearby=boxes.filter(o=>o.x0<=Math.max(x,a)&&o.x1>=Math.min(x,a)&&o.z0<=Math.max(z,b)&&o.z1>=Math.min(z,b));
      for(let j=0;j<=n;j++) {
        const u=x+(a-x)*j/n,v=z+(b-z)*j/n;
        assert.ok(!nearby.some(o=>inside(u,v,o.f)),name+' '+u+','+v);
      }
    }
  }
});

test('pedestrian colour variants preserve shared materials and follow texture streaming',async()=>{
  const {crowdMaterial}=await import('../js/liege/crowd.js');
  const material={map:{},clone:()=>({}),customProgramCacheKey:()=> 'near',
    onBeforeCompile(sh){sh.uniforms.lighting=true}};
  assert.equal(crowdMaterial(material,0xcb845d,null),material);
  const tint=crowdMaterial(material,0xcb845d,0x623d2e);
  assert.equal(tint,crowdMaterial(material,0xcb845d,0x623d2e));
  assert.notEqual(tint,material);
  material.map={sharp:true};
  assert.equal(tint.map,material.map);
  const sh={uniforms:{},fragmentShader:'#include <map_fragment>'};
  tint.onBeforeCompile(sh);
  assert.ok(sh.uniforms.lighting && sh.uniforms.uComplexion.value.every(Number.isFinite));
  assert.equal(material.customProgramCacheKey(),'near');
});

test('VITEZ and Roture have separate open entrances, one fitted dining room and a clear way through the block',async()=>{
  const {vitezFrame}=await import('../js/liege/vitez.js');
  const F=vitezFrame(null), marks=new Map(), batch=new LandmarkBatch();
  const near=buildings.filter(f=>f.o.some(([x,z])=>Math.hypot(x-3401,z+145614)<16));
  const pair=near.filter(f=>landmarkOf(f)?.id.startsWith('vitez'));
  assert.equal(pair.length,2);
  for(const f of pair)batch.add(landmarkOf(f),f,66.25,terrain,[],{marks});
  assert.equal(marks.get('@lg/blade').pos.length,36);
  for(const name of ['@lg/oval','@lg/roture','@lg/menu','@lg/poster','42'])
    assert.equal(marks.get(name).pos.length,18);
  const blocked=(u,v,h=1)=>{
    const [x,z]=F.xz(u,v);
    return near.some(f=>landmarkSolids(f)?.some(s=>s.bot<=h&&s.top>=h&&solidHas(s,x,z)) ??
      (f.h>=h && (f.y??0)<h && inside(x,z,f)));
  };
  for(let j=0;j<=115;j++){
    const v=.9-j*.1;
    for(const u of [-.32,0,.32]) assert.ok(!blocked(u,v),'gate '+u+' '+v);
    if(v>=-7)for(const u of [3.4,3.75,4.1]) assert.ok(!blocked(u,v),'door '+u+' '+v);
  }
  assert.ok(blocked(0,-5,4) && blocked(1.6,-4,.56) && blocked(6.5,-4,.56));
  assert.ok(!blocked(3.75,-1,2.1));
});

test('the three Outremeuse monuments replace only their own street props and belong to one cell',async()=>{
  const {OUTREMEUSE}=await import('../js/liege/monuments.js');
  const {inLandmark}=await import('../js/landmarks.js');
  const chunkOf=(x,z)=>Math.floor(x/120)+','+Math.floor(z/120);
  for(const e of OUTREMEUSE){
    const [a,b,c,d]=e.box,x=(a+c)*.5,z=(b+d)*.5;
    const batch=new LandmarkBatch(),marks=new Map();
    const ctx={chunkOf,terrain,roads:[],marks};
    batch.extra(e,{...ctx,key:'outside'});
    assert.equal(batch.sink.tris,0);
    for(let i=Math.floor(a/120);i<=Math.floor(c/120);i++)for(let j=Math.floor(b/120);j<=Math.floor(d/120);j++)
      batch.extra(e,{...ctx,key:i+','+j});
    assert.ok(batch.sink.tris>80 && batch.sink.tris<4800,e.id+' '+batch.sink.tris);
    assert.ok(batch.sink.pos.every(Number.isFinite));
    if(e.id==='puits-guirlandes') continue;
    assert.ok(inLandmark(null,x,z));
    assert.ok(!inLandmark(null,x+2,z));
    assert.equal(marks.size,1);
    assert.equal([...marks.values()][0].pos.length,18);
  }
});

test('Puits-en-Sock dresses the street through the eastern end and leaves other streets alone',async()=>{
  const {stampLiege}=await import('../js/liege/streets.js');
  const {PUITS_DETAIL}=await import('../js/liege/puits.js');
  const {classify,storeyPlan,signBrandOf}=await import('../js/interiors.js');
  const sample=buildings.filter(f=>Math.hypot(f.o[0][0]-3480,f.o[0][1]+145556)<300).map((f,i)=>({...f,_id:i+1}));
  for(const _ of stampLiege(sample,all('roads'))) {}
  const fronts=sample.filter(f=>f._liege?.puits && !landmarkOf(f));
  const marks=new Map(),batch=new LandmarkBatch();
  for(const f of fronts){
    const use=classify(f),brand=signBrandOf(f,use),sp=storeyPlan(f,use);
    batch.add(PUITS_DETAIL,f,65,terrain,[],{marks,brand,sp});
  }
  assert.ok(fronts.length>95 && fronts.some(f=>f.o[0][0]<3360)&&fronts.some(f=>f.o[0][0]>3600));
  assert.equal(marks.get('@lg/blanchisserie').pos.length,18);
  assert.ok(marks.has('@lg/cafe') && marks.has('@lg/vitrine'));
  assert.ok(batch.sink.pos.every(Number.isFinite));
  assert.ok(batch.sink.tris<fronts.length*200);
  assert.ok(!sample.find(f=>f.n==='La Charbonnade')._liege.puits);
});

test('the two decks at the Tchantchès crossing join without a step or a changed far end',async()=>{
  const {puitsGrade}=await import('../js/liege/tchantches.js');
  const {roadGradeY,polylineLength}=await import('../js/geo.js');
  const matches=all('roads').filter(f=>f.n==='Rue Puits-en-Sock' && f.d);
  const into=matches.find(f=>Math.abs(f.p[0][0]-3360.1)<.1);
  const out=matches.find(f=>Math.abs(f.p[0][0]-3334.6)<.1);
  const length=polylineLength(into.p);
  assert.deepEqual(into.p.at(-1),out.p[0]);
  assert.ok(Math.abs(roadGradeY(into,length,terrain)-roadGradeY(out,0,terrain))<.001);
  // Measured grades before the fix, including the corridor's 72.5 cm step.
  const raw={n:22,ds:length/21,y:Float32Array.from({length:22},(_,i)=>64.551-.603*i/21)};
  const fixed=puitsGrade(into,raw);
  assert.equal(fixed.y[0],raw.y[0]);
  assert.ok(Math.abs(fixed.y[21]-63.123)<.001 && Math.abs(raw.y[21]-63.948)<.001);
  const cap=roadGradeY(out,0,terrain);
  for(let s=.25;s<=4.75;s+=.25)assert.ok(Math.abs(roadGradeY(out,s,terrain)-cap)<.021);
  for(let i=1;i<22;i++)assert.ok(Math.abs(fixed.y[i]-fixed.y[i-1])<.055*raw.ds);
  assert.equal(puitsGrade(matches.find(f=>f!==into && f!==out),raw),raw);
});

test('the forecourt covers the two gaps and supports feet and wheels on the rendered triangles',async()=>{
  const {forecourtY,forecourt}=await import('../js/liege/tchantches.js');
  const {OUTREMEUSE}=await import('../js/liege/monuments.js');
  const {CityWorld}=await import('../js/city.js');
  const world=Object.assign(Object.create(CityWorld.prototype),{
    city:{chunkIndex:new Map([['27,-1215',{roads:[],paved:[]}]])},
    terrain,_groundEntries:()=>[]
  });
  const b=new LandmarkBatch();
  b.extra(OUTREMEUSE.find(e=>e.id==='tchantches'),{key:'one',chunkOf:()=> 'one',roads:[],terrain});
  let count=0;
  for(let i=0;i<b.sink.pos.length;i+=9){
    if(b.sink.nrm[i+1]<.98)continue;
    const [x,y,z,a,h,c,u,v,w]=b.sink.pos.slice(i,i+9);
    const X=(x+a+u)/3,Z=(z+c+w)/3,H=(y+h+v)/3;
    if(H>64 || H<63 || H>forecourtY(X,Z)+.08)continue;
    assert.ok(Math.abs(forecourtY(X,Z)-H)<1e-6);
    assert.ok(Math.abs(world.heightAt(X,Z)-H)<1e-6);
    assert.ok(Math.abs(world.surfaceY(X,Z).y-H)<1e-6);
    count++;
  }
  assert.equal(count,2*(forecourt.length-1));
  for(const [x,z] of [[3325,-145696],[3328,-145693],[3330,-145693]])assert.ok(forecourtY(x,z)>63);
  for(const [x,z] of [[3334.6,-145698.5],[3323.7,-145684.6],[3326,-145699]])assert.equal(forecourtY(x,z),null);
});
