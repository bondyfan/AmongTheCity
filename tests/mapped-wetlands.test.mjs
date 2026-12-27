import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { polygons } from '../scripts/survey-wetlands.mjs';
import { decodeMap } from '../js/mapcodec.js';
import { heightsFromBytes } from '../js/mapgrid.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { Terrain }=await import('../js/terrain.js');
const { pointInPolygon }=await import('../js/geo.js');
const { makeWaterMaterial }=await import('../js/water/inland.js');
const { Wetlands }=await import('../js/water/wetlands.js');
const { MappedWetlands,MarshAtlas }=await import('../js/water/mapped-wetlands.js');
const { marshBlock }=await import('../js/water/marsh-ground.js');
const { marshSites }=await import('../js/water/marsh-plants.js');
const { Waters }=await import('../js/boating/waters.js');
const { ShoeSurface }=await import('../js/footsteps/surface.js');
const { packVertices }=await import('../js/webgpu/geometry.js');

const read=k=>readFileSync(new URL('../public/data/regions/cz/'+k,import.meta.url));
const pack=k=>JSON.parse(read('wetlands/'+k+'.json'));
const rect=(a,b,c,d)=>[[a,b],[c,b],[c,d],[a,d]];
const area={id:'w1',t:'marsh',o:rect(-70,-70,160,160)};
const drain=gen=>{let s;do s=gen.next();while(!s.done);return s.value;};
const flat={ready:()=>true,tile:4800,heightAt:()=>210};
function mock(cell={},terrain=flat) {
  const built=new Map(),city={tile:4800,chunkIndex:new Map()};
  for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++) {
    const k=i+','+j;
    city.chunkIndex.set(k,{water:[],roads:[],paved:[],...cell});
    built.set(k,new T.Group());
  }
  return {city,terrain,built,mats:{water:makeWaterMaterial()}};
}
const block=(f=area,w=mock(),x=0,z=0,cold=false)=>drain(marshBlock(w,[f],x,z,cold,null));

test('OSM fragments join by node ID with reversed members, multiple outers and intact holes',()=>{
  const points=[...rect(0,0,9,9),...rect(20,20,30,30),...rect(21,21,24,24)];
  const nodes=new Map(points.entries());
  const ways=new Map([[1,[0,1,2]],[2,[0,3,2]],[3,[4,5,6,7,4]],[4,[8,9,10,11,8]]]);
  const members=[{ref:1},{ref:2},{ref:3},{ref:4,role:'inner'}];
  const p=polygons(members,ways,nodes);
  assert.equal(p.length,2);
  assert.equal(p[0].i.length,0);
  assert.equal(p[1].i.length,1);
  nodes.delete(11);
  assert.equal(polygons(members,ways,nodes),null);
  ways.delete(2);
  assert.equal(polygons(members.slice(0,3),ways,nodes),null);
});

test('each mapped polygon has a single owner and all tile references resolve',()=>{
  const index=pack('index');
  const ids=new Set(),owners=new Set(Object.values(index.tiles).flat());
  let holes=0;
  for(const key of owners) {
    const data=pack(key);
    assert.match(data.credit,/OpenStreetMap.*ODbL/);
    for(const f of data.areas) {
      assert.ok(!ids.has(f.id));
      ids.add(f.id);
      holes+=f.i?.length??0;
      for(const [x,z] of f.o) {
        const name=Math.floor(x/index.tile)+'_'+Math.floor(z/index.tile);
        assert.ok(!index.tiles[name] || index.tiles[name].includes(key));
      }
    }
  }
  assert.equal(ids.size,index.counts.polygons);
  assert.equal(holes,index.counts.holes);
  assert.ok(ids.has('w1343347512') && holes>100);
});

test('wet meadow, bog, woodland and hillside retain less standing water than a marsh',()=>{
  const count=b=>b?.depth.filter(d=>d>.025).length??0;
  const wet=t=>count(block({...area,t}));
  const n=wet('marsh');
  assert.ok(n>120 && n<940,n);
  assert.ok(wet('wet_meadow')<n*.4 && wet('bog')<n*.5);
  assert.ok(count(block(area,mock({green:[{o:area.o,t:'wood'}]})))<n*.6);
  assert.equal(count(block(area,mock({},{...flat,heightAt:x=>210+x*.09}))),0);
});

