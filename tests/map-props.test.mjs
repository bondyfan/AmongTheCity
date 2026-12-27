import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { FIELDS, KINDS } from '../js/map-props/schema.js';
import { fetchMapProps, readMapProps } from '../js/map-props/catalog.js';
import { mapDraw, prepareMapProps } from '../js/map-props/registry.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { loadCity, chunkKey, setStreetCity }=await import('../js/geo.js');
const { buildChunkMeshes, makeMaterials }=await import('../js/meshes.js');
const { furnitureInto, propFacing }=await import('../js/furniture.js');
const { lockerSite }=await import('../js/map-props/locker-site.js');
const { Terrain }=await import('../js/terrain.js');
const { chunkSpec }=await import('../js/chunkspec.js');
const { decode, MAX_ERR }=await import('../js/geomcodec.js');
const { makeWorkerState, handleMessage }=await import('../js/meshworker.js');
const root='data/regions/cz/';
const local=path=>readFileSync(new URL('../public/'+path,import.meta.url));
const pack=JSON.parse(local(root+'map-props.json'));
const manifest=JSON.parse(local(root+'manifest.json'));

test('OSM supplement fits CZ, includes all eight categories and never doubles a source',()=>{
  const keys=new Set(manifest.tiles.map(t=>t.tx+'_'+t.tz)), seen=new Set(), totals={};
  for (const [k,v] of Object.entries(pack.tiles)) {
    assert.ok(keys.has(k));
    const [tx,tz]=k.split('_').map(Number);
    const list=readMapProps(pack,tx,tz,0);
    assert.equal(list.length,JSON.parse(v).length);
    for(const f of list) {
      assert.ok(!seen.has(f.source),f.source);
      seen.add(f.source);
      const [x,z]=f.p[0];
      assert.equal(Math.floor(x/manifest.tile),tx);
      assert.equal(Math.floor(z/manifest.tile),tz);
      for (const field in f.meta) assert.ok(FIELDS.includes(field));
      totals[f.k]=(totals[f.k]??0)+1;
    }
  }
  assert.equal(pack.sources.length,7);
  assert.match(pack.credit,/OpenStreetMap.*ODbL/);
  assert.deepEqual(totals,{locker:5602,stand:3983,guidepost:12775,charger:1008,atm:1614,
    vending:3689,billboard:932,cabinet:1841});
});

test('bad rows and failed requests are isolated, directions use south-positive Z',async t=>{
  const direction=FIELDS.indexOf('direction');
  const data={tile:4800,tiles:{'0_0':JSON.stringify([null,[0,48000,0,'n1'],[99,0,0,'n2'],
    [0,5,0,'n3',direction],[1,0,0,'n4',FIELDS.length+direction]])},strings:['NW','90°']};
  const [a,b]=readMapProps(data,0,0,77);
  assert.equal(a._id,80);
  assert.equal(a.a,-135);
  assert.equal(b.a,90);
  assert.deepEqual(readMapProps({...data,tiles:{'0_0':'bad'}},0,0,0),[]);
  t.mock.method(globalThis,'fetch',async()=>{throw Error('offline')});
  assert.equal(await fetchMapProps('missing',4800),undefined);
});

test('door access, slope and a real facade constrain the parcel bank',()=>{
  const cell={roads:[{p:[[-15,3],[15,3]],t:'footway',w:2}],buildings:[
    {o:[[-10,-10],[10,-10],[10,0],[-10,0]],t:'retail',h:7}]};
  const site=lockerSite(5,220,.1,Math.PI,{},cell,{heightAt:x=>220+x*.025});
  assert.ok(site && site.z>.47 && Math.cos(site.h)>.99);
  assert.ok(site.foot<site.y-.08);
  assert.ok(!lockerSite(4,220,-4,0,{},cell));
  assert.ok(!lockerSite(0,220,0,0,{}, {roads:[{p:[[-15,0],[15,0]],w:7,d:1}]}));
  assert.ok(!lockerSite(0,220,0,0,{}, {},{heightAt:x=>220+x}));
  const plain=lockerSite(0,220,0,0,{},{});
  assert.ok(plain.w>2 && plain.pad);
  const path={roads:[{p:[[-8,1.74],[8,1.74]],t:'footway',w:2}]};
  assert.equal(lockerSite(0,220,0,0,{},path).pad,false);
  const pair={furniture:[{k:'locker',p:[[2.3,0]]}]};
  assert.equal(lockerSite(0,220,0,0,{},pair).w,2.14);
});

