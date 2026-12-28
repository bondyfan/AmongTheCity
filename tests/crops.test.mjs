import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { Survey, parcels, raster, slotKey, indexParcel, surveyUrl } from '../js/webgpu/crops/survey.js';
import { phenology, seasonTable, TYPES } from '../js/webgpu/crops/calendar.js';
import { model } from '../js/webgpu/crops/plants.js';
import { sampleClimate } from '../js/climate.js';
import { REGIONS } from '../js/regions.js';
import { Tracks } from '../js/webgpu/crops/tracks.js';
import { publishWheels } from '../js/offroad-contact.js';
register(new URL('./three-alias.mjs',import.meta.url));
const {roots,Stands}=await import('../js/webgpu/crops/stands.js');
const {CropAtlas,COARSE}=await import('../js/webgpu/crops/atlas.js');
const source=new URL('../public/'+surveyUrl('',REGIONS.cz),import.meta.url);
const data=name=>readFileSync(new URL(name,source));
const tile=name=>parcels(gunzipSync(data(name+'.bin')));

test('the national index contains only decodable LPIS packs and its crop totals match the survey',()=>{
  const index=JSON.parse(data('index.json'));
  let count=0;
  assert.equal(index.records,411246);
  const totals=Array(TYPES).fill(0);
  for(const [x,z] of index.tiles){
    for(const p of tile(x+'_'+z)){
      assert(p.o.length>=3&&p.x1>=9600*x&&p.z1>=9600*z&&p.x0<(x+1)*9600&&p.z0<(z+1)*9600);
      if(Math.floor(p.x0/9600)===x && Math.floor(p.z0/9600)===z) {
        totals[(p.value&255)>>3]++;
        count++;
      }
    }
  }
  assert.equal(count,283087);
  for(const [k,v] of Object.entries(index.counts))assert.equal(totals[k],v);
});

test('Mikulovice, distinct crop polygons in the same game tile',()=>{
  const plots=[...tile('0_0')];
  for(const [x,z,kind] of [[2380,5710,4],[2280,5420,6],[2100,5110,8],[2380,5150,1],[1610,4200,10]]){
    const g=new Uint32Array(4);
    assert(raster(g,2,.5,x,z,plots));
    assert.equal((g[0]&255)>>3,kind);
  }
  assert.throws(()=>[...parcels(new Uint8Array(5))]);
});

test('a cold start streams the local compressed tile from the live Czech map directory',async t=>{
  const seen=[];
  t.mock.method(globalThis,'fetch',async path=>{
    seen.push(path);
    return new Response(readFileSync(new URL('../public/'+path,import.meta.url)));
  });
  const survey=new Survey(),eye={x:4800,z:4800};
  survey.update(eye);
  await survey.pending;
  for(let n=0;n<100&&!survey.revision;n++){
    survey.update(eye);
    await new Promise(resolve=>setTimeout(resolve,3));
  }
  assert.deepEqual(seen,['data/regions/cz/crops-2026/index.json','data/regions/cz/crops-2026/0_0.bin']);
  assert(survey.at(2380,5150).some(p=>((p.value&255)>>3)===1));
  survey.update({x:-500000,z:-500000});
  assert.equal(survey.tiles.size,0);
  survey.dispose();
});

test('forced and automatic seasons use the shared weather date, including spring barley and winter wheat',()=>{
  const sample=(season,weather='clear')=>sampleClimate(Date.UTC(2026,6,6),REGIONS.cz,{season,weather}).cropDay;
  assert.equal(sample('summer'),196);
  assert(phenology(4,sample('spring')).head>0);
  assert(phenology(1,sample('summer')).dry>.5);
  assert.equal(phenology(6,sample('winter')).height,0);
  assert(phenology(6,sample('summer')).height>1.8);
  assert(phenology(6,sample('autumn')).dry>.8);
  assert.equal(phenology(2,25).height,0);
  assert(phenology(1,25).height<.15&&phenology(1,25).height>0);
  assert(phenology(1,229).stubble);
  assert.equal(phenology(1,265).height,0);
  assert(phenology(1,165).wild>.8);
  assert.equal(phenology(1,232).wild,0);
  assert.equal(sample('summer','snow'),sample('winter'));
  for(let day=1;day<=365;day++)assert(seasonTable(day).every(Number.isFinite));
});

