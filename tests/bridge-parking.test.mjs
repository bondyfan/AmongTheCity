import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { heightsFromBytes } from '../js/mapgrid.js';
import { LAYER_Y } from '../js/config.js';
import { nearestSeg } from '../js/roadsegments.js';
import { bridgeDeckHeight, loadCity, setStreetCity } from '../js/geo.js';
import { parkingLevel } from '../js/parking-level.js';
import { clearSpot, footprintClear, parkSpots } from '../js/parkspot.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { Terrain } = await import('../js/terrain.js');
const { CityWorld, conformTerrainTile } = await import('../js/city.js');
const { ParkingLots, lotStalls } = await import('../js/parkinglots.js');
const { KerbParking } = await import('../js/kerbparking.js');
const { kindOf } = await import('../js/vehicles.js');
const { loanSpot } = await import('../js/freecar.js');

function vehicles(world) {
  return {
    add(kind, x, z, heading, color) {
      const { len, wid } = kindOf(kind);
      const car = { kind, x, z, heading, len, wid, color, y:world.surfaceY(x,z).y };
      car.mesh = { position: { set(x,y,z) { Object.assign(this,{x,y,z}); } } };
      return car;
    },
    remove(car) { car.removed = true; },
  };
}

const read = file => readFileSync(new URL('../public/'+file,import.meta.url));
async function localWorld(t, keys, pos) {
  const manifest = JSON.parse(read('data/regions/cz/manifest.json'));
  manifest.tiles = manifest.tiles.filter(d=>keys.includes(d.tx+','+d.tz));
  const terrain = new Terrain();
  for (const key of keys) {
    const file = 'data/regions/cz/terrain/'+key.replace(',','_')+'.atg';
    terrain.grids.set(key, heightsFromBytes(gunzipSync(read(file)), terrain.n));
  }
  t.mock.method(globalThis,'fetch',async url=>url==='local' ? Response.json(manifest) : new Response(read(url)));
  const city = await loadCity('local');
  await city.ensureTiles(pos.x, pos.z);
  for (const d of city.manifestTiles) {
    assert.equal(d.state, 2);
    conformTerrainTile(terrain, city, d.tx, d.tz);
  }
  t.after(()=>setStreetCity(null));
  return Object.assign(Object.create(CityWorld.prototype),{city,terrain,ground:{classAt:()=>0}});
}

// The northern stalls on Kyjevská and the road over them belong to different
// tiles. In Brno the span has no name. Its western end joins Bauerova.
for (const site of [
  { title:'Kyjevská towards Štrossova, Pardubice', keys:['0,-1','0,0'], x:2384,z:-336,
    start:[2432.4,164.8], end:[2373.5,-127.6], cid:'l:239375,-3071' },
  { title:'Bauerova / Poříčí, Brno', keys:['12,19'], x:59207,z:94586,
    start:[59317.5,94274.9], end:[59188.4,94334.6], cid:'l:5921808,9432158' },
]) test(site.title+' keeps mapped stalls below the road', async t=>{
  const world = await localWorld(t, site.keys, site);
  const city = world.city;
  const bridge = city.roads.find(r=>r.br && r.d && r.p[0][0]===site.start[0] && r.p[0][1]===site.start[1]);
  assert.deepEqual(bridge.p.at(-1),site.end);
  const parked = [], lots = new ParkingLots(city, vehicles(world), world, parked);
  t.after(()=>lots.resetRace());
  lots.update(3,site,.32);
  const car = parked.find(c=>c.cid===site.cid);
  assert.ok(car?._lot, 'the real car was kept in the same stall');
  assert.equal(car.mesh.position.y,car.y);
  assert.ok(world.surfaceY(car.x,car.z).y > car.y+3, 'an unhinted lookup would put it upstairs');
  assert.equal(car.y,world.surfaceY(car.x,car.z,world.terrain.heightAt(car.x,car.z)).y);
  const near = {};
  let below = 0;
  for (const c of parked) {
    const at = nearestSeg(bridge,c.x,c.z,bridge.w/2+.35,near);
    if (!Number.isFinite(near.d)) continue;
    const dy = bridgeDeckHeight(bridge,at,world.terrain)+LAYER_Y.road-c.y;
    assert.ok(dy>3, c.cid+' lacks clearance, '+dy);
    below++;
  }
  assert.ok(below>=5, 'the lower lot remains in use');
  const ids = parked.map(c=>c.cid);
  lots.update(3,site,.32);
  assert.deepEqual(parked.map(c=>c.cid),ids);
});

const span = (z=60) => ({t:'primary',d:1,br:1,w:6,p:[[0,z],[100,z]],_len:100});
const cityOf = (roads, paved=[]) => ({chunkIndex:new Map([['0,0',{roads,paved}]]),paved});
function crossing(city, y=8) {
  const terrain = {ready:()=>true,heightAt:x=>x<=0 || x>=100 ? y : 0};
  return {city, terrain, surfaceY:(x,z,near)=>({y:near==null ? y+.2 : .1})};
}

