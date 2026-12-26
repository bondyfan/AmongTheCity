import { register } from 'node:module';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import './car-canvas.mjs';
import { NearModels } from '../js/webgpu/near-models.js';
import { AutoQuality } from '../js/auto-quality.js';
import { ARMS } from '../js/armory.js';

register(new URL('./three-alias.mjs', import.meta.url));
const T = await import('three');
const { Vehicles, setCarLod } = await import('../js/vehicles.js');
const { makeViewPistol } = await import('../js/first-person/pistol.js');
const { setDoor } = await import('../js/cardoor.js');
const { damageCar, repairParts } = await import('../js/shot-car.js');
const { QualityControl } = await import('../js/settings-quality.js');

function ride(t) {
  const scene = new T.Scene(), fleet = new Vehicles(scene), camera = new T.PerspectiveCamera();
  const car = fleet.add('octavia', 0, -6, 0), other = fleet.add('octavia', 0, -9, 0);
  const models = new NearModels();
  const body = car.mesh.userData.carState.body;
  const settings = { preset: 'high' };
  const prepare = (preset = settings.preset) => {
    settings.preset = preset;
    scene.updateMatrixWorld();
    models.prepare(settings);
    scene.onBeforeRender(null, scene, camera);
  };
  const draw = o => models.enabled ? models.geometry(o, o.geometry) : o.geometry;
  t.after(() => { fleet.remove(car);fleet.remove(other); });
  return { scene, car, other, models, body, settings, prepare, draw };
}

test('Octavias share native body and wheel buffers at every quality until damaged', t => {
  const { scene, car, other, body, settings, prepare, draw } = ride(t);
  const request = t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected car model request'));
  const control = new QualityControl(settings,{low:{},medium:{},high:{},ultra:{}},false,'test');
  control.auto = new AutoQuality(false,false);
  const { members, lod, carState } = car.mesh.userData;
  const specs = members.map(m=>m.spec), stock = body.geometry, original = car.wheels.map(w=>w.geometry);
  function checkNative() {
    assert.equal(draw(body), stock);
    assert.equal(draw(other.mesh.userData.carState.body), stock);
    for (const [i,m] of members.entries()) assert.equal(m.spec, specs[i]);
    for (const [i,w] of car.wheels.entries()) {
      assert.equal(draw(w), original[i]);
      assert.equal(other.wheels[i].geometry, original[i]);
      const pool = scene.getObjectByName('carpool:wheel|octavia|' + (i & 1));
      assert.equal(pool.count, 4);
      assert.equal(pool.geometry.attributes.position, original[i].attributes.position);
    }
  }
  for (const preset of ['low','medium','high','ultra','custom']) {
    prepare(preset);
    checkNative();
  }
  for (const level of [3,2,1,0,4]) {
    control.auto.level = level;
    control.applyLevel();
    prepare();
    assert.equal(control.choice,'auto');
    checkNative();
  }
  setCarLod(car.mesh, true);
  prepare();
  assert.ok(lod.far.visible && !lod.near.visible);
  assert.equal(draw(carState.far), carState.far.geometry);
  setCarLod(car.mesh, false);
  setDoor(car, 0, .7);
  prepare('high');
  assert.equal(draw(carState.leaf), stock);
  checkNative();
  setDoor(car, 0, 0);
  damageCar({object:car,part:'tyre',index:0});
  prepare('ultra');
  assert.equal(car.flatTyres, 1);
  assert.notEqual(draw(car.wheels[0]), original[0]);
  assert.equal(other.wheels[0].geometry, original[0]);
  repairParts(car);
  prepare();
  checkNative();
  damageCar({object:car,part:'lamp',index:0});
  prepare();
  assert.ok(car.brokenLamps && body.userData.owned);
  assert.notEqual(body.geometry,stock);
  assert.equal(draw(body),body.geometry);
  assert.equal(draw(other.mesh.userData.carState.body), stock);
  assert.ok(lod.near.visible);
  assert.equal(request.mock.callCount(),0);
});

test('the first-person P12 only overrides submitted geometry, including after a quality change during fetch', async t=>{
  const {models,draw,prepare} = ride(t);
  const gun=makeViewPistol(ARMS[1]), other=makeViewPistol(ARMS[11]);
  const parts=gun.root.children.slice(0,3), originals=parts.map(p=>p.geometry);
  const request=t.mock.method(globalThis,'fetch',async req=>{
    assert.match(req.url,/p12\.glb$/);
    const data=await readFile(new URL('../js/first-person/p12.glb',import.meta.url));
    return {status:200,arrayBuffer:()=>data.buffer.slice(data.byteOffset,data.byteOffset+data.length)};
  });
  for (const preset of ['low','medium','custom']) {
    prepare(preset);assert.equal(draw(gun.moving),gun.moving.geometry);
  }
  prepare('high');
  assert.equal(draw(other.moving),other.moving.geometry);
  assert.equal(models.pistol.loading,undefined);
  assert.equal(draw(gun.moving),gun.moving.geometry);
  const requestDone=models.pistol.loading;
  prepare('medium');
  await requestDone;
  assert.equal(draw(gun.moving),gun.moving.geometry);
  for (const preset of ['high','low','ultra','medium']) {
    prepare(preset);
    for (const [i,p] of parts.entries()) {
      assert.equal(p.geometry,originals[i]);
      assert.equal(!!draw(p).index,['high','ultra'].includes(preset));
    }
  }
  assert.equal(request.mock.callCount(),1);
});

test('a failed P12 request keeps stock geometry without retrying every frame', async t=>{
  const {models,body,draw,prepare}=ride(t);
  const gun=makeViewPistol(ARMS[1]);
  const request=t.mock.method(globalThis,'fetch',async ()=>{ throw Error('offline'); });
  prepare();draw(gun.moving);
  await models.pistol.loading;
  for(let i=0;i<20;i++) {
    prepare();assert.equal(draw(body),body.geometry);assert.equal(draw(gun.moving),gun.moving.geometry);
  }
  assert.equal(request.mock.callCount(),1);
});
