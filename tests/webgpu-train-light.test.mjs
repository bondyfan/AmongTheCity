import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import { consist } from '../js/railfleet/fleet.js';
import { TRAIN_BODY } from '../js/webgpu/train-light.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { makeCoach }=await import('../js/railcoach.js');
const { trainPassengers }=await import('../js/trainpeople.js');
const { SceneDraws,STRIDE }=await import('../js/webgpu/scene.js');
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
  for(const spec of [undefined,consist('rychlik')[4]]){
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
