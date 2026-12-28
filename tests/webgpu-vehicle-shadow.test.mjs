import { register } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../libs/three.module.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { SceneDraws } = await import('../js/webgpu/scene.js');
const { ResourceCache } = await import('../js/webgpu/geometry.js');

test('half-rate street depth excludes the moving body and shared wheels until the car stops', t => {
  const saved = globalThis.GPUBufferUsage;
  const device = {createBuffer:({size})=>({size,destroy(){}}),queue:{writeBuffer(){}}};
  const cache = new ResourceCache(), draws = new SceneDraws();
  globalThis.GPUBufferUsage = {VERTEX:1,COPY_DST:2,STORAGE:4,INDEX:8};
  t.after(()=>{
    cache.dispose();
    if (saved===undefined) delete globalThis.GPUBufferUsage;
    else globalThis.GPUBufferUsage=saved;
  });
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(), sun=new T.DirectionalLight();
  sun.position.set(1,8,2);
  sun.castShadow=true;
  camera.position.z=8;
  const mesh=new T.Group(), car={mesh,speed:14};
  const wall=new T.Mesh(new T.BoxGeometry()), body=new T.Mesh(new T.BoxGeometry());
  const wheel=new T.Mesh(new T.BoxGeometry()), far=new T.Mesh(new T.BoxGeometry());
  const pool=new T.InstancedMesh(wheel.geometry,wheel.material,4);
  const distant=new T.InstancedMesh(far.geometry,far.material,1);
  for (const o of [body,wheel,far,wall,pool,distant]) o.castShadow=true;
  // The wheel batch is view-culled by carinstances. Its original bounding
  // sphere can be kilometres from the place the car has driven to.
  pool.frustumCulled=false;
  pool.boundingSphere=new T.Sphere(new T.Vector3(5000,0,0),1);
  wheel.layers.set(31);
  far.visible=false;
  mesh.userData.lod={};
  mesh.userData.members=[wheel,far].map(node=>({node,spec:{geo:node.geometry}}));
  mesh.add(body,wheel,far);
  scene.add(sun,sun.target,wall,mesh,pool,distant);
  const frame={scene,camera,renderer:{shadowMap:{},info:{render:{frame:0}}},player:{inCar:car},
    sky:{sun,nightK:0},climate:{},settings:{shadows:true,shadowRes:2048}};
  function step(due,refresh,split) {
    frame.renderer.shadowMap.needsUpdate=due;
    draws.prepare(frame,cache,device);
    assert.equal(draws.refreshShadow,refresh);
    if (refresh) draws.shadowValid=true;
    const street=draws.casters.map(d=>d.material);
    const vehicle=draws.vehicleShadow.casters.map(d=>d.material);
    assert.equal(street.includes(wall.material),refresh);
    assert.equal(street.includes(distant.material),refresh);
    for (const part of [body,wheel]) {
      assert.equal(vehicle.includes(part.material),split);
      assert.equal(street.includes(part.material),refresh && !split);
    }
    assert.equal(vehicle.length,split ? 2 : 0);
  }
  // Ordinary pooled bounds are valid before the journey begins.
  const stale=pool.boundingSphere;
  pool.boundingSphere=null;
  step(true,true,false);
  pool.boundingSphere=stale;
  step(false,true,true);
  step(true,true,true);
  mesh.position.x+=.45;
  step(false,false,true);
  // A damaged wheel can draw separately while the shared pool empties.
  wheel.layers.set(0);
  pool.visible=false;
  step(true,true,true);
  step(false,false,true);
  car.speed=0;
  step(false,true,false);
  step(false,false,false);
  car.speed=-6;
  step(true,true,true);
  frame.player.inCar=null;
  step(false,true,false);
  frame.player.inCar=car;
  frame.settings.shadows=false;
  step(false,false,false);
  frame.settings.shadows=true;
  frame.settings.shadowRes=4096;
  step(true,true,false);
});
