import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { pointInPolygon } from '../js/geo.js';
import { atFront, stationBay, stationFloor, stationId } from '../js/police-station/site.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { nearestStations, stationTransfer, walkRoute, safeFoot }=await import('../js/police-station/transfer.js');
const { policeReturn, standOutside }=await import('../js/police-station/release.js');
const { landmarkOf, landmarkSolids, solidHas }=await import('../js/landmarks.js');
const { Player }=await import('../js/player.js');
const { Scene, PerspectiveCamera }=await import('three');
const tile=decodeMap(gunzipSync(readFileSync(new URL('../public/data/regions/cz/tiles/0_0.atc',import.meta.url))));
const station=tile.buildings.find(b=>landmarkOf(b)?.id===stationId);
const canopy=tile.buildings.find(b=>landmarkOf(b)?.id==='oop-pardubice-canopy');
const near=(x,z,region='cz')=>nearestStations({x,z},region)[0]?.name;
const origin={x:611,z:-258.8};

test('eligible public service and original region determine release, independent of streamed order',()=>{
  assert.match(near(1085,-639),/Pardubice 1/);
  assert.match(near(25,-122),/Pardubice 1/);
  assert.match(near(-80,-1900),/Pardubice 2/);
  assert.match(near(3800,-1380),/Pardubice 3/);
  assert.match(near(-95668,-6192),/Můstek|Benediktská|Bartolomějská/);
  assert.equal(near(264,-99652,'mahe'),'Central Police Station');
  assert.match(near(2374,-143941,'be-liege'),/Commissariat/);
  assert.equal(near(1300,317,'us-cape'),undefined);
});

function setup(){
  const cell={buildings:[station,canopy],roads:tile.roads.filter(r=>r.n==='Na Spravedlnosti')};
  const city={chunkIndex:new Map([['10,2',cell]])};
  const terrain={ready:()=>true,ensure(){},heightAt:()=>221};
  const floor=(x,z)=>stationFloor(city,terrain,x,z)??221;
  const walls=landmarkSolids(station);
  const world={
    city,terrain,walkY:floor,supportY:floor,built:{has:()=>true},interiors:{occupied:()=>false},
    buildingAt:(x,z)=>walls.some(s=>solidHas(s,x,z))?station:null,
    buildingHitAt:(x,y,z)=>walls.some(s=>solidHas(s,x,z) && s.bot<y-221 && s.top>y-221),
    roofY:()=>0,collide:({x,z})=>walls.some(s=>!s.bot && solidHas(s,x,z)),
  };
  return world;
}
const routeFor=world=>stationTransfer(origin,'cz').step(.05,world,tile.pois);

test('all three offices share one court, with separate patrol spaces clear of pedestrians',()=>{
  const bays=tile.pois.filter(s=>s.t==='police').map(s=>stationBay(...s.p)).filter(Boolean);
  assert.equal(bays.length,3);
  for (const p of bays) {
    assert.ok(Math.abs(p.x-1292)>7 && p.z<287);
    for (const q of bays) if (p!==q) assert.ok(Math.hypot(p.x-q.x,p.z-q.z)>5);
  }
});

test('one actual civic landmark with a clear threshold, six supported steps and usable second door',()=>{
  assert.ok(station && canopy);
  assert.deepEqual(landmarkSolids(canopy),[]);
  const world=setup(), route=routeFor(world);
  assert.ok(route && route.door.x>1292);
  assert.equal(safeFoot(world,1292.6,282),null);
  const at=v=>{const p=atFront(-1.59,v);return world.walkY(p.x,p.z);};
  assert.ok(Math.abs(at(1)-at(4)-.9)<1e-6);
  const collision=world.collide;
  world.collide=p=>collision(p) || Math.hypot(p.x-1293.5,p.z-304.6)<.7;
  assert.ok(routeFor(world).door.x<1292);
  world.collide=()=>true;
  assert.equal(routeFor(world),null);
});

test('missing tiles hold the transfer, missing POI tries another station and no-region fallback is local',()=>{
  const world=setup(), t=stationTransfer(origin,'cz');
  assert.equal(t.step(.05,world,tile.pois,false),null);
  world.built.has=()=>false;
  assert.equal(t.step(.05,world,tile.pois),null);
  assert.equal(t.focus.x,1300.4);
  world.built.has=()=>true;
  assert.equal(t.step(.05,world,[]),null);
  assert.notEqual(t.focus.x,1300.4);
  const none=stationTransfer(origin,'us-cape');
  assert.deepEqual(none.focus,origin);
  assert.equal(none.step(.05,world,[]),null);
  world.city.chunkIndex.set('5,-3',{roads:[{d:0,w:2,t:'footway',p:[[613,-258.8],[620,-258.8]]}]});
  assert.equal(none.step(.05,world,[]).outside.x,614);
});

test('do not reveal a half-built city, prefer a compact descent if the distance ring stalls',()=>{
  const world=setup(),t=stationTransfer(origin,'cz');
  world.built.has=key=>key!=='12,2';
  assert.equal(t.step(.05,world,tile.pois),null);
  assert.equal(t.step(3.2,world,tile.pois).compact,true);
  world.built.has=()=>false;
  const lost=stationTransfer(origin,'cz');
  for(let i=0;i<20;i++) assert.equal(lost.step(1,world,[]),null);
  assert.deepEqual(lost.focus,origin);
  assert.deepEqual(lost.step(4,world,[]),{});
});

