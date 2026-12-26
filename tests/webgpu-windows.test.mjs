import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import * as T from '../libs/three.module.js';
register(new URL('./three-alias.mjs',import.meta.url));
const {WindowViews,windowFaces}=await import('../js/webgpu/window-views.js');
const {WindowPass}=await import('../js/webgpu/window-pass.js');
const {Kit,K,LandmarkSink}=await import('../js/landmarkskit.js');
const {landmarkMaterial}=await import('../js/landmarksmat.js');

function hall() {
  const sink=new LandmarkSink(), kit=new Kit(sink,0);
  kit.set(0xa6a6a6,K.clad).wall([-3,0],[3,0],2,3,0,1);
  kit.set(0x224466,K.glassDark).pane([-3,-2,0],[0,-2,0],[0,2,0],[-3,2,0],0,1,2,3);
  kit.set(0x2299bb,K.glass).pane([0,-2,0],[3,-2,0],[3,2,0],[0,2,0],0,1,2,3);
  const object=new T.Mesh(sink.geo(),landmarkMaterial());
  object.position.z=-4;
  new T.Scene().add(object).updateMatrixWorld();
  return object;
}

function prepare(w,receivers,preset='medium',camera=new T.PerspectiveCamera(60,1.7,.1,1000)) {
  camera.updateMatrixWorld();
  for(const object of receivers) w.track(object);
  const vp=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  w.prepare(camera,vp,{preset});
}

test('pane extraction recognises both glass tags and skips cladding, including at a distant world origin',()=>{
  const mesh=hall();
  mesh.position.set(105000,221.3,-65700);
  mesh.rotation.y=Math.PI/2;
  mesh.updateMatrixWorld();
  const panes=windowFaces(mesh,14);
  assert.equal(panes.length,4);
  for(const f of panes) {
    assert.ok(Math.abs(f.n.x-1)<1e-5);
    assert.ok(Math.abs(f.offset+105000)<1e-5);
    assert.ok(Math.abs(f.area-6)<1e-4);
  }
  assert.equal(windowFaces(mesh,14),panes);
  mesh.position.x+=2;
  mesh.updateMatrixWorld();
  assert.ok(Math.abs(windowFaces(mesh,14)[0].offset+105002)<1e-5);
});

test('instance replacement and broken window removal invalidate the plane cache',()=>{
  const mesh=hall(), pool=new T.InstancedMesh(mesh.geometry,mesh.material,2);
  pool.setMatrixAt(0,new T.Matrix4().makeTranslation(0,0,-6));
  pool.setMatrixAt(1,new T.Matrix4().makeTranslation(0,0,-11));
  assert.deepEqual(windowFaces(pool,14).map(f=>f.offset),[6,6,6,6,11,11,11,11]);
  pool.setMatrixAt(0,new T.Matrix4().makeTranslation(0,0,-8));
  pool.instanceMatrix.needsUpdate=true;
  pool.count=1;
  assert.deepEqual(windowFaces(pool,14).map(f=>f.offset),[8,8,8,8]);
  pool.geometry.attributes.uv.array.fill(0);
  pool.geometry.attributes.uv.needsUpdate=true;
  assert.equal(windowFaces(pool,14).length,0);
});

test('a single plane covers multiple panes and sees moving objects behind the eye, never behind the wall',()=>{
  const w=new WindowViews(), glass=hall();
  prepare(w,[glass]);
  assert.equal(w.active.length,1);
  assert.deepEqual([...w.params.slice(0,4)].map(x=>x+0),[0,0,1,4]);
  const car=new T.Mesh(new T.BoxGeometry(1,1,2),new T.MeshStandardMaterial());
  const place=(x,z)=>{car.position.set(x,0,z);car.updateMatrixWorld();return w.intersects(car)};
  assert.equal(place(0,8),1);
  const reflected=()=>car.position.clone().applyMatrix4(w.active[0].matrix);
  assert.ok(Math.abs(reflected().x)<.00001);
  assert.equal(place(4,8),1);
  const x=reflected().x;
  assert.ok(Math.abs(x-w.params[4]*4/(16*1.7*Math.tan(Math.PI/6)))<1e-6);
  assert.equal(place(0,-8),0);
  assert.equal(place(-35,3),0);
  assert.equal(place(0,95),0);
  car.material.transparent=true;
  assert.equal(place(0,4),0);
});

test('tier limits, camera reversal, hidden or detached receivers and toggling cannot leave a stale view',()=>{
  const first=hall(),second=hall(),w=new WindowViews();
  second.position.z=-7;
  second.updateMatrixWorld();
  const receivers=[first,second];
  for(const [tier,count] of [['low',0],['high',2],['ultra',2],['medium',1]]) {
    prepare(w,receivers,tier);
    assert.equal(w.active.length,count);
    assert.equal(w.params[11]>0,count>1);
  }
  const camera=new T.PerspectiveCamera(60,1.7,.1,1000);
  camera.rotation.y=Math.PI;
  prepare(w,receivers,'high',camera);
  assert.equal(w.active.length,0);
  w.enabled=false;
  prepare(w,receivers);
  assert.ok(w.params.every(n=>n===0));
  w.enabled=true;
  first.visible=false;
  second.removeFromParent();
  prepare(w,receivers);
  assert.equal(w.active.length,0);
  assert.equal(w.previous.size,0);
});

