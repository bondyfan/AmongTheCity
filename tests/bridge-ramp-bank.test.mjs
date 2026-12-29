import test from 'node:test';
import assert from 'node:assert/strict';
import { localWorld } from './bridge-world.mjs';
import { pointOn, nearestOnWay } from '../js/corridorgeom.js';
import { roadGradeY } from '../js/geo.js';
import { LAYER_Y } from '../js/config.js';

const { driveStep, kindOf } = await import('../js/vehicles.js');
const { makeMaterials, buildChunkMeshes } = await import('../js/meshes.js');
const { Raycaster, Vector3 } = await import('three');
const { len, wid } = kindOf('octavia');
const dt=1/60;

test('Kyjevská: tyres climb the grass from Štrossova and cannot enter the high fill', async t=>{
  const world = await localWorld(t,['0,-1','0,0'],{x:2392,z:-118});
  const { city,terrain }=world;
  const bridge=city.chunkIndex.get('19,-1').roads.find(r=>r.br && r.d && r.n==='Kyjevská');
  const ramp=bridge._ap1.road;
  assert.equal(ramp._home,'19,-2');
  const mats={...makeMaterials(),terrain,trees:false,lamps:false,facades:false};
  const group=buildChunkMeshes(city,19,-2,mats,'roads');
  group.updateMatrixWorld(true);
  const mesh=group.children.find(m=>m.userData.streetEnd!=null);
  const ray=new Raycaster(new Vector3(),new Vector3(0,-1,0));
  const aim=(s,offset,target)=>{
    const p=pointOn(ramp,s), goal=pointOn(ramp,target);
    const x=p.x-p.tz*offset, z=p.z+p.tx*offset;
    return {x,z,y:world.surfaceY(x,z,220.8).y,len,wid,kind:'octavia',
      heading:Math.atan2(x-goal.x,z-goal.z),speed:6,steer:0,offroad:0,damage:0};
  };
  for (const sign of [-1,1]) {
    // Let the game solve both wheel and centre contact without a loaded mesh.
    // Compare the result independently with the visible triangles.
    const car=aim(72,sign*6.9,45);
    let grass=0;
    for (let i=0;i<320 && nearestOnWay(ramp,car.x,car.z).s>45;i++) {
      const before=car.y;
      driveStep(car,{gas:.12,steer:0,brake:0},dt,world,[]);
      assert.ok(!car.air && !car.impactV && Math.abs(car.y-before)<.1);
      if (world.surfaceY(car.x,car.z,car.y).road) continue;
      grass++;
      ray.ray.origin.set(car.x,230,car.z);
      const hit=ray.intersectObject(mesh,false)[0];
      assert.ok(hit && Math.abs(car.y-hit.point.y)<.085,'tyres off the grass at '+car.z);
    }
    assert.ok(grass>20 && Math.abs(car.y-roadGradeY(ramp,45,terrain)-LAYER_Y.road)<.06);
    const wall=aim(30,sign*9,30);
    for (let i=0;i<90 && !wall.impactV;i++) driveStep(wall,{gas:.4,steer:0,brake:0},dt,world,[]);
    assert.ok(wall.impactV>2 && nearestOnWay(ramp,wall.x,wall.z).d>ramp.w/2+len/2);
    assert.ok(wall.y<221);
  }
  // Both flanking streets still pass alongside the retaining walls.
  for (const r of city.chunkIndex.get('19,-2').roads.filter(r=>r.n==='Štrossova' && r.w===8)) {
    for (let s=1;s<r._len;s+=1) {
      const p=pointOn(r,s), d=nearestOnWay(ramp,p.x,p.z);
      if (d.d>8 || d.s<1 || d.s>64) continue;
      const y=roadGradeY(r,s,terrain)+LAYER_Y.road;
      assert.ok(Math.abs(world.surfaceY(p.x,p.z,y).y-y)<.08);
      for (const offset of [-.85,.85]) {
        const probe={x:p.x-p.tz*offset,z:p.z+p.tx*offset};
        assert.equal(world.collide(probe,.5,{wholeCarBarriers:true,y:y+.3}),false);
      }
    }
  }
});