test('open water, paths, bridges, paved areas, pools, buildings, brooks and interior holes stay clear',()=>{
  const f={...area,i:[rect(6,7,15,16)]};
  assert.equal(block(f).at(10,11),null);
  for(const field of ['paved','water','buildings','pools']) {
    const b=block(area,mock({[field]:[{o:rect(6,7,15,16)}]}));
    assert.equal(b.at(10,11),null);
    assert.ok(b.at(25,25));
  }
  for(const field of ['brooks','rails','roads']) {
    const b=block(area,mock({[field]:[{p:[[10,-50],[10,70]],br:field==='roads',w:2}]}));
    assert.equal(b.at(11,15),null);
  }
  assert.equal(block(area,mock({water:[area]})),null);
});

test('the same soil and water triangles span two neighbour blocks, including the tile boundary',()=>{
  const north=block(area,mock(),0,-30),south=block();
  for(let i=0;i<31;i++) for(const key of ['height','depth','growth']) assert.equal(north[key][930+i],south[key][i]);
  const bed=south.group.children[0].geometry,water=south.group.children[1].geometry;
  const vertices=packVertices(water.attributes);
  let samples=0;
  for(let k=0;k<water.index.count;k+=3) {
    const tri=water.index.array.subarray(k,k+3);
    const mean=f=>(f(tri[0])+f(tri[1])+f(tri[2]))/3;
    const x=mean(i=>vertices[i*12]),z=mean(i=>vertices[i*12+2]);
    const q=south.at(x,z);
    assert.ok(Math.abs(mean(i=>bed.attributes.position.getY(i))-q.y)<1e-5);
    if(q.depth<.002) continue;
    assert.ok(Math.abs(mean(i=>vertices[12*i+1])-q.water)<.00002);
    assert.ok(Math.abs(mean(i=>vertices[12*i+8])*9.6-q.depth)<1e-5);
    assert.equal(mean(i=>vertices[12*i+9]),-1);
    samples++;
  }
  assert.ok(samples>50);
  assert.deepEqual(block(area,mock(),0,0,true).depth,south.depth);
});

test('Bohdanec marsh on real ATC terrain has floating plants, wading sounds and a dry return',()=>{
  const terrain=new Terrain(),name='-2_-2';
  terrain.grids.set('-2,-2',heightsFromBytes(gunzipSync(read('terrain/'+name+'.atg')),241));
  const map=decodeMap(gunzipSync(read('tiles/'+name+'.atc')));
  const f=pack('-1_-1').areas.find(f=>f.id==='w1343347512');
  const x=-6645.57,z=-7275.70;
  assert.ok(pointInPolygon(x,z,f.o));
  const world=mock({},terrain);
  world.city.waterways=map.waterways;
  for(let i=-57;i<=-54;i++) for(let j=-63;j<=-60;j++) world.city.chunkIndex.set(i+','+j,map);
  const b=block(f,world,-6660,-7290);
  const q=b.at(x,z);
  assert.ok(q.depth>.07 && q.depth<.25);
  world.mappedWetlands=b;
  const waters=new Waters(world,null);
  assert.equal(waters.at(x,z),null);
  assert.equal(waters.entry(x,z,q.y),null);
  assert.equal(new ShoeSurface().at(world,{y:q.y},{x,z},{snow:0},false,0),'water');
  const plants=[];
  drain(marshSites(plants,b,[b],x,z,'ultra',true,false));
  for(const kind of ['reed','cattail','sedge','duckweed','pad']) assert.ok(plants.some(p=>p.kind===kind),kind);
  for(const p of plants) if(p.kind==='pad'||p.kind==='duckweed') {
    const pt=b.at(p.x,p.z);
    assert.ok(pt.depth>.009 && p.y===pt.water);
  }
  assert.ok(b.depth.some(d=>d<-.02));
});