test('each model reaches furnitureInto, the chunk spec and the worker payload with identical geometry',async()=>{
  await prepareMapProps();
  assert.deepEqual(Object.keys(mapDraw).sort(),[...KINDS].sort());
  const terrain=new Terrain(4800,20);
  terrain.grids.set('0,0',new Int16Array(terrain.n*terrain.n).fill(2210));
  const mats=makeMaterials();
  Object.assign(mats,{terrain,facades:false,trees:false,ground:null,canopy:null,hidden:new Set()});
  const cell={buildings:[],trees:[],roads:[],rails:[],water:[],green:[],paved:[],signs:[],crossings:[],
    power:[],furniture:[],calming:[],barriers:[],venues:[],pools:[],brooks:[]};
  const city={tile:4800,chunkIndex:new Map([['0,0',cell]]),pois:[],waterways:[]};
  setStreetCity(city);
  const world={city,terrain,mats};
  for(const [i,k] of KINDS.entries()) {
    const f={k,_id:900+i,source:'n'+(100+i),_home:'0,0',p:[[15+12*i,60]]};
    cell.furniture.push(f);
    const values=[];
    const sink={at(){return this},tri(...v){values.push(...v)},quad(...v){values.push(...v)},
      triFacing(...v){values.push(...v)},mark(){return values.length},fixFrom(mark){assert.equal(mark,0)}};
    furnitureInto(sink,{...cell,furniture:[f]},'0,0',terrain,()=>[1,1,1],()=>.41,chunkKey);
    assert.ok(values.length>150 && values.every(Number.isFinite),k);
  }
  const main=buildChunkMeshes(city,0,0,mats,'full');
  const {spec,transfer}=chunkSpec(world,0,0,'full',{terrain:new Map(),canopy:new Map()});
  const copy=structuredClone(spec,{transfer});
  assert.deepEqual(copy.cells['0,0'].furniture.map(f=>f.k),KINDS);
  const {reply}=handleMessage(makeWorkerState(),{t:'build',id:1,spec:copy});
  assert.equal(reply.t,'done',reply.error);
  const remote=decode(reply.payload,{...mats,codecMats:{}});
  function meshes(group) {
    const nodes=[];
    group.updateMatrixWorld(true);
    group.traverse(o=>{if(o.geometry) nodes.push(o);});
    return nodes;
  }
  const a=meshes(main), b=meshes(remote);
  assert.deepEqual(a.map(o=>o.name),b.map(o=>o.name));
  let worst=0, count=0;
  for (const [i,m] of a.entries()) {
    const p=m.geometry.attributes.position, q=b[i].geometry.attributes.position;
    const x=m.position.clone(), y=b[i].position.clone();
    assert.equal(p.count,q.count);
    assert.equal(m.material,b[i].material);
    for (let j=0;j<p.count;j++) {
      x.fromBufferAttribute(p,j).applyMatrix4(m.matrixWorld);
      y.fromBufferAttribute(q,j).applyMatrix4(b[i].matrixWorld);
      worst=Math.max(worst,x.distanceTo(y));
    }
    count+=p.count;
  }
  assert.ok(count>3000 && worst<MAX_ERR,JSON.stringify({count,worst}));
});

test('late pack, slim, deep release and reload preserve CZ furniture and all original IDs',async t=>{
  const real=manifest.tiles.find(t=>t.tx===0 && t.tz===-1);
  const fixture={...manifest,tiles:[real]};
  let resolvePack,requests=0;
  const late=new Promise(resolve=>{resolvePack=resolve});
  t.mock.method(globalThis,'fetch',async url=>{
    if (url.endsWith('manifest.json')) return Response.json(fixture);
    if (url.endsWith('map-props.json')) {requests++;return late;}
    return new Response(local(url));
  });
  const city=await loadCity(root+'manifest.json');
  let changed,loads=0;
  city.onMapProps(keys=>{changed=keys});
  city.onTileLoaded(()=>{loads++});
  city.onTileReleased(()=>{});
  const tile=city.tileAt(0,-1);
  const load=()=>city.ensureTiles(1500,-1200);
  const far=async()=>{
    await city.ensureTiles(1e7,1e7);
    while(city.releasing) await new Promise(resolve=>setImmediate(resolve));
  };
  await load();
  const original=()=>Object.fromEntries(Object.entries({...tile.res,...tile.heavy})
    .map(([k,list])=>[k,list.filter(f=>!f.source).map(f=>f._id)]));
  const initial=original();
  const added=()=>tile.res.furniture.filter(f=>f.source);
  assert.equal(added().length,0);
  resolvePack(Response.json(pack));
  await city.mapPropsReady;
  assert.equal(loads,1);
  const first=added();
  assert.equal(first.length,JSON.parse(pack.tiles['0_-1']).length);
  assert.ok(first.some(f=>f.k==='locker'));
  assert.ok(first.every(f=>changed.has(f._home)));
  assert.deepEqual(original(),initial);
  const ids=new Set(Object.values(initial).flat());
  for(const f of first) {assert.ok(!ids.has(f._id));ids.add(f._id);}
  await far();
  assert.equal(tile.state,3);
  await load();
  assert.deepEqual(added(),first);
  await far();await far();
  assert.equal(tile.state,0);
  assert.ok(!city.chunkIndex.size);
  await load();
  assert.deepEqual(original(),initial);
  assert.deepEqual(added(),first);
  assert.notEqual(added()[0],first[0]);
  for(const f of added()) {
    const c=city.chunkIndex.get(f._home);
    assert.equal(c.furniture.filter(a=>a._id===f._id).length,1);
    assert.ok(Number.isFinite(propFacing(c,f)));
  }
  assert.equal(requests,1);
});
