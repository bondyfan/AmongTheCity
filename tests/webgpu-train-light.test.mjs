import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import { consist } from '../js/railfleet/fleet.js';
import { TRAIN_BODY, TRAIN_GLASS, trainBeam } from '../js/webgpu/train-light.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { makeCoach }=await import('../js/railcoach.js');
const { trainPassengers }=await import('../js/trainpeople.js');
const { SceneDraws,STRIDE }=await import('../js/webgpu/scene.js');
const { nearby,frameSize }=await import('../js/webgpu/lighting.js');
const { ResourceCache }=await import('../js/webgpu/geometry.js');
const { venueOf,VENUE }=await import('../js/webgpu/venue-data.js');
const { personLight }=await import('../js/webgpu/indoor-people.js');
const { installRide }=await import('../js/trainride.js');
const profile=o=>venueOf(o,o.material);

test('coach shadow boxes never enter the colour pass and still cast a shadow',t=>{
  const cache=new ResourceCache(),saved=globalThis.GPUBufferUsage;
  globalThis.GPUBufferUsage={STORAGE:1,VERTEX:2,INDEX:4,COPY_DST:8};
  t.after(()=>{
    cache.dispose();
    if(saved===undefined)delete globalThis.GPUBufferUsage;
    else globalThis.GPUBufferUsage=saved;
  });
  const gpu={limits:{maxBufferSize:1<<24,maxStorageBufferBindingSize:1<<24},
    createBuffer:({size,usage})=>({size,usage,destroy(){}}),queue:{writeBuffer(){}}};
  for(const spec of [undefined,consist('rychlik')[4],...consist('regiojet').slice(0,2)]){
    const coach=makeCoach({spec});
    coach.lod(2);
    const proxy=coach.model.getObjectByProperty('castShadow',true);
    assert.equal(proxy.material.colorWrite,false);
    const d=new SceneDraws(),camera=new T.PerspectiveCamera();
    d.camera=camera;
    d.count=d.boneCount=0;
    for(const shadow of [false,true]){
      d.collect(gpu,cache,proxy,proxy.geometry,proxy.material,null,camera,true,shadow,true);
      assert.equal(d.opaque.length+d.blended.length+d.reflectors.length,0);
      assert.equal(d.casters.length,Number(shadow));
    }
    coach.dispose?.();
  }
});

test('RegioJet glazing reflects outdoors separately from the lit passenger compartment',()=>{
  const d=new SceneDraws();
  d.count=0;
  for(const spec of consist('regiojet')){
    const coach=makeCoach({spec,first:!spec.index});
    coach.lod(20);
    const mesh=name=>coach.model.getObjectByName(name);
    const glass=mesh('windows'),paint=mesh('shell');
    assert.ok(glass.material.transparent && !glass.material.depthWrite);
    assert.ok(glass.material.roughness<paint.material.roughness);
    for(const surface of [glass,paint,mesh('markings'),mesh('door')].filter(Boolean)){
      assert.equal(surface.receiveShadow,true);
    }
    const start=d.count*STRIDE;
    d.instance(glass,glass.geometry,glass.material,0,new T.Vector3());
    assert.equal(d.instances[start+27],TRAIN_GLASS);
    assert.equal(d.instances[start+39],1);
    assert.equal(profile(glass),null);
    const clear=glass.material;
    coach.lod(80);
    if(spec.passenger){
      assert.equal(glass.material.transparent,false);
      assert.equal(mesh('distant windows').visible,false);
      coach.lod(130);
      assert.equal(mesh('distant windows').visible,true);
      assert.equal(mesh('distant windows').material,glass.material);
      assert.equal(mesh('distant windows').geometry.attributes.uv.count,spec.bays.length*8);
      coach.lod(10);
      assert.equal(mesh('distant windows').visible,false);
    }
    assert.equal(glass.material,clear);
    coach.dispose();
  }
});

test('the 193 has two clear windscreens and unobstructed running lights in both LODs',()=>{
  const v=makeCoach({family:'regiojet',index:0});
  const mesh=name=>v.model.getObjectByName(name);
  const visible=(distance,y,z)=>{
    const eye=v.model.localToWorld(new T.Vector3(distance,1.42,z));
    const target=v.model.localToWorld(new T.Vector3(8.5,y,z));
    const ray=new T.Raycaster(eye,target.sub(eye).normalize());
    const meshes=[];
    v.model.traverseVisible(o=>{if(o.isMesh && o.material.colorWrite)meshes.push(o);});
    return ray.intersectObjects(meshes,false)[0]?.object.name;
  };
  for(const distance of [21,130]){
    v.lod(distance);
    v.model.updateWorldMatrix(true,true);
    v.lamps(false);
    assert.equal(visible(distance,3.21,0),'top lamp');
    for(const side of [-1,1]){
      assert.equal(visible(distance,.907,side*1.071),'lamps');
      if(v.whole) assert.equal(visible(distance,2.52,side*.62),'windows');
    }
    v.lamps(true);
    assert.equal(mesh('top lamp').visible,false);
    assert.ok(mesh('lamps').material.color.r>10*mesh('lamps').material.color.g);
  }
  v.dispose();
});

