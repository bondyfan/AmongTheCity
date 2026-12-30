import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import './car-canvas.mjs';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const {buildCar}=await import('../js/cardetail.js');
const {makeCarMesh,cabinSpec}=await import('../js/vehicles.js');
const {BUS_FLOOR,TRANSIT_BODY}=await import('../js/transitbody.js');
const {glassFor}=await import('../js/driver-pose/glazing.js');
const {saloon}=await import('../js/transit/saloon.js');
const {installDummies}=await import('../js/characters/dummy.js');
installDummies();

const material=new T.MeshBasicMaterial({side:T.DoubleSide});
const alongX=new T.Vector3(-1,0,0);
const down=new T.Vector3(0,-1,0);
const cast=(mesh,x,y,z,dir,far)=>new T.Raycaster(new T.Vector3(x,y,z),dir,0,far).intersectObject(mesh);

for (const kind of ['bus','trolleybus']) {
  const spec=cabinSpec(kind), K=spec.K;
  const {doors,halfWidth}=TRANSIT_BODY[kind];
  test(kind+': six glazed leaves and the saloon align with the scheduled doors',()=>{
    const car=makeCarMesh(0xb5271f,kind,1).group;
    assert.equal(car.userData.fleetIndex,undefined);
    const geom=car.userData.carState.body.geometry;
    const glass=glassFor(geom,spec);
    assert.equal(glass.count,19);
    assert.ok(glass.spans.every(Number.isFinite));
    const panes=geom.userData.panes.filter(p=>p.saloon && p.poly.some(([,y])=>y<.7));
    assert.equal(panes.length,6);
    for(const [name,d] of Object.entries(doors)) {
      const centre=d-K.len/2, half=halfWidth[name];
      const leaves=panes.filter(p=>p.poly.every(([z])=>Math.abs(z-centre)<half));
      assert.equal(leaves.length,2,name);
      assert.ok(leaves[0].poly.every(([z])=>z<centre));
      assert.ok(leaves[1].poly.every(([z])=>z>centre));
    }
  });

  test(kind+': trim leaves each tyre exposed at both levels of detail',()=>{
    const {near,far}=buildCar(kind,K);
    for (const body of [near,far]) {
      const mesh=new T.Mesh(body.detail,material);
      for(const axle of [-K.axle,K.axle]) {
        for(const z of [-.21,0,.21]) for(const y of [.5,.65,.74]) {
          const hits=cast(mesh,2,y,axle+z,alongX,4);
          assert.ok(!hits.some(hit=>Math.abs(hit.point.x)>K.wid/2-.012),
            'trim over wheel at '+[y,axle+z]);
        }
      }
      for(const light of [body.indicator,body.head,body.tail,near.brake])
        assert.ok(light.index.count>0 && light.attributes.position.array.every(Number.isFinite));
    }
    assert.ok(far.detail.index.count<near.detail.index.count);
  });

  test(kind+': every entrance connects to a continuous level aisle',t=>{
    const root=new T.Group();
    const riders=saloon(root,0,kind);
    t.after(()=>riders.forEach(rider=>rider.dispose()));
    const seats=root.getObjectByName('Transit seats');
    assert.equal(riders.length,2);
    for (const rider of riders)
      assert.ok(rider.parts.kneeL.rotation.x< -1.3,'rider feet tucked below the knees');
    for(const d of Object.values(doors)) {
      const z=d-K.len/2;
      for(const dz of [-.23,0,.23]) {
        for(const y of [.6,1.1,1.9])
          assert.equal(cast(seats,1.3,y,z+dz,alongX,1.3).length,0,'obstructed entrance');
        const step=cast(seats,1.08,1,z+dz,down,1)[0];
        assert.ok(step && Math.abs(step.point.y-BUS_FLOOR)<1e-5);
      }
    }
    for(let z=doors.front-K.len/2;z<K.len/2-.42;z+=.15) {
      const floor=cast(seats,0,2.4,z,down,2.1)[0];
      assert.ok(floor && Math.abs(floor.point.y-BUS_FLOOR)<1e-5,'aisle at '+z);
    }
  });
}
