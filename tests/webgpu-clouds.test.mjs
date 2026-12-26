import { register } from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';
register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { Clouds, cloudFields, CLOUD_RANGES }=await import('../js/clouds.js');
const { CloudVolumes }=await import('../js/webgpu/cloud-volumes.js');
const { STRIDE }=await import('../js/webgpu/scene.js');
const { climate }=await import('../js/climate.js');
const camera=new T.PerspectiveCamera(60,16/9,.2,11000);
const all={intersectsSphere:()=>true};
const sun=new T.Vector3(-.346,.836,.426);

test('volume bounds, sorting and tiling survive all draw distances and camera heights',()=>{
  const field=new Clouds(new T.Scene());
  const volumes=new CloudVolumes();
  assert.equal(cloudFields.get(field.mesh),field);
  for(const dist of Object.keys(CLOUD_RANGES)) {
    field.setDist(dist);
    for(const altitude of [222,1350,1850,2650,4300]) {
      camera.position.set(-95566,altitude,-6134);
      const n=volumes.collect(field,camera,all,1);
      assert.ok(n>0&&n<=field.clusters.length);
      const data=new Float32Array(STRIDE*n);
      volumes.pack(data,0,STRIDE,field,camera.position);
      for(let j=0;j<n;j++){
        const v=volumes.visible[j];
        const k=j*STRIDE;
        assert.ok(v.distance<field.range && v.distance<field.field);
        assert.ok(j===0 || v.distance<=volumes.visible[j-1].distance);
        assert.ok(v.fade>0 && v.fade<=1);
        assert.ok(data[k+1]+altitude-data[k+5]>752);
        assert.ok(Math.abs(data[k+8]**2+data[k+9]**2-1)<1e-6);
        assert.ok(data[k+10]>=0 && data[k+10]<8);
      }
      camera.position.x+=field.period;
      camera.position.z-=field.period;
      const wrapped=new Float32Array(STRIDE*n);
      assert.equal(volumes.collect(field,camera,all,1),n);
      volumes.pack(wrapped,0,STRIDE,field,camera.position);
      assert.deepEqual(wrapped,data);
    }
  }
});

test('a fly-through keeps the same cloud, even with the camera at its centre',()=>{
  const field=new Clouds(new T.Scene());
  const v=new CloudVolumes(), cl=field.clusters[0];
  const frustum=new T.Frustum();
  camera.position.set(cl.x,cl.y,cl.z);
  field.update(0,camera,sun);
  for(const yaw of [0,.5,1.3,Math.PI,4.7]) {
    camera.rotation.y=yaw;
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    v.collect(field,camera,frustum,0);
    const here=v.pool[0];
    assert.ok(v.visible.includes(here));
    camera.position.y+=here.y;
    assert.ok(here.fade>.5);
    assert.ok(Math.abs(here.y)<here.ry);
  }
  const {x,z,rx,ry}=v.pool[0];
  const previous=climate.wind;
  try {
    climate.wind=1;
    field.update(1,camera,sun);
    v.collect(field,camera,frustum,0);
    assert.ok(Math.abs(v.pool[0].x-x-2.7)<1e-8);
    assert.ok(Math.abs(v.pool[0].z-z-.95)<1e-8);
    v.collect(field,camera,frustum,.88);
    assert.ok(v.pool[0].rx>rx && v.pool[0].ry>ry);
  } finally { climate.wind=previous; }
});

test('volume batches preserve the sky palette, night and local light without mutating sprites',()=>{
  const field=new Clouds(new T.Scene());
  const volumes=new CloudVolumes();
  camera.position.set(1332,222,-600);
  for (const [night,storm] of [[0,0],[.5,.4],[1,.88]]) {
    field.update(0,camera,sun,night,storm);
    const source=field.mesh.geometry.attributes.iCol.array;
    const before=source.slice();
    const count=volumes.collect(field,camera,all,storm);
    const out=new Float32Array((count+2)*STRIDE);
    volumes.pack(out,STRIDE,STRIDE,field,camera.position,()=>.125);
    assert.equal(out[STRIDE+11],.125);
    assert.equal(out[STRIDE+12],Math.fround(field.lit.r));
    assert.equal(out[STRIDE+16],Math.fround(field.shade.r));
    assert.equal(out[0],0);
    assert.equal(out[(count+1)*STRIDE],0);
    if(night===1)assert.ok(out[STRIDE+12]<.001);
    assert.deepEqual(source,before);
  }
});