test('crop masks preserve internal holes, negative coordinates, roads, orchards and houses',()=>{
  const square=(a,b)=>[[a,a],[b,a],[b,b],[a,b]];
  const plots=[{o:square(-70,1),i:[square(-19,-11)],x0:-70,z0:-70,x1:1,z1:1,value:31}];
  const a=new Uint32Array(120*120);
  raster(a,120,.5,-60,-60,plots,{roads:[{p:[[-60,-30],[0,-30]],w:5}],
    buildings:[{o:square(-55,-49)}],green:[{o:square(-43,-40),t:'orchard'}]});
  const read=(x,z)=>a[(60+x)*2+(60+z)*240];
  assert.equal(read(-8,-8),31);
  for(const v of [-12,-51,-41,-30])assert.equal(read(v,v),0);
  assert.notEqual(slotKey(-1,0),slotKey(15,0));
  const map=new Map();indexParcel(map,plots[0]);assert.equal(map.size,4);
});

test('real wheel contact connects frames while airborne wheels and teleports leave no line',()=>{
  const t=new Tracks(),vehicle={x:1,z:1,y:0,heading:0},slots=new Map();
  function move(x,air=false){
    vehicle.x=x;vehicle.air=air;
    publishWheels(vehicle,{wheels:[{x,z:1,grounded:true}]});
    t.update(vehicle,()=>1,(slot,words)=>slots.set(slot,words));
  }
  move(1);move(4);
  const at=x=>new Uint8Array(slots.get(0).buffer,4)[5*60+x*5];
  assert(at(2)>150);
  move(7,true);move(9);
  assert.equal(at(6),0);
  move(18);assert.equal(at(11),0);
});

test('all plant templates have finite positions and valid triangles, and patches are reproducible',()=>{
  for(const name of ['grain','barley','sun','poppy','wild','rape','maize','pulses','beet','straw','shoots']){
    for(const near of [true,false]){
      const m=model(name,near);
      assert(m.vertices.every(Number.isFinite));
      assert(m.triangles.every(i=>i>=0 && i<m.vertices.length/10));
      assert.equal(m.triangles.length%3,0);
    }
  }
  const atlas={read:x=>x< -2?0x365208:0,table:seasonTable(166)};
  const patch=()=>roots(-1,0,0,atlas,{heightAt:()=>3});
  const a=patch();assert.deepEqual(a,patch());
  assert(a[0][1].length>300);
  for(let j=0;j<a[0][1].length;j+=8)assert(a[0][1][j]< -2);
});

test('template index and vertex buffers are four-byte aligned, including odd triangle counts',()=>{
  const old=globalThis.GPUBufferUsage;
  const device={
    createBuffer({size}){
      assert.equal(size%4,0);
      return {getMappedRange:()=>new ArrayBuffer(size),unmap(){}};
    },
    createPipelineLayout(){},createRenderPipeline(){}
  };
  try{
    globalThis.GPUBufferUsage={VERTEX:1,INDEX:2,COPY_DST:4};
    const stands=new Stands();
    stands.init({device},'rgba16float');
    assert(stands.batches.get('maize0').n>stands.batches.get('maize1').n);
  }finally{if(old)globalThis.GPUBufferUsage=old;else delete globalThis.GPUBufferUsage;}
});

test('aerial grid packs adjacent headings and sowing variants without the near-only random seed',()=>{
  const strip=(a,b,value)=>({o:[[a,0],[b,0],[b,5],[a,5]],x0:a,x1:b,z0:0,z1:5,value});
  const plots=[strip(0,5,0xa12f0e),strip(5,10,0x85e821)];
  const pixels=new Uint16Array(COARSE*COARSE);
  assert(raster(pixels,COARSE,240/COARSE,0,0,plots));
  assert.equal(new Uint32Array(pixels.buffer)[0],0xe8212f0e);
  assert.equal(pixels[2],0);
});

