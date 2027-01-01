import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { heightsFromBytes } from '../js/mapgrid.js';
import { WALK, INTERIOR } from '../js/config.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { Raycaster, Vector3 }=await import('three');
const { Terrain }=await import('../js/terrain.js');
const { loadCity, polygonArea }=await import('../js/geo.js');
const { CityWorld, conformTerrainTile }=await import('../js/city.js');
const { buildChunkMeshes, makeMaterials }=await import('../js/meshes.js');
const { landmarkOf }=await import('../js/landmarks.js');
const { buildingPlan }=await import('../js/interiors.js');

const { GrassMask }=await import('../js/grassmask.js');
const { SURF }=await import('../js/surfaces.js');
const { gatePoint, gatePavingY }=await import('../js/zelena-brana.js');

// Use the distributed Czech tile and its actual conformed terrain. No
// replacement outlines or flat ground in the passage clearance checks.
async function load(t) {
  const read=file=>readFileSync(new URL('../public/'+file,import.meta.url));
  const root='data/regions/cz/', path=root+'manifest.json';
  const manifest=JSON.parse(read(path));
  manifest.tiles=manifest.tiles.filter(row=>row.tx===0 && row.tz===-1);
  t.mock.method(globalThis,'fetch',async name=>new Response(name===path ? JSON.stringify(manifest) : read(name)));
  const city=await loadCity(path);
  await city.ensureTiles(1560,-698);
  const terrain=new Terrain();
  terrain.grids.set('0,-1',heightsFromBytes(gunzipSync(read(root+'terrain/0_-1.atg')),241));
  conformTerrainTile(terrain,city,0,-1);
  const interiors={hidden:new Set(),pushOut:()=>false,isActive:()=>false,supportY:()=>-Infinity};
  const world=Object.assign(Object.create(CityWorld.prototype),{city,terrain,ground:{classAt:()=>0},interiors,built:new Map()});
  const mats=Object.assign(makeMaterials(),{terrain,brandMat:()=>mats.flat,trees:false,lamps:false,facades:false,hidden:interiors.hidden});
  const meshes=[];
  for(const x of [12,13]) {
    const group=buildChunkMeshes(city,x,-6,mats,'full');
    group.updateMatrixWorld(true);
    group.traverse(o=>{ if(o.isMesh && [mats.landmark,mats.flat,mats.building].includes(o.material)) meshes.push(o); });
  }
  return {city,world,terrain,meshes,mats};
}
function blocked(world,x,z,y) {
  return world.collide({x,z},WALK.radius,{interior:true,waterEntry:true,
    yLo:y+INTERIOR.stepUp-.06,yHi:y+INTERIOR.headroom,aboveY:y+.3});
}

const routes={
  street:[[1544.8,-690.4],[1551.2,-693.2],[1555.1,-695.4],[1559.3,-697],
    [1562,-698.7],[1565.4,-700.4],[1568.7,-702.5],[1600,-718.67]],
  south:[[1549.6,-692.5],[1552.2,-686.7],[1556.3,-688.5],[1559.3,-689.7],
    [1563.5,-691.8],[1568.3,-694.1],[1573.6,-696.4],[1572.4,-698.9],[1570.4,-703.3]],
  yard:[[1563.5,-691.8],[1562.7,-693.6],[1562.4,-694.1],[1560.6,-697.9],gatePoint(0,-6.8)],
  north:[gatePoint(-13,0),gatePoint(-13,-6.8),gatePoint(5.8,-6.8)],
};