test('rotated noses, truck tails, end caps and adjacent cells protect only the affected lanes',()=>{
  const bridge = span(121);
  const city = {chunkIndex:new Map([['0,1',{roads:[bridge]}]])};
  const bay = {x:52,z:115.7,h:0};
  assert.equal(parkingLevel(city,null,bay),null);
  assert.equal(parkingLevel(city,null,{...bay,h:Math.PI/2}),undefined);
  assert.equal(parkingLevel(city,null,{...bay,z:114.6},7.6,2.3),null);
  assert.equal(parkingLevel(city,null,{x:104.8,z:121,h:Math.PI/2}),null);
  assert.equal(parkingLevel(city,null,{x:106.8,z:121,h:Math.PI/2}),undefined);
  const approach = {d:1,t:'primary',p:[[100,121],[200,121]],w:6,_abut:[0]};
  city.chunkIndex.get('0,1').roads.push(approach);
  assert.equal(footprintClear(city,114,121,0,5,2,{lanes:false}),false);
  assert.equal(footprintClear(city,145,121,0,5,2,{lanes:false}),true);
  assert.equal(footprintClear(city,110,129,0,5,2,{lanes:false}),true);
});

test('same level, missing terrain and insufficient clearance never select a deck',()=>{
  const city = cityOf([span()]), st = {x:50,z:60,h:1.2,s:60};
  for (const height of [0,1.3,2.8]) {
    const world = crossing(city,height);
    assert.equal(parkingLevel(city,world,st),null);
  }
  const world = crossing(city,8);
  world.terrain.ready=()=>false;
  assert.equal(parkingLevel(city,world,st),null);
  world.terrain.ready=()=>true;
  assert.equal(parkingLevel(city,world,st),.1);
  assert.equal(parkingLevel(city,world,st,5,2,{d:1,p:[[50,0],[50,120]],_len:120}),.1);
  const low = crossing(city,4);
  assert.equal(parkingLevel(city,low,st),.1);
  assert.equal(parkingLevel(city,low,st,7.6,2.3),null);
});

test('a map-only fallback or a loan leaves the carriageway, even with aisle parking enabled',()=>{
  const city=cityOf([span()]);
  const at={x:50,z:60,heading:0};
  assert.equal(footprintClear(city,50,60,0,5,2,{lanes:false}),false);
  for (const st of [clearSpot(city,50,60,0,5,2,{lanes:false}),loanSpot(crossing(city),at,[])]) {
    assert.ok(st);
    const half = 2.5*Math.abs(Math.cos(st.h)) + Math.abs(Math.sin(st.h));
    assert.ok(Math.abs(st.z-60) > 3.35+half);
  }
});

test('a late span corrects generated cars in place, even inside the notice radius',()=>{
  const lot = {t:'parking',o:[[12,56.8],[92,56.8],[92,63.4],[12,63.4]]};
  const city=cityOf([], [lot]), world=crossing(city);
  const parked=[], lots=new ParkingLots(city,vehicles(world),world,parked);
  lots.update(3,{x:50,z:60},0);
  assert.ok(parked.length>8);
  const [own,taken,passenger,shifted,regular,used,peer,queue] = parked;
  own.owned=true;
  parked.splice(parked.indexOf(taken),1);
  passenger.seats=[{}];
  shifted.x+=15;
  used.unlocked=true;
  lots.moved=new Set([peer.cid]);
  queue.ai={};
  queue.speed=0;
  const originalY = regular.y, cid=regular.cid;
  const roads=city.chunkIndex.get('0,0').roads;
  roads.push(span());
  lots.update(3,{x:50,z:60},0);
  assert.equal(regular.y,.1);
  assert.equal(regular.cid,cid);
  assert.ok(parked.includes(regular));
  roads.splice(0,1,span());
  world.terrain=crossing(city,0).terrain;
  lots.update(3,{x:50,z:60},0);
  assert.equal(regular.removed,true);
  for (const c of [own,taken,passenger,shifted,used,peer,queue]) {
    assert.equal(c.y,originalY);
    assert.ok(!c.removed);
  }
  assert.ok(lotStalls(lot).some(s=>s.burned));
});

test('tagged and procedural kerb cars use their own street, preserving wheel lift',()=>{
  for (const tag of [0,1]) {
    const city=cityOf([span()]), world=crossing(city);
    const road={t:'residential',d:1,w:6,p:[[50,10],[50,100]],_len:90};
    const st={x:53,z:60,h:0,s:50,roll:.04,lift:.06,tag,dx:52.4,dz:60,ex:53,ez:60};
    const parked=[], kp=new KerbParking(city,vehicles(world),world,parked);
    kp._tend(road,st,st,1,true);
    assert.equal(parked.length,1);
    assert.equal(parked[0].y,.16);
    assert.equal(parked[0]._gr,.04);
    assert.equal(parked[0].mesh.position.y,.16);
    road._abut=[50];
    city.chunkIndex.get('0,0').roads.push(road);
    kp._tend(road,st,st,1,false);
    assert.equal(parked.length,0);
  }
});

test('a rejected fleet bay leaves its claim index unused without changing later seeds',()=>{
  const city=cityOf([]), spawn={x:50,z:59.35};
  const before=parkSpots(city,spawn);
  assert.equal(before.length,2);
  city.chunkIndex.get('0,0').roads.push(span());
  assert.deepEqual(parkSpots(city,spawn),[before[1]]);
  assert.equal(before[1].slot,1);
});