test('cross-tile loads retain a single owner and drop late responses on teleport',async()=>{
  const paths=[];
  let resolve;
  const atlas=new MarshAtlas(async path=>{
    const key=path.split('/').pop();
    paths.push(key);
    return {ok:true,json:async()=>key==='index.json'?{tile:4800,tiles:{'0_0':['a'],'-1_0':['a'],'3_0':['b']}}:
      key==='a.json'?{areas:[area]}:new Promise(done=>{resolve=done;})};
  });
  atlas.ensure(1,1);
  await atlas.packs.get('index').pending;
  atlas.ensure(1,1);
  await atlas.packs.get('a').pending;
  atlas.ensure(-1,1);
  assert.deepEqual(paths,['index.json','a.json']);
  assert.equal(atlas.candidates(0,0,80)[0].t,'marsh');
  atlas.ensure(15000,24);
  await Promise.resolve();
  const b=atlas.packs.get('b');
  assert.ok(!atlas.packs.has('a'));
  atlas.ensure(0,0);
  resolve({areas:[area]});
  await b.pending;
  assert.ok(!atlas.packs.has('b') && b.abort.signal.aborted);
  atlas.dispose();
  assert.equal(atlas.packs.size,0);
});

test('quality changes, late decks, worker swaps and eviction keep mesh and contact together',async()=>{
  const world=mock(),scene=new T.Scene(),eye=new T.Vector3(14,212,15);
  const atlas=new MarshAtlas(async path=>({ok:true,json:async()=>path.endsWith('index.json')?
    {tile:4800,tiles:{'0_0':['a']}}:{areas:[area]}}));
  atlas.ensure(1,1);
  await atlas.packs.get('index').pending;
  atlas.ensure(1,1);
  await atlas.packs.get('a').pending;
  const layer=new Wetlands(scene,world,'cz'),stream=new MappedWetlands(scene,world,atlas);
  layer.marsh=stream;
  let time=0;
  function refresh(preset,weather={},grass=true) {
    time+=500;
    for(let i=0;i<1800;i++) {
      layer.update(eye,{preset,grass},weather,time+=16);
      if(!stream.current && !stream.queue.length && !layer.job && time>layer.check-18) return;
    }
    assert.fail('ring did not settle');
  }
  refresh('low',{},false);
  const soil=stream.block(14,15),before=stream.at(14,15);
  assert.ok(soil && before);
  const bareIndex=soil.group.children[0].geometry.index.count;
  let disposed=0;
  soil.group.children[0].geometry.addEventListener('dispose',()=>disposed++);
  refresh('ultra');
  assert.equal(disposed,1);
  assert.ok(stream.block(14,15).group.children[0].geometry.index.count>bareIndex);
  assert.deepEqual(stream.at(14,15),before);
  assert.equal(new Set(scene.children).size,scene.children.length);
  const wet=stream.block(14,15).depth.findIndex(d=>d>.055);
  assert.ok(wet>=0);
  const x=wet%31,z=Math.floor(wet/31),q=stream.at(x,z);
  assert.ok(stream.speed(x,z,q.y)<.9 && stream.speed(x,z,q.y+1)===1);
  assert.ok(layer.pools.get('duckweed').count>0);
  refresh('medium',{bare:true});
  assert.equal(layer.pools.get('duckweed').count,0);
  assert.deepEqual(stream.at(14,15),before);
  const deck={box:[10,10,19,19],rec:{o:rect(10,10,19,19),bank:[13,19]}};
  world.piers={live:new Map([[1,{deck}]])};
  refresh('high');
  assert.equal(stream.at(14,15),null);
  assert.ok(stream.at(25,27));
  world.piers.live.clear();
  world.built.set('0,0',new T.Group());
  refresh('high');
  assert.deepEqual(stream.at(14,15),before);
  eye.x=20000;
  refresh('medium');
  assert.ok(!world.mappedWetlands && !scene.children.length);
  assert.equal(atlas.packs.size,1);
  layer.dispose();
  assert.equal(atlas.packs.size,0);
});
