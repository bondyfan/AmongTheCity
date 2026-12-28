import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
register(new URL('./three-alias.mjs',import.meta.url));

const T=await import('three');
const { attachCabin,detachCabin,VEHICLE_KINDS,eyeAnchor,Vehicles }=await import('../js/vehicles.js');
const { seat }=await import('../js/driver-optics.js');
const { WindowViews }=await import('../js/webgpu/window-views.js');
const { WindowPass }=await import('../js/webgpu/window-pass.js');
const { SceneDraws }=await import('../js/webgpu/scene.js');

function setup(kind) {
  const scene=new T.Scene(), mesh=new T.Group();
  mesh.userData.body=new T.Group();
  mesh.add(mesh.userData.body);
  scene.add(mesh);
  const car={kind,mesh,speed:0}, cabin=attachCabin(car);
  seat(car,.016);
  const camera=new T.PerspectiveCamera(68,16/9,.15,2000);
  const vp=new T.Matrix4();
  function look(yaw=0) {
    scene.updateMatrixWorld();
    camera.position.copy(eyeAnchor(car)).applyMatrix4(cabin.matrixWorld);
    camera.quaternion.setFromRotationMatrix(cabin.matrixWorld);
    camera.rotateY(yaw);
    camera.rotateX(-.126);
    camera.updateMatrixWorld();
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  }
  look();
  return {car,cabin,camera,vp,look,lens:cabin.userData.rearLens};
}

test('all passenger cabins fit the entire glass above the road at the seated eye',t=>{
  t.after(()=>seat(null));
  for(const kind of [...VEHICLE_KINDS,'hatch','sedan','suv','kombi']) {
    const {car,cabin,camera,lens}=setup(kind);
    if(['van','truck','semi','bus','trolleybus'].includes(kind)) {
      assert.equal(lens,undefined);
      detachCabin(car);
      continue;
    }
    assert.ok(lens && lens.parent.name==='Interior mirror',kind);
    assert.equal(cabin.getObjectByName('Driver rain').material.depthTest,true);
    const {position,uv}=lens.geometry.attributes, s=cabin.userData.spec;
    for(let i=0;i<position.count;i++) {
      const p=new T.Vector3().fromBufferAttribute(position,i);
      const windscreen=s.cowlZ+(p.y-s.scrY)*(s.hdrZ-s.cowlZ)/(s.roofY-s.scrY);
      assert.ok(p.z>windscreen && p.y<s.roofY,kind);
      p.applyMatrix4(lens.matrixWorld).project(camera);
      assert.ok(Math.abs(p.x)<.54 && p.y>.45 && p.y<.92 && Math.abs(p.z)<1,kind+' '+p.toArray());
      assert.equal(Math.sign(uv.getX(i)-.5),Math.sign(position.getX(i)-position.getX(0)));
    }
    const hit=new T.Raycaster(camera.position,new T.Vector3().fromBufferAttribute(position,0)
      .applyMatrix4(lens.matrixWorld).sub(camera.position).normalize());
    assert.equal(hit.intersectObject(lens.parent)[0]?.object.id,lens.id,kind);
    detachCabin(car);
    assert.equal(cabin.userData.rearLens,undefined);
    assert.equal(cabin.getObjectByName('Interior mirror'),undefined);
  }
});

test('the near plane clears the complete body including overhang, badges and spare wheel',t=>{
  t.after(()=>seat(null));
  const fleet=new Vehicles(new T.Scene());
  for(const kind of VEHICLE_KINDS) {
    const car=fleet.add(kind,0,0,0,0x236ab2);
    const bounds=new T.Box3().setFromObject(car.mesh,true);
    const cabin=attachCabin(car);
    seat(car,.016);
    const lens=cabin.userData.rearLens;
    if(lens) assert.ok(lens.userData.tailZ>bounds.max.z,kind);
    detachCabin(car);
    fleet.remove(car);
  }
});

