import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const {makeBirdMesh,birdClock}=await import('../js/birdmodel.js');
const {SceneDraws,STRIDE}=await import('../js/webgpu/scene.js');
const {ResourceCache,packVertices}=await import('../js/webgpu/geometry.js');
const {BIRD}=await import('../js/webgpu/birds.js');

test('all wing stations and feather zones reach the standard 48 byte vertex layout intact',()=>{
  const {mesh}=makeBirdMesh(1);
  const a=mesh.geometry.attributes, packed=packVertices(a);
  assert.equal(packed.byteLength,a.position.count*48);
  for (let i=0;i<a.position.count;i++) {
    assert.equal(packed[i*12+3],a.aWing.getZ(i));
    assert.equal(packed[i*12+8],a.aWing.getX(i));
    assert.equal(packed[i*12+9],a.aWing.getY(i));
  }
});

test('WebGPU keeps independent poses through batch thresholds, distant views and hidden rows',t=>{
  const {mesh,flap,kind}=makeBirdMesh(64);
  const view=new T.PerspectiveCamera(54,1,.05,500), scene=new SceneDraws();
  const cache=new ResourceCache(), uploads=[];
  t.after(()=>{cache.dispose();delete globalThis.GPUBufferUsage;birdClock.value=0});
  globalThis.GPUBufferUsage={VERTEX:1,INDEX:2,COPY_DST:4};
  const device={createBuffer:({size})=>({size,destroy(){}}),queue:{writeBuffer:(b,o,v)=>uploads.push(v)}};
  const m=new T.Matrix4(), eye=view.position;
  for(let i=0;i<64;i++){
    mesh.setMatrixAt(i,m.makeTranslation(0,0,-1-i*.1));
    flap.setXYZW(i,i*.3,i/64,1-i/70,i*.01);
    kind.setX(i,i%3 ? i%6+1 : -(i%6+1));
  }
  mesh.setMatrixAt(3,m.makeScale(0,0,0));
  mesh.setMatrixAt(5,m.makeTranslation(0,0,4)); // only visible in the glass
  for(const [count,distance,mirror] of [[1,0,false],[9,0,true],[24,70,false],[64,140,false],[64,2,true],[8,0,false]]) {
    mesh.count=count;
    eye.z=distance;
    view.updateMatrixWorld();
    scene.cameraView.setFromProjectionMatrix(m.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse));
    scene.windows.eye.copy(eye);
    scene.windows.active=mirror ? [{normal:new T.Vector3(0,0,1),offset:0,frustum:new T.Frustum(),draws:[]}] : [];
    scene.count=1;
    scene.opaque.length=0;
    flap.setX(7,flap.getX(7)+.75); // the instance matrix does not change
    birdClock.value+=.25;
    scene.collect(device,cache,mesh,mesh.geometry,mesh.material,null,view,true,false,false,+mirror);
    assert.equal(scene.opaque.length,1);
    const draw=scene.opaque[0];
    if(mirror) assert.equal(scene.windows.active[0].draws[0],draw);
    assert.equal(draw.kind,BIRD);
    assert.equal(draw.first,1);
    assert.ok(!draw.retained);
    let rows=0;
    for(let i=0;i<count;i++){
      if(i===3 || (i===5 && !mirror && !distance)) continue;
      const k=(draw.first+rows++)*STRIDE;
      assert.equal(scene.instances[k+27],BIRD);
      assert.deepEqual(scene.instances.slice(k+28,k+32),flap.array.slice(i*4,i*4+4));
      assert.equal(scene.instances[k+36],kind.getX(i));
      assert.equal(scene.instances[k+37],birdClock.value);
    }
    assert.equal(draw.count,rows);
    assert.equal(scene.count,1+rows);
    cache.advance();
  }
  assert.equal(uploads.length,2,'one immutable vertex/index pair across changing poses');
});
