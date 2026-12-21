import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
register(new URL('./three-alias.mjs',import.meta.url));
const { ForestFloor } = await import('../js/forest-floor.js');
const { forestSites } = await import('../js/forest-sites.js');
const { readMap } = await import('../js/mapcodec.js');
const { pointInPolygon } = await import('../js/geo.js');
const { Scene } = await import('three');

const rect=(x,z,w,d)=>[[x,z],[x+w,z],[x+w,z+d],[x,z+d]];
const wood={o:rect(0,0,120,120),t:'wood'};
const focus={x:60,z:60};
function setup(cell={green:[wood]}) {
  const city={chunkIndex:new Map([['0,0',cell]])};
  const terrain={ready:()=>true,heightAt:()=>211};
  return {city,terrain,built:new Map([['0,0',{}]])};
}

test('overlapping forests do not duplicate outcrops, holes and parks stay clear',()=>{
  const world=setup();
  const original=forestSites(world,0,0);
  assert.ok(original.length>15);
  const c=world.city.chunkIndex.get('0,0');
  c.green.push({...wood,t:'forest'});
  assert.deepEqual(forestSites(world,0,0),original);
  c.green=[{...wood,i:[rect(0,0,60,120)]}];
  const half=forestSites(world,0,0);
  assert.ok(half.length>0 && half.length<original.length);
  for (const site of half) {
    for (const o of site.rocks) assert.ok(o.x>60+o.r);
  }
  c.green=[{...wood,t:'park'}];
  assert.deepEqual(forestSites(world,0,0),[]);
});

test('paths, carriageways across cell edges, rails, settlements and water have clearance',()=>{
  const world=setup({
    green:[wood],rails:[{p:[[62,0],[62,120]]}],
    roads:[{p:[[28,0],[28,120]],w:2,t:'path'}],
    buildings:[{o:rect(0,0,120,12)}],paved:[{o:rect(0,24,120,10)}],
    water:[{o:rect(0,80,120,20)}],
  });
  world.city.chunkIndex.set('1,0',{roads:[{p:[[121,0],[121,120]],d:1,w:12,t:'primary'}]});
  const sites=forestSites(world,0,0);
  assert.ok(sites.length);
  for (const {rocks} of sites) for (const {x,z,r} of rocks) {
    assert.ok(x+r<115 && Math.abs(x-62)>3+r && Math.abs(x-28)>1+r);
    assert.ok(z-r>12 && (z+r<24||z-r>34) && (z+r<80||z-r>100));
  }
  world.trunks={near:()=>1};
  assert.deepEqual(forestSites(world,0,0),[]);
});

test('a woodland at the Labe uses the same ring and world coordinates as the Czech map',async()=>{
  const path=new URL('../public/data/regions/cz/tiles/0_-2.atc',import.meta.url);
  const tile=await readMap(new Response(readFileSync(path)),path.href);
  const mapped=tile.green.find(g=>g.t==='wood' && g.o[0][0]===1900.4 && g.o[0][1]===-5616);
  assert.ok(mapped);
  const world=setup();
  const rows=[];
  for (let x=10; x<21; x++) for (let z=-63; z< -56; z++) {
    world.city.chunkIndex.set(x+','+z,{green:[mapped]});
    for (const s of forestSites(world,x,z)) {
      assert.ok(pointInPolygon(s.x,s.z,mapped.o));
      assert.ok(!mapped.i?.some(h=>pointInPolygon(s.x,s.z,h)));
      assert.equal(Math.floor(s.x/120),x);
      assert.equal(Math.floor(s.z/120),z);
      rows.push(s);
    }
  }
  assert.ok(rows.length>30);
});

