import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { heightsFromBytes } from '../js/mapgrid.js';
import { HOSPITAL_EXIT } from '../js/hospital-pardubice/site.js';
import { hospitalTile, hospitalLots, hospitalWays, point, rows, pitch, rowDepth } from '../js/hospital-pardubice/plan.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { landmarkOf, landmarkSolids, solidHas, LandmarkBatch, landmarkProp }=await import('../js/landmarks.js');
const { Terrain, groundFor }=await import('../js/terrain.js');
const { lotStalls }=await import('../js/parkinglots.js');
const { footprintClear }=await import('../js/parkspot.js');
const load=file=>gunzipSync(readFileSync(new URL('../public/data/regions/cz/'+file,import.meta.url)));
const tile=decodeMap(load('tiles/0_0.atc'));
const terrain=new Terrain();
terrain.grids.set('0,0',heightsFromBytes(load('terrain/0_0.atg'),241));
const models=tile.buildings.filter(b=>landmarkOf(b)?.id.startsWith('pardubice-'));
const walls=models.flatMap(landmarkSolids);
const blocked=(x,z)=>walls.some(s=>s.bot<.5 && solidHas(s,x,z));

test('CUP and lower gate match the shipped Czech map and stay in the shared mesh budget',()=>{
  assert.deepEqual(models.map(b=>landmarkOf(b).id).sort(),['pardubice-cup','pardubice-hospital-gate']);
  const batch=new LandmarkBatch();
  for(const f of models) batch.add(landmarkOf(f),f,groundFor(f,terrain),terrain,tile.roads);
  assert.ok(batch.sink.pos.every(Number.isFinite));
  assert.ok(batch.sink.tris<10000, String(batch.sink.tris));
  assert.ok(walls.some(s=>s.top===32.4 && solidHas(s,...point(1,-33))));
});

test('open lobby, clear exit and distance from passing traffic',()=>{
  const {door,outside}=HOSPITAL_EXIT;
  for(let i=0;i<=48;i++) {
    const x=door.x+(outside.x-door.x)*i/48, z=door.z+(outside.z-door.z)*i/48;
    assert.equal(blocked(x,z),false);
    for(const side of [-.7,.7]) assert.equal(blocked(x+side,z),false);
    for(const r of tile.roads) if(r.d) for(let j=1;j<r.p.length;j++) {
      const [a,b]=r.p[j-1], dx=r.p[j][0]-a,dz=r.p[j][1]-b;
      const t=Math.min(1,Math.max(0,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1)));
      assert.ok(Math.hypot(x-a-dx*t,z-b-dz*t)>r.w/2+1.6);
    }
  }
  assert.ok(blocked(...point(0,-6)));
  assert.ok(blocked(...point(-5.65,2)));
  assert.ok(blocked(...point(-6.51,4.87)));
  assert.ok(blocked(...point(3.96,2.23)));
  assert.ok(blocked(...point(14.4,5.25)));
});

test('only the loaded pavilion keeps the entry and both kerbs clear of grass',async()=>{
  const {eachGroundRing}=await import('../js/surface-plan.js');
  const {chunkKey,pointInPolygon}=await import('../js/geo.js');
  const city={chunkIndex:new Map()}, key=chunkKey(...point(0,0)), rings=[];
  eachGroundRing(city,key,r=>rings.push(r));
  assert.equal(rings.length,0);
  city.chunkIndex.set(key,{buildings:models});
  eachGroundRing(city,key,r=>rings.push(r));
  for (const [u,v] of [[-4,.3],[4,2],[0,5],[-10,11.3],[6,19]]) {
    assert.ok(rings.some(r=>pointInPolygon(...point(u,v),r)));
  }
  assert.ok(!rings.some(r=>pointInPolygon(...point(6,23),r)));
});

test('twelve usable stalls align with paint and leave a path through the row',()=>{
  assert.ok(hospitalTile(tile));
  assert.ok(!hospitalTile({...tile,tx:1}));
  const lots=hospitalLots(tile.paved,100010);
  const added=lots.filter(p=>p._townLot && p.o[0][1]>265);
  assert.equal(added.length,2);
  assert.equal(lots.length,tile.paved.length+1);
  const local=b=>b.o?.some(([x,z])=>Math.hypot(x-2364,z-276)<80);
  const cell={buildings:tile.buildings.filter(local),water:[],trees:[],barriers:tile.barriers,
    furniture:tile.furniture.map(f=>({p:[f.p]})),
    roads:tile.roads.map(r=>({...r,w:r.t==='service'?r.w+1.2:r.w}))};
  hospitalWays(cell.roads);
  const city={chunkIndex:new Map([['19,2',cell],['20,2',cell]])};
  for(const [j,lot] of added.entries()) {
    const stalls=lotStalls(lot);
    assert.equal(stalls.length,rows[j].count);
    for(const [i,s] of stalls.entries()) {
      const [x,z]=point(rows[j].start+2+pitch*i,rowDepth);
      assert.ok(Math.hypot(s.x-x,s.z-z)<.01);
      assert.ok(footprintClear(city,s.x,s.z,s.h));
    }
  }
});

test('inbound underpass connects at its actual endpoint and both lanes fit a car',()=>{
  const roads=structuredClone(tile.roads);
  hospitalWays(roads); hospitalWays(roads);
  const entry=roads.find(r=>r.p[0][0]===2433.4 && r.p.at(-1)[0]===2414.7);
  assert.deepEqual(entry.p.at(-1),[2414.7,238]);
  assert.equal(entry.p.length,4);
  assert.ok(landmarkProp(2425.8,253.9));
  assert.ok(blocked(2420,245));
  for (const [x,z,a,b] of [[2433.4,233.4,2414.7,238],[2411.1,256.3,2444,250.8]])
    for (let i=0;i<=50;i++) for(const offset of [-1.25,0,1.25])
      assert.ok(!blocked(x+(a-x)*i/50,z+(b-z)*i/50+offset));
});
