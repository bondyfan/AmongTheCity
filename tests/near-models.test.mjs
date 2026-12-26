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
const { damageCar } = await import('../js/shot-car.js');
const { QualityControl } = await import('../js/settings-quality.js');

function ride(t) {
  const scene = new T.Scene(), fleet = new Vehicles(scene), camera = new T.PerspectiveCamera();
  const car = fleet.add('octavia', 0, -6, 0), other = fleet.add('octavia', 0, -9, 0);
  const player = { inCar: car, seat: 0 };
  car.seats = [player];
  const models = new NearModels();
  const body = car.mesh.userData.carState.body;
  const settings = { preset: 'high' };
  const prepare = (preset = settings.preset) => {
    settings.preset = preset;
    scene.updateMatrixWorld();
    models.prepare(settings, player, scene, null, camera, null);
  };
  const draw = o => models.enabled ? models.geometry(o, o.geometry) : o.geometry;
  t.after(() => { fleet.remove(car);fleet.remove(other); });
  return { scene, car, other, camera, player, models, body, settings, prepare, draw };
}

test('only an intact local near liftback gets a separate WebGPU body and wheel pool', async t => {
  const { scene, car, other, player, models, body, settings, camera, prepare, draw } = ride(t);
  const request = t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(url, '/assets/octavia-iv.bin');
    return new Response(await readFile(new URL('../public/assets/octavia-iv.bin',import.meta.url)));
  });
  const control = new QualityControl(settings,{low:{},medium:{},high:{},ultra:{}},false,'test');
  control.auto = new AutoQuality(false,false);
  const { members, lod, carState } = car.mesh.userData;
  const specs = members.map(m=>m.spec), stock = body.geometry, original = car.wheels.map(w=>w.geometry);
  for (const preset of ['low','medium','custom']) prepare(preset);
  prepare('high');
  const pending = models.octavia.loading;
  assert.ok(pending);
  player.inCar = null;
  prepare();
  await pending;
  assert.equal(draw(body), stock, 'late load must not dress a parked car');
  player.inCar = car;
  for (const level of [3,2,1,0,4]) {
    control.auto.level = level;
    control.applyLevel();
    prepare();
    assert.equal(control.choice,'auto');
    const on = level >= 3;
    assert.equal(draw(body) !== stock, on);
    assert.equal(draw(other.mesh.userData.carState.body),stock);
    assert.equal(body.geometry,stock);
    for (const [i,m] of members.entries()) assert.equal(m.spec,specs[i]);
    for (const [i,w] of car.wheels.entries()) {
      assert.equal(w.geometry,original[i]);
      assert.equal(draw(w)!==original[i],on);
      assert.equal(scene.getObjectByName('carpool:wheel|octavia-blender|'+(i&1)).count,on?2:0);
    }
  }
  assert.equal(request.mock.callCount(),1);
  const skip = (obj,key,v) => {
    const saved=obj[key];obj[key]=v;prepare();assert.equal(draw(body),stock,key);obj[key]=saved;
  };
  for (const key of ['ai','proxy','ghost','armourModel','damage','panes','flatTyres','brokenLamps','glassMarks']) skip(car,key,true);
  skip(car,'kind','octaviaCombi');
  skip(player,'seat',1);
  skip(car.seats,0,{});
  skip(car.mesh.userData,'cabin',{});
  skip(carState,'door',{});
  skip(body.userData,'owned',true);
  skip(camera.position,'x',26);
  setCarLod(car.mesh,true);prepare();assert.equal(draw(body),stock);
  setCarLod(car.mesh,false);prepare();assert.equal(draw(body),models.octavia.value.body);
  const fill=scene.onBeforeRender;
  scene.onBeforeRender=()=>{throw Error('interrupted')};
  assert.throws(()=>prepare(),/interrupted/);
  scene.onBeforeRender=fill;
  for(const [i,m] of members.entries()) assert.equal(m.spec,specs[i]);
  damageCar({object:car,part:'lamp',index:0});
  prepare();
  assert.ok(car.brokenLamps && body.userData.owned);
  assert.notEqual(body.geometry,stock);
  assert.equal(draw(body),body.geometry);
  assert.ok(lod.near.visible);
});

test('the first-person P12 only overrides submitted geometry, including after a quality change during fetch', async t=>{
  const {models,player,draw,prepare} = ride(t);
  player.inCar=null;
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

test('bad responses keep stock geometry without making another request on every frame', async t=>{
  const {models,body,draw,prepare}=ride(t);
  const gun=makeViewPistol(ARMS[1]);
  const request=t.mock.method(globalThis,'fetch',async url=>typeof url==='string'?
    new Response('bad file'):Promise.reject(Error('offline')));
  prepare();draw(gun.moving);
  await Promise.all([models.octavia.loading,models.pistol.loading]);
  for(let i=0;i<20;i++) {
    prepare();assert.equal(draw(body),body.geometry);assert.equal(draw(gun.moving),gun.moving.geometry);
  }
  assert.equal(request.mock.callCount(),2);
});
