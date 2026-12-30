import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import './car-canvas.mjs';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const {scheduledPaint}=await import('../js/transit/fleet.js');
const {Vehicles,cabinSpec}=await import('../js/vehicles.js');
const {glassFor}=await import('../js/driver-pose/glazing.js');
const {doorPose}=await import('../js/transit/doors.js');
const {doorsOf,OPEN_TIME,CLOSE_TIME}=await import('../js/transitbody.js');
const {SceneDraws}=await import('../js/webgpu/scene.js');
const {installDummies}=await import('../js/characters/dummy.js');
installDummies();
const red=0xb5271f;
const white=scheduledPaint({_route:{nw:'MHD Pardubice'}},12,red);

for (const [kind,color] of [['bus',white],['bus',red],['trolleybus',red]]) {
  test('only the standing '+kind+' ('+color.toString(16)+') folds its three pairs of leaves',()=>{
    const scene=new T.Scene(), vehicles=new Vehicles(scene);
    const camera=new T.PerspectiveCamera(60,1,.05,160);
    const car=vehicles.add(kind,0,-8,0,color,1);
    car.ai={fixed:{},atStop:2,standT:.17};
    camera.position.set(6,1.8,-8);
    camera.lookAt(0,1.6,-8);camera.updateMatrixWorld(true);
    const frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    const draws=new SceneDraws(),crew=draws.seats.crew;
    const hull=car.mesh.userData.carState.body;
    const shared=glassFor(hull.geometry,cabinSpec(kind));
    vehicles.update(.016);scene.updateMatrixWorld(true);
    let frame=0;
    function tick(left) {
      doorPose(car,left);
      crew.prepare(scene,camera,frustum,null,{preset:'medium'},++frame);
      draws.count=draws.boneCount=0;
      draws.instance(hull,hull.geometry,hull.material,0,camera.position);
      return crew.active.get(hull);
    }
    const e=tick(4);
    assert.ok(e?.shown && e.doors?.group.visible);
    assert.equal(e.doors.leaves.length,6);
    const angle=e.doors.leaves[1].m.rotation.y;
    assert.ok(angle>0 && angle<1);
    const open=glassFor(hull.geometry,cabinSpec(kind),e.openings);
    assert.notEqual(open.geo,shared.geo);
    assert.ok(open.spans.every(Number.isFinite));
    for (const [i,z] of Object.values(doorsOf(car)).entries()) {
      const centre=z-car.len/2;
      assert.ok(open.spans[i*80+8]<centre-.4 && open.spans[i*80+9]>centre+.4);
    }
    assert.equal(glassFor(hull.geometry,cabinSpec(kind)),shared,'closed hull remains shared');
    car.ai.standT=1;
    tick(3);
    assert.ok(e.doors.leaves[1].m.rotation.y>1.5);
    assert.equal(e.cabin.userData.doorCards[1],null);
    assert.equal(e.riders.length,2);
    // At full opening the leaves must park inside the jambs. Neither the
    // passenger seat nor a full-width firewall may cross the front step.
    for (const {m,z} of e.doors.leaves) {
      assert.ok(Math.abs(m.position.z-z)>.46);
      assert.ok(m.position.x<car.wid/2-.2);
    }
    const z=doorsOf(car).front-car.len/2;
    for (const m of e.cabin.children) {
      const box=new T.Box3().setFromObject(m);
      const local=e.root.worldToLocal(new T.Vector3(0,0,0));
      box.translate(local);
      assert.ok(box.max.x<-.21 || box.min.y>2.42 || box.max.z<z-.31 || box.min.z>z+.31);
    }
    tick(.2);
    assert.ok(e.doors.leaves[1].m.rotation.y<1);
    car.speed=2;
    tick(.2);
    assert.ok(!e.doors.group.visible);
    assert.equal(e.glass.geometry,shared.geo);
    car.speed=0;
    car.ai.atStop=-1;
    tick(0);
    assert.ok(!e.doors.group.visible);
    vehicles.remove(car);
    crew.dispose();
  });
}

test('one pneumatic release and one closing sound per call, even across many frames',()=>{
  const car={speed:0,ai:{fixed:{},atStop:1,standT:0}};
  const cues=[];
  const step=(t,left)=>{ car.ai.standT=t; doorPose(car,left,null,(_,close)=>cues.push(close)); };
  for (let i=1;i<500;i++) step(i/100,5-i/100);
  assert.deepEqual(cues,[false,true]);
  step(0,0);
  car.ai.atStop=2;
  step(OPEN_TIME+1,3);
  assert.deepEqual(cues,[false,true],'no late blast when streaming an open door');
  step(4.5,CLOSE_TIME-.02);
  car.ai.atStop=3;
  step(.02,5);
  assert.deepEqual(cues,[false,true,true,false]);
  car.ai.stolen=true;
  step(4.5,.5);
  assert.equal(cues.length,4);
});