test('an upright slab blocks a shot and vehicles at its level, the air above it stays open',()=>{
  const world=setup(),floor=new ForestFloor(new Scene(),world);
  floor.update(focus);
  const o=floor.rocks[0],x=o.x,z=o.z,y=o.y+.2;
  const hit=floor.trace({x,y,z:z+2},{x:0,y:0,z:-1},3);
  assert.equal(hit.object,o);
  assert.ok(hit.distance>0 && hit.distance<2);
  assert.equal(floor.trace({x,y,z:z+2},{x:0,y:0,z:-1},hit.distance-.01),undefined);
  assert.equal(floor.trace({x,y:y+4,z:z+2},{x:0,y:0,z:-1},3),undefined);
  const out=[11,22,.55],pos={x,z};
  assert.ok(floor.solid(x,y,z));
  assert.ok(floor.append(x,z,.1,y,out,1)>1);
  assert.deepEqual(out.slice(0,6),[11,22,.55,x,z,o.radius]);
  assert.equal(floor.append(x,z,.1,y+5,out,1),1);
  assert.ok(!floor.collide(pos,.4,y+5));
  assert.ok(floor.collide(pos,.4,y));
  assert.ok(Math.hypot(pos.x-x,pos.z-z)>.39);
  floor.dispose();
});

test('instancing stays bounded, geometry and physics leave together when cells stream out',()=>{
  const world=setup(),scene=new Scene(),floor=new ForestFloor(scene,world);
  for (let i=-2; i<=2; i++) for (let j=-2; j<=2; j++) {
    world.built.set(i+','+j,{});
    world.city.chunkIndex.set(i+','+j,{green:[{...wood,o:rect(-240,-240,600,600)}]});
  }
  for (let i=0;i<30;i++) floor.update(focus);
  assert.equal(floor.batches.length,6);
  assert.ok(floor.rocks.length>110);
  assert.equal(floor.batches.slice(1,4).reduce((n,m)=>n+m.count,0),floor.rocks.length);
  for (const mesh of floor.batches) {
    assert.ok(mesh.count<=mesh.instanceMatrix.count);
    assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
    assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
    assert.ok(mesh.geometry.attributes.normal.array.every(Number.isFinite));
  }
  const first=floor.rocks[0];
  floor.update({x:-13000,z:27560});
  assert.equal(floor.cells.size,0);
  assert.equal(floor.rocks.length,0);
  assert.ok(!floor.batches.some(m=>m.visible));
  assert.ok(!floor.solid(first.x,first.y,first.z));
  floor.dispose();
  assert.equal(scene.children.length,0);
});

test('city car hull stops at cover, the bullet sees rock instead of the car collider',async()=>{
  const { CityWorld }=await import('../js/city.js');
  const { driveStep, kindOf }=await import('../js/vehicles.js');
  const { trace }=await import('../js/foot-trace.js');
  const world=setup(),floor=world.forest=new ForestFloor(new Scene(),world);
  floor.update(focus);
  const o=floor.rocks[0];
  const street={forest:floor,trunksNear:CityWorld.prototype.trunksNear,
    surfaceY:()=>({y:o.y,road:true}),heightAt:()=>o.y,collide:()=>false};
  const hit=trace(street,{x:o.x,y:o.y+.25,z:o.z+2},{x:0,y:0,z:-1},3);
  assert.equal(hit.kind,'rock');
  assert.equal(hit.material,'concrete');
  assert.equal(hit.object,o);
  const {len,wid}=kindOf('octavia');
  const car={kind:'octavia',x:o.x,y:o.y,z:o.z+8,len,wid,heading:0,steer:0,speed:19,yaw:0,
    offroad:0,_lat:0,mesh:{userData:{}}};
  for (let i=0;i<60;i++) driveStep(car,{gas:.5,steer:0,brake:false},1/60,street,null);
  assert.ok(car.damage>0);
  assert.ok(car.z>o.z+len/2);
  floor.dispose();
});

test('streamed replacements withdraw hidden collisions at a stationary focus',()=>{
  const world=setup(),floor=new ForestFloor(new Scene(),world);
  floor.update(focus);
  assert.ok(floor.rocks.length);
  world.built.set('0,0',{});
  world.city.chunkIndex.get('0,0').water=[{o:wood.o}];
  floor.update(focus);
  assert.ok(!floor.rocks.length);
  assert.ok(!floor.batches.some(m=>m.visible));
  floor.dispose();
});