test('an open indoor room is not usable pavement, even without wall collisions',()=>{
  const world=setup(), p=atFront(-1.59,6.85);
  world.collide=()=>false;
  world.buildingHitAt=()=>station;
  assert.equal(safeFoot(world,p.x,p.z),null);
});

test('a roof over a clear walkway blocks the vertical camera approach',()=>{
  const world=setup();
  world.roofY=()=>229;
  assert.equal(routeFor(world),null);
});

test('Můstek follows the pavement when the opposite shop would block the frontal shot',()=>{
  const map=decodeMap(gunzipSync(readFileSync(new URL('../public/data/regions/cz/tiles/-20_-2.atc',import.meta.url))));
  const world=setup(),poi=map.pois.find(p=>p.t==='police' && /Můstek/.test(p.n));
  const buildings=map.buildings.filter(b=>b.o.some(([x,z])=>Math.hypot(x-poi.p[0],z-poi.p[1])<18));
  const roads=map.roads.filter(r=>r.n==='Jungmannovo náměstí');
  world.city.chunkIndex.set('-796,-49',{roads,buildings});
  world.walkY=()=>197;
  world.buildingAt=(x,z)=>buildings.find(b=>pointInPolygon(x,z,b.o));
  world.buildingHitAt=(x,y,z)=>world.buildingAt(x,z);
  world.roofY=(x,z)=>197+(world.buildingAt(x,z)?.h??0);
  world.collide=p=>!!world.buildingAt(p.x,p.z);
  const r=stationTransfer({x:-95668,z:-6192},'cz').step(.05,world,[poi]);
  assert.ok(r?.outside.paved && Math.abs(r.door.z-r.outside.z)>3);
  for(let d=0;d<5.4;d+=.3)
    assert.ok(!world.buildingAt(r.outside.x-d*Math.sin(r.heading),r.outside.z-d*Math.cos(r.heading)));
});

test('a live vehicle, broken ground or a road across the middle invalidates the walk',()=>{
  const world=setup(), from=atFront(1.59,1.08), end=atFront(1.59,6.85);
  assert.ok(walkRoute(world,from,end,true));
  world.city.chunkIndex.get('10,2').roads.push({d:1,w:2,p:[[1280,304],[1305,304]]});
  assert.equal(walkRoute(world,from,end,true),null);
  world.city.chunkIndex.get('10,2').roads=[];
  world.walkY=(_,z)=>z>304?221:220;
  assert.equal(walkRoute(world,from,end,true),null);
  world.walkY=()=>221;
  world.collide=p=>Math.abs(p.z-304)<.21;
  assert.equal(walkRoute(world,from,end,true),null);
});

for (const dt of [.05,1/60]) test('shared descent, real player, no canopy intersection, full first-person blend '+dt,()=>{
  const world=setup(),r=routeFor(world), p=new Player(new Scene(),0,0,r.heading,'guest');
  standOutside(p,{...r.door,y:world.walkY(r.door.x,r.door.z)});
  const input={keys:new Set(),touch:{},moveX:0,moveZ:0};
  const shot=policeReturn(r,p,input,world,true);
  const c=new PerspectiveCamera();
  assert.ok(shot.step(1,world,false) && shot.waiting);
  let high=false,over=false,front=false,back=false,n=0;
  while(shot.step(dt,world,true)){
    assert.ok(++n*dt<10);
    c.position.set(p.pos.x,p.y+2.6,p.pos.z+4);
    c.lookAt(p.pos.x,p.y+1.5,p.pos.z);
    shot.frame(c);
    const {x,y,z}=c.position;
    assert.ok(!world.buildingHitAt(x,y,z));
    assert.ok(Math.abs(p.y-world.walkY(p.pos.x,p.pos.z))<.02);
    if (y-p.y>100) high=true;
    if (high && y-p.y>9 && Math.hypot(x-p.pos.x,z-p.pos.z)<2.1) over=true;
    if (over && z<p.pos.z-4 && y-p.y<2) front=true;
    if (front && z>p.pos.z+2) back=true;
  }
  assert.ok(high && over && front && back && shot.firstPerson>.99);
  assert.ok(Math.hypot(p.pos.x-r.outside.x,p.pos.z-r.outside.z)<.02 && p.walkT>8);
  p.dispose();
});

test('skip checks for newly arrived cars, clears jump, and yields immediately on a new injury',()=>{
  const w=setup(),r=routeFor(w),p={pos:{...r.door}},input={keys:new Set(),touch:{},moveX:0,moveZ:0};
  const s=policeReturn(r,p,input,w,false);
  input.keys.add('Space');
  assert.equal(s.step(.05,w,true),false);
  assert.ok(!input.keys.size && p.pos.z===r.outside.z);
  p.pos={...r.door};
  const again=policeReturn(r,p,input,w,false);
  again.skip();
  w.collide=()=>true;
  assert.equal(again.step(.05,w,true),false);
  assert.deepEqual(p.pos,r.door);
  p.ragdoll={fatal:true};
  w.collide=()=>false;
  assert.equal(again.step(.05,w,true),false);
  assert.deepEqual(p.pos,r.door);
});