test('Zelenobranská and its covered side lane, CZ 0_-1',async context=>{
  const {city,world,terrain,meshes,mats}=await load(context);
  const gates=meshes.filter(m=>m.material===mats.landmark);
  const ray=new Raycaster(new Vector3(),new Vector3(0,-1,0),0,3);
  for (const [name,route] of Object.entries(routes)) await context.test(name,()=>{
    let checked=0;
    for (let i=1;i<route.length;i++) {
      const [a,b]=route[i-1], [c,d]=route[i], len=Math.hypot(c-a,d-b);
      const dx=(c-a)/len, dz=(d-b)/len;
      for(const offset of [-.38,0,.38]) {
        let prev;
        for(let distance=0;distance<len;distance+=.2) {
          const x=a+dx*distance-dz*offset, z=b+dz*distance+dx*offset;
          const where=name+' '+x.toFixed(2)+', '+z.toFixed(2);
          const y=world.walkY(x,z);
          assert.equal(blocked(world,x,z,y),false,'player blocked at '+where);
          assert.equal(world.buildingHitAt(x,y+1.6,z)?._id,undefined,'wall at '+where);
          assert.equal(world.supportY(x,z,y+INTERIOR.stepUp),y,'support at '+where);
          // Only the new setts support wheels. The original footway
          // beyond the west seam still follows ordinary footway rules.
          const setts=gatePavingY(city,terrain,x,z);
          if (setts!=null) assert.equal(world.surfaceY(x,z,y).y,y,'wheel level at '+where);
          assert.ok(prev===undefined || Math.abs(y-prev)<.035,'step at '+where);
          prev=y;
          if(checked++%4) continue;
          ray.ray.origin.set(x,y+1,z);
          const hit=ray.intersectObjects(meshes,false)[0];
          assert.ok(hit && Math.abs(hit.point.y-y)<(setts==null ? .012 : .006),'floor mismatch at '+where+' '+(hit?.point.y-y));
          assert.equal(hit.object.geometry.attributes.surf?.getX(hit.face.a),SURF.cobble,'material at '+where);
        }
      }
    }
    assert.ok(checked>150);
  });
  await context.test('no grass between the frontages, across both chunk seams',()=>{
    const mask=new GrassMask(city,null,terrain);
    for(const key of ['12,-6','13,-6','13,-7']) mask._build(key);
    for(let s=-15;s<=45;s+=.5) for(const t of [-3.45,0,3.98]) {
      assert.equal(mask.heightAt(...gatePoint(s,t)),0,'grass at '+[s,t]);
    }
    for(const t of [-6.6,6.6]) for(let s=-14;s<6;s++)
      assert.equal(mask.heightAt(...gatePoint(s,t)),0,'grass at '+[s,t]);
  });
  await context.test('masonry beside and over each opening',()=>{
    for(const [s,t] of [[-6,0],[5,0],[-6.3,6.65],[7,6.9],[11.1,5.6]]) {
      const [x,z]=gatePoint(s,t), y=world.walkY(x,z);
      const overhead=world.buildingHitAt(x,y+6,z);
      assert.ok(overhead && landmarkOf(overhead),'missing overhead solid '+s);
      const up=new Raycaster(new Vector3(x,y+1.6,z),new Vector3(0,1,0),0,5);
      const vault=up.intersectObjects(gates,false)[0];
      assert.ok(vault && vault.distance>.8,'vault height '+s);
    }
    for (const [s,t] of [[-6,-3.3],[-6,3.3],[5,-3],[5,3],[-6,5],[-6,8.35],
      [7,5.2],[5.65,8.7],[12.8,5.2],[7,11],[16,-6],[-8,10.5]]) {
      const [x,z]=gatePoint(s,t), y=world.walkY(x,z);
      assert.ok(world.buildingHitAt(x,y+1.5,z),'missing wall '+[s,t]);
      assert.ok(blocked(world,x,z,y),'walked through wall '+[s,t]);
    }
  });
  await context.test('frontage retains the house, shared roof and reachable entrance',()=>{
    const wings=city.buildings.filter(f=>landmarkOf(f)?.id==='brana-podloubi');
    assert.equal(wings.length,2);
    const front=wings.find(f=>f._gateCorner), home=city.buildings.find(f=>f._gateRoof);
    assert.equal(city.buildings.filter(f=>f._id===front._id).length,1);
    const area=o=>Math.abs(polygonArea(o));
    assert.ok(Math.abs(area(home.o)+area(front.o)-area(home._gateRoof))<.001);
    const plan=buildingPlan(home,city.roads,city.buildings,world._base(home));
    assert.equal(plan.floors.length,3);
    const {x,z,nx,nz}=plan.entrance;
    assert.equal(blocked(world,x+nx,z+nz,world.walkY(x+nx,z+nz)),false);
    assert.equal(gatePavingY({chunkIndex:new Map()},terrain,1560.6,-697.9),null);
    assert.equal(gatePavingY(city,terrain,...gatePoint(10,12)),null);
  });
});