test('the night beam follows the leading 193 and releases its light slot on reversal',()=>{
  const coach=makeCoach({family:'regiojet'}), lamps=coach.model.getObjectByName('lamps');
  const eye=new T.Vector3(134000,212,-23000), frame=new Float32Array(frameSize);
  const pools={_on:1,pools:{visible:false},beams:{visible:false}};
  coach.group.position.copy(eye);
  coach.group.rotation.y=-Math.PI/2;
  coach.body.rotation.z=.08;
  coach.group.updateMatrixWorld(true);
  const centre=lamps.geometry.boundingSphere.center.clone().applyMatrix4(lamps.matrixWorld);
  function collect(camera) {
    const lights=[];
    if(lamps.userData.trainBeam) trainBeam(lights,lamps,centre,camera);
    return lights;
  }
  const lights=collect(eye);
  assert.equal(nearby(frame,pools,eye,lights),1);
  assert.ok(Math.abs(frame[80]-(centre.x-eye.x))<.1);
  assert.ok(Math.abs(frame[81]-(centre.y-eye.y))<.001);
  assert.ok(frame[88]>.99 && Math.abs(frame[90])<.001 && frame[91]>0);
  assert.equal(nearby(frame,{...pools,_on:0},eye,lights),0);
  assert.equal(collect(eye.clone().addScalar(100)).length,0);
  coach.lamps(true);
  assert.equal(nearby(frame,pools,eye,collect(eye)),0);
  coach.dispose();
});

test('each passenger car lights only near solid surfaces, using the fixture layout of that car',()=>{
  for(const family of ['rychlik','pendolino','regiojet','comfortjet','railjet']){
    for(const spec of consist(family)){
      const coach=makeCoach({spec});
      coach.lod(1);
      const mesh=name=>coach.model.getObjectByName(name);
      for(const name of ['distant','windows','lighting','lamps','steps','shadow']){
        if(mesh(name))assert.equal(profile(mesh(name)),null);
      }
      if(spec.passenger){
        const body=profile(mesh('shell'));
        assert.equal(body.profile,'train-body');
        for(const name of ['saloon','seats','door'])assert.equal(profile(mesh(name)),body);
        const {layout}=body.uniforms;
        assert.equal(layout[5],family==='regiojet'?0:family==='pendolino'?.245:.51);
        assert.equal(layout[6],spec.bays[0].step);
        assert.equal(coach.model.passengerLight.uniforms,body.uniforms);
      }else assert.equal(profile(mesh('shell')),null);
      coach.dispose();
    }
  }
});

test('a moving coach, its riders and the player share a camera-relative lighting frame',t=>{
  const spec=consist('rychlik')[4];
  const coach=makeCoach({spec});
  coach.lod(2);
  const frame={x:134000.125,z:-23000.75,y:212,c:1,s:0,spec};
  const car={mesh:coach.group,coach,spec,frame};
  const host={id:1,cars:[car],frames:[frame],length:spec.pitch,...frame};
  class Trains {}
  installRide(Trains);
  const trains=new Trains();
  trains.trains=new Set([host]);
  const passengers=trainPassengers(trains);
  t.after(()=>{passengers.dispose();coach.dispose();});
  const d=new SceneDraws();
  d.camera=new T.PerspectiveCamera();
  d.camera.position.set(frame.x+.3,213,frame.z-.2);
  coach.group.position.set(frame.x,frame.y-spec.rise,frame.z);
  coach.group.rotation.y=-Math.PI/2;
  passengers.update(.1,{x:frame.x,z:frame.z+4});
  const rider=coach.model.children.find(o=>o.isCitizen);
  const body=rider.children.find(o=>o.isMesh);
  const seat=coach.model.getObjectByName('seats');
  const world={rideDeck:trains.deck};
  for(const moving of [false,true]){
    if(moving){
      trains.riding=host;
      coach.body.rotation.z=.09;
      coach.group.position.x+=.125;
    }
    coach.group.updateMatrixWorld(true);
    d.venues.begin();
    d.indoorPeople.begin(world);
    const light=d.indoorPeople.forMesh(body,body.material);
    assert.equal(light,coach.model.passengerLight);
    assert.equal(light.profile,'train-person');
    assert.equal(personLight(world,frame.x,212.165,frame.z),moving?light:null);
    assert.equal(personLight(world,frame.x,212.165,frame.z+2.5),null);
    assert.equal(personLight(world,frame.x,207,frame.z),null);
    d.boneCount=16;
    const person={first:0,count:1},furniture={first:1,count:1};
    d.venues.pack(d,person,body,light,STRIDE,a=>a);
    d.venues.pack(d,furniture,seat,profile(seat),STRIDE,a=>a);
    assert.equal(person.kind,VENUE);
    assert.equal(furniture.kind,TRAIN_BODY);
    assert.equal(d.instances[25],1);
    assert.equal(d.instances[STRIDE+30],1);
    assert.equal(d.boneCount,48);
    const transform=coach.model.matrixWorld.clone();
    transform.setPosition(new T.Vector3().setFromMatrixPosition(transform).sub(d.camera.position));
    assert.deepEqual([...d.bones.slice(16,32)],transform.elements.map(Math.fround));
    assert.deepEqual([...d.bones.slice(32,43)],light.uniforms.layout.map(Math.fround));
  }
});

test('the three-car Kolín model shares one light frame across doors, saloons and riders',async t=>{
  const {trainBody}=await import('../js/prologue-coach.js');
  const train=trainBody(new T.Scene());
  t.after(()=>train.close());
  const {group}=train,light=group.passengerLight;
  const d=new SceneDraws();
  d.indoorPeople.begin({});
  let opaque=0,riders=0;
  for(const child of group.children){
    if(child.isCitizen){
      const body=child.children.find(o=>o.isMesh);
      assert.equal(d.indoorPeople.forMesh(body,body.material),light);
      riders++;
      continue;
    }
    child.traverse(o=>{
      if(!o.isInstancedMesh)return;
      if(o.material.isMeshBasicMaterial || o.material.transparent)assert.equal(profile(o),null);
      else {
        assert.equal(profile(o).uniforms,light.uniforms);
        opaque++;
      }
    });
  }
  assert.ok(opaque>6);
  assert.equal(riders,13);
});
