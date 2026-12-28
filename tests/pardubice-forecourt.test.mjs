import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { stationSquare, forecourtY } from '../js/pardubice-square.js';
import { definitions, prepare, worldAt } from '../js/station-layout.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { landmarkOf, landmarkSolids, solidHas, LandmarkBatch } = await import('../js/landmarks.js');
const { Kit, K, LandmarkSink } = await import('../js/landmarkskit.js');
const { pernerSquare, busIsland } = await import('../js/pardubice-forecourt.js');
const { hasInterior } = await import('../js/interiors.js');
const { DecoSink } = await import('../js/propkit.js');
const { furnitureInto } = await import('../js/furniture.js');
const { chunkKey } = await import('../js/geo.js');

const tiles = [0,-1].map(tx => {
  const file = new URL('../public/data/regions/cz/tiles/'+tx+'_-1.atc', import.meta.url);
  return decodeMap(gunzipSync(readFileSync(file)));
});
const buildings = tiles.flatMap((data,i) => {
  const before = data.buildings.length;
  const roads = data.roads.map(r=>r.p);
  const streets = JSON.stringify(roads);
  stationSquare(data,data.buildings,1000000+i);
  stationSquare(data,data.buildings,1000000+i);
  assert.equal(data.buildings.length,before+i);
  assert.ok(JSON.stringify(data.roads.map(r=>r.p))===streets);
  return data.buildings;
});
const station = buildings.find(b=>b.t==='train_station' && landmarkOf(b)?.id==='nadrazi');
const canopy = buildings.find(b=>b._id===1000001);
const solid = (f,x,z,y) => landmarkSolids(f).some(s=>s.bot<=y && s.top>=y && solidHas(s,x,z));

test('Three stops have open fronts, real seats and two-sided shelter glass across both tiles', () => {
  const shelters = buildings.filter(b=>b._pernerShelter!=null);
  assert.equal(shelters.length,3);
  for (const f of shelters) {
    assert.ok(!hasInterior(f));
    const model = landmarkOf(f);
    assert.equal(model.id,'pardubice-pristresek-'+f._pernerShelter);
    const [x,z]=model.at;
    for (let dx=-3.5;dx<=3.5;dx+=.5) {
      for (let dz=-1.85;dz<=0;dz+=.25) assert.ok(!solid(f,x+dx,z+dz,1.3));
    }
    assert.ok(solid(f,x,z,2.64));
    assert.ok(solid(f,x,z+.87,1.2));
    assert.ok(solid(f,x+2.1,z+.53,.62));
    const key=chunkKey(x,z);
    const cell={buildings:[{...f,_home:key}]};
    const deco=new DecoSink();
    const glass=k=>furnitureInto(null,cell,k,{heightAt:()=>221},null,null,chunkKey,deco);
    glass('3,4');
    assert.equal(deco.pos.length,0);
    glass(key);
    assert.equal(deco.pos.length,(2*(6+6+2)+1)*18);
    assert.ok(deco.pos.every(Number.isFinite));
    const batch=new LandmarkBatch();
    batch.add(model,f,221);
    assert.ok(batch.sink.tris>100 && batch.sink.tris<600);
    assert.ok(batch.sink.uv.every((v,i)=>i%2 || v!==K.glass/16 && v!==K.glassDark/16));
  }
});

test('Perner square retains its actual shops and open hall axis across both tiles', () => {
  for(const name of ['Relay','pont to go']) {
    const f=buildings.find(b=>b.t==='container' && b.n===name && Math.abs(b.o[0][0])<30 && b.o[0][1]<-90 && b.o[0][1]>-110);
    assert.ok(hasInterior(f));
    assert.ok(f.o.every(([x])=>x<17.5));
  }
  for (let x=19;x<=24;x++) for(let z=-112;z<=-51;z++) assert.ok(!solid(station,x,z,1.8));
  assert.ok(solid(station,21,-95,4.1));
  assert.ok(solid(station,-20,-110,.7));
  assert.ok(!solid(station,-26,-110,1.7));
});

