import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { Scene,Vector3 }=await import('three');
const { buildChunkMeshes,makeMaterials }=await import('../js/meshes.js');
const { encode,decode }=await import('../js/geomcodec.js');
const { GardenStream }=await import('../js/garden-stream.js');
const { CityWorld }=await import('../js/city.js');
const { driveStep,kindOf }=await import('../js/vehicles.js');
const { WorldRepairs,UNUSED_MS,EMPTY_MS }=await import('../js/world-repairs.js');
const { rattleSamples }=await import('../js/metal-rattle.js');
const { loadCity }=await import('../js/geo.js');

async function fixture(t,{barriers,roads=[],furniture=[]},keys=['0,0']) {
  const tile={roads,barriers,furniture,trees:[],rails:[],buildings:[],green:[],paved:[],water:[],pois:[]};
  const get=globalThis.fetch;
  globalThis.fetch=async()=>({ok:true,json:async()=>tile});
  let city;
  try { city=await loadCity('local-fixture'); }
  finally { globalThis.fetch=get; }
  const mats=makeMaterials(), clock={now:100};
  const terrain={res:20,missed:false,ready:()=>true,heightAt:()=>0};
  Object.assign(mats,{facades:false,lamps:false,ortho:null,terrain});
  const world={city,scene:new Scene(),built:new Map(),terrain,repairs:new WorldRepairs(()=>clock.now),
    trunksNear:CityWorld.prototype.trunksNear, heightAt:()=>0,surfaceY:()=>({y:0,road:true}),
    collide:(p,r,o)=>world.gardens.contacts.collide(p,r,o)};
  const stream=world.gardens=new GardenStream(world,'cz'), fences=stream.fences;
  const sounds=[];
  fences.metal.sound=(...args)=>sounds.push(args);
  function build(key) {
    const group=buildChunkMeshes(city,...key.split(',').map(Number),mats);
    assert.ok(group,key);
    const copy=decode(encode(group,mats),mats);
    world.built.get(key)?.removeFromParent();
    world.built.set(key,copy);
    world.scene.add(copy);
    return copy;
  }
  for (const key of keys) build(key);
  const at=(x,z,dt=0)=>stream.step({x,z},dt);
  const solid=(x,z,r=.15,y=0)=>world.collide({x,z},r,{y});
  at(60,40);
  t.after(()=>stream.dispose());
  return {world,stream,fences,sounds,clock,build,at,solid};
}

const line=(panel='bars')=>({barriers:[{k:'fence',panel,p:[[6,40],[114,40]]}]});
function carAt(x,z,speed,heading=Math.PI) {
  const {len,wid}=kindOf('fabia');
  return {kind:'fabia',len,wid,x,z,y:0,heading,speed,steer:0,_lat:0,
    yaw:0,offroad:0,mesh:{userData:{}}};
}
function drive(world,car,n) {
  const report=[];
  for (let i=0;i<n;i++) {
    driveStep(car,{gas:0,steer:0,brake:false},1/60,world,null);
    world.gardens.fences.step(1/60,car);
    if (car.impactV) report.push([car.impactWith,car.speed,car.impactV]);
  }
  return report;
}