test('the rear frustum follows the body on a turn and a grade, preserving left and right',t=>{
  t.after(()=>seat(null));
  const {car,cabin,camera,lens,vp,look}=setup('octavia');
  const w=new WindowViews();
  car.mesh.position.set(123987,421,-56000);
  for(const heading of [0,.9,Math.PI,-1.7]) {
    car.mesh.rotation.set(.16,heading,-.11,'YXZ');
    look(.08);
    w.prepare(camera,vp,{preset:'low'},lens,1920);
    assert.equal(w.active[0],w.rear);
    assert.equal(w.rear.width,256);
    const world=(x,y,z)=>new T.Vector3(x,y,z).applyMatrix4(cabin.matrixWorld);
    const ndc=p=>p.clone().sub(camera.position).applyMatrix4(w.rear.matrix);
    for(const x of [-3,3]) {
      const p=world(x,.8,11);
      assert.equal(Math.sign(ndc(p).x),Math.sign(x));
      assert.ok(ndc(world(x,1.3,11)).y>ndc(p).y);
      assert.ok(Math.abs(ndc(world(x,.8,7)).x)>Math.abs(ndc(p).x));
      assert.equal(w.sphereMask(new T.Sphere(p,1)),1);
    }
    for(const z of [-8,0,cabin.userData.spec.K.len/2,90])
      assert.equal(w.rear.frustum.containsPoint(world(0,1,z)),false);
    assert.equal(w.intersects(lens),0);
  }
});

test('only a visible occupied lens spends a pass, re-entry and replacement refresh immediately',t=>{
  t.after(()=>seat(null));
  const {camera,lens,vp,look,car}=setup('tesla');
  const d=new SceneDraws(),w=d.windows;
  const due=(l,time)=>w.rear.prepare(l,camera,vp,'medium',1152,time);
  assert.ok(due(lens,0));
  assert.ok(!due(lens,10));
  assert.equal(w.rear.lens,lens);
  assert.ok(due(lens,70));
  look(1.45);
  assert.ok(!due(lens,71));
  assert.equal(w.rear.lens,null);
  look();
  assert.ok(due(lens,72));
  d.count=d.boneCount=0;
  d.instance(lens,lens.geometry,lens.material,0,camera.position);
  assert.equal(d.instances[27],17);
  assert.equal(d.instances[36],-w.rear.width);
  assert.equal(d.boneCount,0);
  const next=setup('fabia');
  assert.equal(car.mesh.userData.cabin.userData.rearLens,undefined);
  assert.ok(w.rear.prepare(next.lens,next.camera,next.vp,'medium',1152,73));
  assert.equal(w.rear.lens,next.lens);
  detachCabin(next.car);
  w.prepare(next.camera,next.vp,{preset:'high'},next.lens);
  assert.equal(w.active.length,0);
  assert.equal(w.rear.lens,null);
});

test('the rear viewport has a dedicated aligned copy after both window images',t=>{
  t.after(()=>seat(null));
  const {camera,lens,vp}=setup('bmw');
  const windows=new WindowViews();
  windows.prepare(camera,vp,{preset:'custom',customBase:'high'},lens,3840);
  const pass={setBindGroup(){},end(){},setPipeline(p){assert.equal(p,2)},
    setViewport(...args){assert.deepEqual(args,[0,0,512,128,0,1])}};
  const encoder={beginRenderPass:()=>pass,copyTextureToBuffer(a,b,size){
    assert.deepEqual(size,[512,128]);
    assert.equal(b.offset,2*768*384*4);
    assert.equal(b.bytesPerRow,512*4);
  }};
  const layer=Object.assign(Object.create(WindowPass.prototype),{pipelines:[0,1,2],
    device:{queue:{writeBuffer(b,k,p){assert.equal(p.byteLength,128)}}}});
  layer.render(encoder,{draws:{windows,lenses:{count:0}},batch(){}});
  assert.equal(windows.active.length,1);
});