test('The island cover has load-bearing posts, a clear walking strip and clear bus lanes', () => {
  assert.equal(landmarkOf(canopy),busIsland);
  assert.equal(landmarkOf(structuredClone(canopy)),busIsland);
  assert.ok(solid(canopy,21,-139,1.5));
  assert.ok(solid(canopy,21,-137,4.25));
  for (let x=-26;x<=69;x++) {
    const z=-139+.019*(x-21);
    for(const offset of [-3,3]) assert.ok(!solid(canopy,x,z+offset,1.6));
    for(const offset of [-10,8]) assert.ok(!solid(canopy,x,z+offset,4.25));
  }
  const b=new LandmarkBatch();
  b.add(busIsland,canopy,221);
  assert.ok(b.sink.tris>100 && b.sink.tris<1000);
  assert.ok(b.sink.uv.some((v,i)=>i%2===0 && v===K.paving/16));
  assert.ok(b.sink.pos.every(Number.isFinite));
});

test('Concourse glazing carries glass coordinates and dim lighting behind the illuminated sign', () => {
  const b=new LandmarkBatch();
  b.add(landmarkOf(station),station,221);
  const {uv,uv1}=b.sink;
  let panes=0,letters=0;
  for(let i=0;i<uv.length;i+=2) {
    if(uv[i]===K.glassDark/16 && uv1[i]===5/8 && uv1[i+1]===1 && uv[i+1]>0 && uv[i+1]<.3) panes++;
    if(uv[i]===K.metal/16 && uv[i+1]===.92) letters++;
  }
  assert.equal(panes,30*2);
  assert.ok(letters>100);
});

// Keep the station usable on branches without the optional WebGPU renderer.
const reflections=new URL('../js/webgpu/window-views.js',import.meta.url);
test('Both faces of all thirty glazed bays reach the window reflection pass', {
  skip: !existsSync(reflections),
}, async () => {
  const { windowFaces }=await import(reflections.href);
  const { Mesh }=await import('three');
  const b=new LandmarkBatch();
  b.add(landmarkOf(station),station,221);
  const faces=windowFaces(new Mesh(b.geo()),14);
  const front=faces.filter(f=>f.n.z<-.99 && f.center.z<-89 && Math.abs(2*f.area-2.68*5.44)<.001);
  assert.equal(front.length,60,'each bay submits both triangles to the window reflection pass');
});

test('Footing follows the granite up to the angled kerb, clear of the lane and hall', () => {
  const terrain = {heightAt: (x,z) => 221 + x*.001 - z*.002};
  for (const [x,z] of [[14,-118],[60,-118.5],[-10,-119.5],[21,-93]]) {
    assert.equal(forecourtY(terrain,x,z),terrain.heightAt(x,z)+.196);
  }
  for (const [x,z] of [[14,-120],[60,-119],[-10,-120],[21,-90],[-20,-110],[75,-110]]) {
    assert.equal(forecourtY(terrain,x,z),null);
  }
});

test('Paving reaches the hall through the doors, leaving both descents to the underpasses open', () => {
  const s=prepare(definitions.find(d=>d.name==='Pardubice hl. n.'));
  const sink=new LandmarkSink();
  pernerSquare(new Kit(sink,221));
  const paved=(x,z)=>{
    for(let i=0;i<sink.pos.length;i+=9) {
      if(sink.uv[i/3*2]!==K.paving/16) continue;
      const ring=[i,i+3,i+6].map(k=>[sink.pos[k],sink.pos[k+2]]);
      if(solidHas({ring},x,z)) return true;
    }
    return false;
  };
  assert.ok(paved(21,-90) && paved(21,-93));
  const wells=s.flights.filter(f=>f.kind==='hall');
  assert.equal(wells.length,2);
  for (const {span:w} of wells) {
    for(let u=w.u0+.15;u<w.u1;u+=.8) for(let v=w.v0+.15;v<w.v1;v+=.8) {
      const {x,z}=worldAt(s,u,v);
      assert.ok(!paved(x,z));
    }
  }
});