test('a stationary view reuses uploads after streaming and refreshes on camera or parcel changes',async()=>{
  const {Matrix4}=await import('three');
  let visits=0;
  const stands=new Stands(),projection=new Matrix4();
  const frame={camera:{position:{x:1,y:1,z:1}},world:{terrain:{ready(){visits++;return false;}}},settings:{preset:'medium'}};
  const renderer={draws:{projection}};
  const atlas={day:180,version:4,prepare:()=>true,near:[{i:0,j:0,live:true}]};
  const tick=()=>stands.update(renderer,frame,atlas);
  tick();
  assert(visits>0);
  // An incomplete view must keep trying until the height map arrives.
  visits=0;stands.count=5;
  tick();
  assert(visits>0);
  visits=0;stands.count=5;stands.version=atlas.version;
  tick();
  assert.equal(visits,0);
  assert.equal(stands.count,5);
  projection.elements[12]=1.25;
  tick();
  assert(visits>0);
  visits=0;stands.count=5;stands.version=atlas.version;
  atlas.version++;
  tick();
  assert(visits>0);
});

test('stationary plots stop uploading, invalidate on new roads and never reappear after a jump',()=>{
  const writes=[];
  const old=globalThis.GPUBufferUsage;
  globalThis.GPUBufferUsage={STORAGE:1,COPY_DST:2};
  let atlas;
  try{
    atlas=new CropAtlas({createBuffer:()=>({}),queue:{writeBuffer:(b,start,data)=>writes.push([start,data.length])}});
  } finally {if(old)globalThis.GPUBufferUsage=old;else delete globalThis.GPUBufferUsage;}
  const plot={o:[[-60,-60],[60,-60],[60,60],[-60,60]],x0:-60,x1:60,z0:-60,z1:60,value:8};
  atlas.survey={at:(x,z)=>Math.abs(x)<=60&&Math.abs(z)<=60?[plot]:null,update(){},revision:1};
  const cell={roads:[],buildings:[],paved:[],green:[],water:[]};
  const world={terrain:{heightAt:()=>0},city:{chunkIndex:new Map([['0,0',cell]])}};
  const eye={x:3,z:3,y:1.75};
  const f={world,camera:{position:eye},settings:{grass:true},climate:{cropDay:190,snow:0}};
  const tick=()=>atlas.prepare(f,[5,25]);
  for(let n=0;n<10;n++)tick();
  assert.equal(atlas.read(3,3),8);
  assert.equal(atlas.read(-3,-3),8);
  writes.length=0;
  tick();
  assert.deepEqual(writes,[]);
  // Late detail outside the planted area cannot invalidate the whole tile.
  const version=atlas.version;
  cell.roads.push({p:[[85,85],[90,90]],w:4});
  tick();
  assert.equal(atlas.version,version);
  assert.deepEqual(writes,[]);
  cell.roads.push({p:[[0,3],[30,3]],w:4});
  tick();
  assert.equal(atlas.read(3,3),0);
  assert.equal(atlas.read(3,15),8);
  f.settings={preset:'low',grass:false};
  assert(atlas.prepare(f,[0,12,52]));
  assert.deepEqual([...atlas.header.slice(1)],[0,12,52]);
  f.settings={preset:'custom',customBase:'low',grass:false};
  assert(!atlas.prepare(f,[0,12,52]));
  f.settings={preset:'medium',grass:true};
  atlas.prepare(f,[2.95,19,78]);
  writes.length=0;
  assert(atlas.prepare(f,[2.95,19,78]));
  assert.deepEqual(writes,[]);
  f.climate.snow=.99;assert(!tick());
  eye.x=2403;assert.equal(atlas.read(eye.x,3),0);
  for(let n=0;n<10;n++)tick();
  assert.equal(atlas.read(3,15),0);
});
