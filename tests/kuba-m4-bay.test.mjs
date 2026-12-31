import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { bayPoint, SHELTER } from '../js/k-silu.js';
import { heightsFromBytes } from '../js/mapgrid.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { loadCity }=await import('../js/geo.js');
const { CityWorld, conformTerrainTile }=await import('../js/city.js');
const { Terrain }=await import('../js/terrain.js');
const { Canopy }=await import('../js/canopy.js');
const { TreeSolids }=await import('../js/treesolid.js');
const { GrassMask }=await import('../js/grassmask.js');
const { SnowContact }=await import('../js/snow-contact.js');
const { makeMaterials }=await import('../js/meshes.js');
const { chunkSpec }=await import('../js/chunkspec.js');
const { makeWorkerState, buildChunkPayload }=await import('../js/meshworker.js');
const { decode }=await import('../js/geomcodec.js');

test('K Silu, the streamed winter road, canopy, tyre contacts and van access agree',async t=>{
  const read=path=>readFileSync(new URL('../public/'+path,import.meta.url));
  const root='data/regions/cz/', path=root+'manifest.json';
  const manifest=JSON.parse(read(path));
  manifest.tiles=manifest.tiles.filter(row=>row.tx===0 && row.tz===0);
  t.mock.method(globalThis,'fetch',async name=>new Response(name===path?JSON.stringify(manifest):read(name)));
  const city=await loadCity(path);
  await city.ensureTiles(SHELTER.x,SHELTER.z);
  const terrain=new Terrain(), canopy=new Canopy();
  terrain.grids.set('0,0',heightsFromBytes(gunzipSync(read(root+'terrain/0_0.atg')),241));
  canopy.grids.set('0,0',new Uint8Array(gunzipSync(read(root+'canopy/0_0.atg'))));
  conformTerrainTile(terrain,city,0,0);
  const mats=Object.assign(makeMaterials(),{terrain,canopy,trees:true,lamps:false,facades:false,hidden:new Set()});
  const world=Object.assign(Object.create(CityWorld.prototype),{
    city,terrain,canopy,mats,built:new Map(),trunks:new TreeSolids(),
  });
  const grass=new GrassMask(city,null,terrain);
  const keys=new Set(), worker=makeWorkerState();
  for(const key of ['33,3','33,4']) {
    keys.add(key);
    grass._build(key);
    for (const r of city.chunkIndex.get(key).roads) if(r.n==='K Silu') keys.add(r._home);
  }
  for(const key of keys) {
    const [cx,cz]=key.split(',').map(Number);
    const {spec}=chunkSpec(world,cx,cz,'full',null);
    const {payload}=buildChunkPayload(worker,structuredClone(spec));
    const group=decode(payload,mats);
    t.after(()=>group.traverse(o=>o.geometry?.dispose()));
    world.built.set(key,group);
    world._registerTrees(key,group);
  }
  const contact=new SnowContact(), out={};
  for(let v=-15;v<=17;v++) {
    contact.prepare(world,...bayPoint(0,v),1);
    for(let u=-3;u<=3;u+=.5) {
      const [x,z]=bayPoint(u,v);
      const {y,road}=world.surfaceY(x,z);
      contact.sample(out,world,{y},x,z,1);
      assert.ok(road && out.surveyed && out.v<-.25 && out.depth===0,JSON.stringify({u,v,out}));
      assert.ok(Math.abs(y-out.y)<.005 && Math.abs(y-world.walkY(x,z))<.005);
      assert.equal(grass.heightAt(x,z),0);
      assert.equal(world.trunks.near(x,z,1.3,y,[]),0);
    }
  }
  // Approach from the right lane, with a clear view of the yellow arrow.
  for(let v=22;v<=36;v++) {
    const [x,z]=bayPoint(-.33*(v-12.4),v);
    assert.equal(world.trunks.near(x,z,1.85,undefined,[]),0);
  }
  // Follow the turn under the canopy and out again.
  let prev;
  for(let v=22;v>=-17;v-=.25) {
    const u=-Math.max(0,v-5,-v-5)*.4;
    const [x,z]=bayPoint(u,v), {y}=world.surfaceY(x,z);
    assert.equal(world.trunks.near(x,z,1.45,y,[]),0);
    if(prev!=null) assert.ok(Math.abs(y-prev)<.08,JSON.stringify({u,v,y,prev}));
    prev=y;
  }
  assert.ok(world.trunks.near(SHELTER.x,SHELTER.z,28,undefined,[])>0,'keep neighbouring woods');
  contact.prepare(world,...bayPoint(-8,0),1);
  contact.sample(out,world,{y:230.45},...bayPoint(-8,0),1);
  assert.ok(out.surveyed && out.v>=0,'through lane keeps its original surface');
});