test('the Pardubice hospital perimeter follows the decoded map across cells and leaves the entrances clear',async t=>{
  const data=decodeMap(gunzipSync(readFileSync(new URL('../public/data/regions/cz/tiles/0_0.atc',import.meta.url))));
  const barriers=data.barriers.filter(f=>f.k==='fence' && f.p.at(-1)[0]!==f.p[0][0] &&
    [[2370.6,431.3],[2441.7,263]].some(([x,z])=>f.p[0][0]===x && f.p[0][1]===z));
  assert.equal(barriers.length,2);
  const furniture=data.furniture.filter(f=>f.k.includes('gate') && f.p[0]>2070 && f.p[0]<2470 && f.p[1]>75 && f.p[1]<520);
  const roads=data.roads.filter(r=>r.p.some(([x,z])=>x>2080&&x<2470&&z>75&&z<520));
  const {at,solid,fences}=await fixture(t,{barriers,roads,furniture},['17,0','18,0','19,0','20,1','20,2','20,3','18,4','19,4','20,4','19,2']);
  for (const [x,z] of [[2148.1,101.6],[2253.1,99.6],[2312,99.7],[2337.1,99.7],[2356.7,99.6],
    [2424.3,236.2],[2430.7,253.1],[2460.8,367],[2234.7,484.2],[2310.6,491.7],[2405.2,501],
    [2366.75,290.7],[2365.85,286]]) {
    at(x,z);
    assert.equal(solid(x,z,1.35),false,'gate or exit at '+[x,z]);
  }
  for (const [x,z] of [[2218,101.8],[2279.9,99.63],[2280,99.63],[2292,99.64],[2346,99.67],
    [2452.16,320],[2464.65,388],[2256,484.2]]) {
    at(x,z);
    assert.ok(solid(x,z),'perimeter at '+[x,z]);
    assert.ok(!solid(x,z,.2,3));
    assert.ok(!solid(x,z,.2,-4));
  }
  at(2292,99.64);
  const parts=[...fences.active.values()].flatMap(l=>l.parts);
  assert.ok(parts.every(p=>p.kind==='iron'));
  assert.equal(new Set(parts.map(p=>[p.a.x,p.a.z,p.b.x,p.b.z].join())).size,parts.length);
  for (let x=2263;x<2308;x+=.19) assert.ok(solid(x,99.64,.09),'continuous at '+x);
});

test('one contact at shared joints, no wood or guard rail changes, no seals across roads or existing gaps',async t=>{
  const barriers=['bars','wire','boards','pickets'].map((panel,j)=>({k:'fence',panel,p:[[10,10+j*10],[110,10+j*10]]}));
  barriers.push({k:'guard',p:[[10,50],[110,50]]},{k:'wall',p:[[10,60],[110,60]]},
    {k:'fence',panel:'bars',p:[[6,70],[54,70]]},{k:'fence',panel:'bars',p:[[60,70],[114,70]]});
  const roads=[{t:'service',w:3.6,d:1,p:[[36,6],[36,25]]},{t:'service',br:1,w:4,d:1,p:[[76,5],[76,24]]}];
  const {world,solid}=await fixture(t,{barriers,roads,furniture:[{p:[94,10],k:'gate'}]});
  assert.equal(world.trunksNear(20,10,.1,0,[]),1);
  for (const z of [10,20]) {
    assert.ok(solid(20,z) && solid(76,z));
    assert.equal(solid(36,z,1.4),false);
  }
  for (const z of [30,40,50,60]) assert.equal(solid(23,z),false);
  assert.ok(!solid(57,70,1.4) && !solid(94,10,1.4));
  assert.ok(solid(94,20) && solid(90,10));
  const car=carAt(36,4,16);
  assert.deepEqual(drive(world,car,85),[]);
  assert.ok(car.z>24);
});

test('a slow impact blocks the car, flexes once and restores exactly the original triangles',async t=>{
  const {world,solid,fences,sounds}=await fixture(t,line());
  const car=carAt(60,37,2.4);
  const impacts=drive(world,car,22);
  assert.ok(impacts.length>0 && Math.abs(car.speed)<1 && car.z<38);
  assert.equal(impacts[0][0],'fence');
  assert.ok(car.damage>0 && car.damage<.01);
  assert.ok(solid(60,40) && !fences.damaged.size);
  assert.equal(sounds.length,1);
  assert.equal(sounds[0][5],false);
  const [p,f]=[...fences.metal.moving][0];
  assert.ok(Math.abs(f.angle)>0);
  assert.ok(f.mesh.geometry.attributes.surf && f.mesh.geometry.attributes.uv);
  const {mesh,start,end}=p.spans[0];
  drive(world,car,60);
  assert.equal(fences.metal.moving.size,0);
  assert.ok(mesh.geometry.index.array.slice(start,end).every((v,i)=>v===start+i));
  assert.equal(sounds.length,1);
});