test('a replaced chunk or a repaired building loses all nested reflection receivers immediately',()=>{
  const pane=hall(), scene=pane.parent, batch=new T.Group(), w=new WindowViews();
  scene.add(batch);
  batch.add(pane);
  prepare(w,[pane]);
  assert.equal(w.active.length,1);
  batch.visible=false;
  prepare(w,[pane]);
  assert.equal(w.active.length,0);
  batch.visible=true;
  batch.removeFromParent();
  prepare(w,[pane]);
  assert.equal(w.active.length,0);
  scene.add(batch);
  prepare(w,[pane]);
  assert.equal(w.active.length,1);
});

test('two cropped reflections share one target, use distinct buffer regions and reset on the first idle frame',()=>{
  const w=new WindowViews(), first=hall(),second=hall();
  second.position.z=-7;
  second.updateMatrixWorld();
  prepare(w,[first,second],'high');
  const offsets=[],writes=[],pipelines=[];
  const pass={setBindGroup(){},setPipeline(p){pipelines.push(p)},end(){}};
  const encoder={beginRenderPass:()=>pass,copyTextureToBuffer(a,b,[width,height]){
    assert.equal(b.bytesPerRow%256,0);
    assert.equal(b.bytesPerRow,width*4);
    assert.equal(b.offset,offsets.length*height*b.bytesPerRow);
    offsets.push(b.offset);
  }};
  const layer=Object.assign(Object.create(WindowPass.prototype),{pipelines:[0,1],
    device:{queue:{writeBuffer(b,k,p){writes.push([...p])}}}});
  const world={draws:{windows:w},batch(p,draws,shadow,indirect,mirror){
    assert.ok(!shadow && !indirect);
    assert.equal(mirror,w.active[pipelines.at(-1)]);
    assert.equal(draws,w.active[pipelines.at(-1)].draws);
  }};
  layer.render(encoder,world);
  prepare(w,[]);
  layer.render(encoder,world);
  layer.render(encoder,world);
  assert.deepEqual(pipelines,[0,1]);
  assert.equal(offsets.length,2);
  assert.equal(writes.length,2);
  assert.ok(writes[1].every(n=>n===0));
});

test('offscreen wheel pools include only parts visible to the live glass and recover on the next WebGL frame',async()=>{
  const {makeMember,bindMembers,carInstanceStats}=await import('../js/carinstances.js');
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,1.7,.1,1000);
  const w=new WindowViews();
  prepare(w,[hall()],'medium',camera);
  const group=new T.Group(),geo=new T.BoxGeometry(.4,.4,.4),mat=new T.MeshStandardMaterial();
  const members=[0,1,55].map(x=>{
    const mesh=new T.Mesh(geo,mat);
    mesh.position.set(x,0,8);
    group.add(mesh);
    return makeMember(mesh,{key:'wheel',geo,mat},.5);
  });
  bindMembers(group,members);
  scene.add(group);
  scene.updateMatrixWorld();
  try {
    for(const [views,expected] of [[undefined,0],[w,2],[undefined,0]]) {
      scene.onBeforeRender(null,scene,camera,null,views);
      assert.equal(carInstanceStats(scene).drawn,expected);
    }
  } finally {scene.remove(group)}
});

test('instanced home panes and textured walls are receivers, flat roof codes and removed panes are not',()=>{
  const geometry=new T.PlaneGeometry(5,4);
  geometry.setAttribute('aLit',new T.InstancedBufferAttribute(new Float32Array(4),4));
  geometry.setAttribute('aHome',new T.InstancedBufferAttribute(new Float32Array(1),1));
  const mesh=new T.InstancedMesh(geometry,new T.MeshStandardMaterial({transparent:true}),1);
  mesh.setMatrixAt(0,new T.Matrix4().makeTranslation(0,0,-6));
  const scene=new T.Scene(), w=new WindowViews();
  scene.add(mesh);
  scene.updateMatrixWorld();
  prepare(w,[mesh]);
  assert.equal(w.active.length,1);
  assert.equal(w.params[3],6);
  mesh.count=0;
  prepare(w,[mesh]);
  assert.equal(w.active.length,0);
  const wall=new T.PlaneGeometry(5,4);
  wall.setAttribute('uv1',wall.attributes.uv.clone());
  wall.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(12),3));
  const face=new T.Mesh(wall,new T.MeshLambertMaterial());
  face.material.customProgramCacheKey=()=>'atc-facade-homes-clay-v2';
  face.position.z=-6;
  scene.add(face);
  scene.updateMatrixWorld();
  prepare(w,[face]);
  assert.equal(w.active.length,1);
  wall.attributes.uv.array.fill(0);
  wall.attributes.uv.needsUpdate=true;
  prepare(w,[face]);
  assert.equal(w.active.length,0);
});

test('mirrored camera-space projection agrees with a world-space reflection at an oblique facade',()=>{
  const pane=hall(),w=new WindowViews(),eye=new T.Vector3(103500,224,-46200);
  const camera=new T.PerspectiveCamera(54,16/9,.1,1000);
  camera.position.copy(eye);
  pane.rotation.y=.29;
  pane.position.copy(eye).add(new T.Vector3(1,0,-7));
  pane.updateMatrixWorld();
  camera.lookAt(pane.position);
  prepare(w,[pane],'medium',camera);
  assert.equal(w.active.length,1);
  const v=w.active[0],p=new T.Vector3(-3,1,6).add(eye);
  const n=new T.Vector3(...w.params.slice(0,3));
  const rel=p.clone().sub(eye);
  const side=n.dot(rel)+w.params[3];
  const projected=rel.addScaledVector(n,-2*side).add(eye).project(camera);
  const actual=p.applyMatrix4(v.matrix);
  assert.ok(Math.abs(actual.x-(projected.x*w.params[4]+w.params[6]))<1e-5);
  assert.ok(Math.abs(actual.y-(projected.y*w.params[5]+w.params[7]))<1e-5);
});