test('switching Low changes the density atlas without moving or replacing the sky',async()=>{
  const { SceneDraws }=await import('../js/webgpu/scene.js');
  const { compactSize,volumeSize }=await import('../js/webgpu/cloud-shader.js');
  const scene=new T.Scene(),field=new Clouds(scene),draws=new SceneDraws();
  const eye=new T.PerspectiveCamera(60,16/9,.2,11000);
  eye.position.set(1332,1170,-600);
  field.update(0,eye,sun);
  const frame={scene,camera:eye,renderer:{info:{render:{frame:0}}},settings:{},sky:{},climate};
  let first;
  for (const preset of ['high','low','medium']) {
    frame.settings.preset=preset;
    draws.prepare(frame);
    assert.equal(draws.blended.length,1);
    const batch=draws.blended[0];
    assert.ok(batch.volume && batch.count>0);
    assert.equal(batch.compact,preset==='low');
    const packed=draws.instances.slice(0,batch.count*STRIDE);
    first ??= packed;
    assert.deepEqual(packed,first);
  }
  for(const size of [compactSize,volumeSize]) assert.ok(size.every(n=>n%4===0));
  assert.ok(compactSize.every((n,i)=>n<volumeSize[i]));
});

test('the cruise deck receives the route clock, sun, horizon and progress in aircraft space',async()=>{
  const { cruiseDeck }=await import('../js/flight-cruise.js');
  const { SceneDraws }=await import('../js/webgpu/scene.js');
  const scene=new T.Scene(),deck=cruiseDeck(scene);
  const object=scene.children.find(o=>o.material.userData.flightSurface==='cruiseClouds');
  assert.ok(object&&!object.visible);
  const u=object.material.uniforms;
  u.time.value=62;
  u.progress.value=.375;
  u.track.value.set(-1,0);
  u.sun.value.copy(sun);
  u.night.value=.125;
  u.horizon.value.setRGB(.25,.5,.75);
  const draws=new SceneDraws();
  draws.count=0;
  object.position.set(1320,10478,-2255);
  object.updateMatrixWorld();
  draws.instance(object,object.geometry,object.material,0,new T.Vector3(1320,10700,-2255));
  const data=draws.instances;
  assert.equal(data[13],-222);
  assert.deepEqual([...data.slice(16,20)],[-1,0,62,.375]);
  assert.equal(data[23],.125);
  assert.deepEqual([...data.slice(24,27)],[.25,.5,.75]);
  assert.deepEqual([...data.slice(28,31)],sun.toArray().map(Math.fround));
  deck.dispose();
});

test('wing-height billows rotate around the aircraft and fade before a bank wraps',()=>{
  const volumes=new CloudVolumes();
  const mesh=new T.InstancedMesh(new T.PlaneGeometry(),new T.ShaderMaterial({
    uniforms:{tint:{value:new T.Color(.9,.8,.6)}},
  }),2);
  mesh.position.set(100000,10700,-95500);
  mesh.rotation.y=Math.PI/2;
  mesh.updateMatrixWorld();
  camera.position.copy(mesh.position);
  mesh.setMatrixAt(0,new T.Matrix4().makeScale(130,57,.75).setPosition(14,15,-42));
  mesh.setMatrixAt(1,new T.Matrix4().makeScale(135,62,0).setPosition(0,0,-660));
  assert.equal(volumes.collectFlight(mesh,camera,all),1);
  const v=volumes.visible[0];
  assert.deepEqual([v.x,v.y,v.z,v.fade],[-42,15,-14,.75]);
  assert.equal(volumes.lit.g,.8);
  assert.equal(volumes.shade.g,.8*.43);
});