test('hard impact costs velocity, tips only the struck spans and survives re-stream until timed repair',async t=>{
  const {world,solid,fences,sounds,at,build,clock}=await fixture(t,line());
  const car=carAt(60,36,19);
  const impacts=drive(world,car,38);
  assert.ok(impacts.some(([type,v])=>type==='fence' && v<18.9 && v>9));
  assert.ok(car.z>45 && car.damage>0);
  assert.equal(sounds.length,1);
  assert.equal(sounds[0][5],true);
  assert.equal(fences.metal.moving.size,2);
  for (const [p,f] of fences.metal.moving) {
    assert.ok(p.broken && f.angle>1.3);
    const top=new Vector3(0,1,0).applyQuaternion(f.mesh.quaternion);
    assert.ok(top.z>.95 && top.y>0);
  }
  assert.ok(!solid(60,40,1.3) && solid(57,40) && solid(63,40));
  at(860,860);
  assert.equal(fences.active.size+fences.metal.joints.size+fences.metal.moving.size,0);
  at(60,40);
  assert.ok(!solid(60,40) && solid(57,40));
  const next=build('0,0');
  at(60,40);
  assert.ok(!solid(60,40) && solid(57,40));
  clock.now+=UNUSED_MS+1;
  world.repairs.tick(car);
  assert.ok(solid(60,40) && !fences.damaged.size);
  assert.equal(world.trunksNear(60,40,.1,0,[]),1);
  const ix=next.children.find(m=>m.userData.metal).geometry.index;
  assert.ok(ix.array.every((v,i)=>i===v));
});

test('reversing, sideways glances, height, empty-area repair and a remote cut during flex',async t=>{
  const {fences,world,at,solid,clock,sounds}=await fixture(t,line('wire'));
  const car=carAt(60,42,-16);
  for (const change of [{speed:20},{heading:Math.PI/2},{air:true},{y:4}])
    assert.equal(fences.strike({...car,...change},1.4,1.9),undefined);
  assert.equal(sounds.length,0);
  const hit=fences.strike(car,1.4,1.9);
  assert.ok(hit.rattle && car.speed> -16 && car.speed<0);
  at(60,42,.06);
  for (const f of fences.metal.moving.values()) assert.ok(new Vector3(0,1,0).applyQuaternion(f.mesh.quaternion).z<0);
  at(2060,42);
  world.repairs.tick({x:2060,z:42});
  clock.now+=EMPTY_MS+1;
  world.repairs.tick({x:2060,z:42});
  at(60,42);
  assert.ok(solid(60,40));
  const tap=carAt(60,38,1.5);
  for (let k=0;k<8;k++) fences.strike(tap,1.4,1.9);
  assert.equal(sounds.length,2);
  const [id]=fences.active.keys();
  assert.ok(world.repairs.set('fence',id+'/0/5900/4000',{x:59,z:40},[0,0]));
  at(60,40,.8);
  assert.ok(!solid(59,40) && solid(61,40));
});

test('wire and bar rattles have bounded peaks, a decaying tail and a longer fracture',()=>{
  const clips=[];
  for (const wire of [true,false]) for (const broken of [true,false]) {
    const samples=rattleSamples(48000,wire,broken);
    assert.ok(samples.every(x=>Number.isFinite(x) && Math.abs(x)<1));
    assert.equal(samples.length,Math.ceil(48000*(broken ? .81 : .43)));
    const rms=a=>Math.sqrt(a.reduce((s,v)=>s+v*v,0)/a.length);
    assert.ok(rms(samples.slice(0,2500))>.06 && rms(samples.slice(-1600))<.035);
    clips.push(samples);
  }
  assert.notDeepEqual(clips[0].slice(0,200),clips[2].slice(0,200));
});
