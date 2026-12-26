import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { heightsFromBytes } from '../js/mapgrid.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { Raycaster, Vector3 }=await import('three');
const { Terrain }=await import('../js/terrain.js');
const { loadCity }=await import('../js/geo.js');
const { CityWorld, conformTerrainTile }=await import('../js/city.js');
const { buildChunkMeshes, makeMaterials }=await import('../js/meshes.js');
const { miruLandingY }=await import('../js/miru-landing.js');
const { SURF }=await import('../js/surfaces.js');

test('the approach to the Green Gate uses one continuous profile for paving, tyres and feet',async t=>{
  const read=file=>readFileSync(new URL('../public/'+file,import.meta.url));
  const root='data/regions/cz/', path=root+'manifest.json';
  const manifest=JSON.parse(read(path));
  manifest.tiles=manifest.tiles.filter(row=>row.tx===0 && row.tz===-1);
  t.mock.method(globalThis,'fetch',async name=>new Response(name===path ? JSON.stringify(manifest) : read(name)));
  const city=await loadCity(path);
  await city.ensureTiles(1438,-642.5);
  const terrain=new Terrain();
  terrain.grids.set('0,-1',heightsFromBytes(gunzipSync(read(root+'terrain/0_-1.atg')),241));
  conformTerrainTile(terrain,city,0,-1);
  const world=Object.assign(Object.create(CityWorld.prototype),{city,terrain,ground:{classAt:()=>0}});
  const mats=Object.assign(makeMaterials(),{terrain,trees:false,lamps:false,facades:false,hidden:{has:()=>true}});
  const meshes=[];
  for(const x of [11,12]){
    const group=buildChunkMeshes(city,x,-6,mats,'full');
    group.updateMatrixWorld(true);
    meshes.push(...group.children.filter(o=>o.material===mats.flat));
  }
  const ray=new Raycaster(new Vector3(),new Vector3(0,-1,0),0,12);
  for (const side of [-.82,0,.82]) {
    let last;
    for (let d=-8;d<7;d+=.25) {
      const x=1438+.9259*d+.3778*side,z=-642.5-.3778*d+.9259*side;
      ray.ray.origin.set(x,225,z);
      const hit=ray.intersectObjects(meshes,false)[0];
      const y=world.surfaceY(x,z).y;
      assert.ok(hit && Math.abs(y-hit.point.y)<.012,'wheel at '+[d,side]);
      assert.ok(Math.abs(world.heightAt(x,z)-hit.point.y)<.012,'foot at '+[d,side]);
      if(last!=null) assert.ok(Math.abs(y-last)<.024,'step at '+[d,side]);
      last=y;
    }
  }
  // The sloped edge visible to the right of the drain in the cabin shot.
  for (const [x,z] of [[1432.666,-637.826],[1433.214,-637.891],[1434.441,-638.036]]) {
    ray.ray.origin.set(x,225,z);
    const hit=ray.intersectObjects(meshes,false)[0];
    assert.equal(hit.object.geometry.attributes.surf.getX(hit.face.a),SURF.paving);
  }
  assert.equal(miruLandingY(city,terrain,1438,-636),null);
  assert.equal(miruLandingY(city,terrain,1438,-655,true),null);
  assert.equal(miruLandingY({chunkIndex:new Map()},terrain,1438,-642.5),null);
});
