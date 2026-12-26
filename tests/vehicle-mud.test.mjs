import { register } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import './car-canvas.mjs';
register(new URL('./three-alias.mjs',import.meta.url));

const T = await import('three');
const { driveStep, Vehicles } = await import('../js/vehicles.js');
const { driveMoto, startMotor } = await import('../js/motocross/drive.js');
const { MotoFleet } = await import('../js/motocross/model.js');
const { climate } = await import('../js/climate.js');
const { carMergeOn, setCarMerge, setCarState } = await import('../js/carmesh.js');
const { setDoor } = await import('../js/cardoor.js');
const { soloPart, POOL_LAYER } = await import('../js/carinstances.js');
const { publishWheels, offroadWheels } = await import('../js/offroad-contact.js');
const { updateVehicleMud } = await import('../js/vehicle-mud.js');
const { lensHit } = await import('../js/mud-lens.js');
const { SceneDraws } = await import('../js/webgpu/scene.js');
const { motoMud } = await import('../js/mud-material.js');

test.beforeEach(() => Object.assign(climate,{rain:0,wet:0,snow:0,soilWet:0}));

const dt = 1/60;
const body = c => c.mesh.userData.carState.body;
const paint = 0xeeeeee;
const wheel = (mud=1, treadSpeed=15) => ({x:0,y:0,z:0,grounded:true,treadSpeed,mud,slip:0});
const moto = id => ({id,type:4,x:0,y:0,z:0,floor:0,heading:0,steer:0,spin:0,pitch:0,
  gear:0,roll:0,scale:.9,grade:0,stand:1,v:0});
function checkGPU(mesh) {
  const draw = new SceneDraws();
  draw.count = draw.boneCount = 0;
  draw.instance(mesh, mesh.geometry, mesh.material, 0, new T.Vector3());
  const start = (-draw.instances[23]-4)*16;
  assert.ok(start >= 0);
  assert.deepEqual(draw.bones.slice(start,start+16),mesh.material.vehicleMud);
}

test('one wheel, shared paint, brake swap, damage, persistence and washing', () => {
  const fleet = new Vehicles(new T.Scene());
  const a = fleet.add('octavia',0,0,0,paint,157);
  const b = fleet.add('octavia',4,0,0,paint,157);
  b.mesh.userData.carState.born = a.mesh.userData.carState.born;
  setCarState(b.mesh,true,false);
  const original = body(a).material;
  assert.equal(original,body(b).material);
  const w = [wheel(),wheel(0),wheel(1,0),{...wheel(),grounded:false}];
  publishWheels(a,{wheels:w});
  for (let i=0;i<60;i++) updateVehicleMud(dt,a,false,null);
  const d = body(a).material.vehicleMud;
  assert.ok(d[0]>.5 && d[0]<1);
  assert.deepEqual([...d.slice(1,8)],Array(7).fill(0));
  assert.equal(offroadWheels(a),w);
  assert.equal(body(b).material,original);
  assert.equal(original.vehicleMud,undefined);
  assert.equal(b.wheels[0].material,a.wheels[1].material);
  assert.ok(a.wheels[0].material.vehicleMud[13] > d[0]);
  assert.equal(a.wheels[0].layers.mask,1);
  assert.equal(a.look,157);
  setCarState(a.mesh,true,true);
  assert.equal(body(a).material.vehicleMud,d);
  checkGPU(body(a));
  checkGPU(a.wheels[0]);
  assert.ok(setDoor(a,0,.7));
  assert.equal(a.mesh.userData.carState.leaf.material.vehicleMud,d);
  setDoor(a,0,0);
  assert.equal(body(a).material.vehicleMud,d);
  w[0].treadSpeed = -12;
  updateVehicleMud(dt,a,false,null);
  assert.ok(d[4] > 0);
  const before = d[0];
  updateVehicleMud(15,null,false,null);
  assert.ok(d[0] < before && d[0] > .4 && d[14] < .6);
  setCarState(a.mesh,true,false);
  soloPart(a.mesh,a.wheels[0],true);
  climate.rain = 1;
  updateVehicleMud(30,null,false,null);
  assert.equal(body(a).material,original);
  assert.equal(a.wheels[0].material,b.wheels[0].material);
  assert.equal(a.wheels[0].layers.mask,1);
  soloPart(a.mesh,a.wheels[0],false);
  assert.equal(a.wheels[0].layers.mask,2**POOL_LAYER);
});

test('unmerged car keeps glass and lights clean and restores its paint', () => {
  const merged = carMergeOn();
  try {
    setCarMerge(false);
    const a = new Vehicles(new T.Scene()).add('octavia',0,0,0,paint,157);
    const hulls = a.mesh.userData.hulls;
    const before = hulls.map(mesh => mesh.material);
    publishWheels(a,{wheels:[wheel(),wheel(),wheel(),wheel()]});
    updateVehicleMud(dt,a,false,null);
    assert.ok(hulls[0].material.vehicleMud);
    hulls.forEach((mesh,i) => {
      if (mesh.userData.shotPart) assert.equal(mesh.material,before[i]);
    });
    updateVehicleMud(300,null,false,null);
    hulls.forEach((mesh,i) => assert.equal(mesh.material,before[i]));
  } finally {
    setCarMerge(merged);
  }
});

test('the motorcycle keeps its mud through fleet slot reuse and dismount', () => {
  const fleet = new MotoFleet(new T.Scene()), a=moto('local'), b=moto('other');
  publishWheels(a,{wheels:[wheel(0),wheel()]});
  for (let i=0;i<60;i++) updateVehicleMud(dt,a,true,null);
  fleet.begin(); fleet.put(a); fleet.put(b);
  const [first,second] = fleet.slots;
  const dirty = first.body.material, clean = second.body.material;
  assert.notEqual(dirty,clean);
  assert.equal(first.front.material.vehicleMud[13],0);
  assert.ok(first.rear.material.vehicleMud[13] > .8);
  checkGPU(first.body);
  checkGPU(first.rear);
  fleet.begin(); fleet.put(b); fleet.put({...a});
  assert.equal(first.body.material,clean);
  assert.equal(first.rear.material,clean);
  assert.equal(second.arm.material,dirty);
  updateVehicleMud(300,null,false,null);
  fleet.begin(); fleet.put(a);
  assert.equal(first.body.material,clean);
});

test('real car and motorcycle drives distinguish meadow, wet road, snow and rest', () => {
  const parcel = {green:[{o:[[-500,-500],[-500,500],[500,500],[500,-500]],t:'grass'}]};
  for (const mode of ['road','snow','stopped','mud']) {
    Object.assign(climate,{rain:1,wet:1,soilWet:1,snow:mode==='snow'?1:0});
    const world={surfaceY:()=>({road:mode==='road',y:0}),collide:()=>false,supportY:()=>0,
      city:{chunkIndex:{get:()=>parcel}}};
    const car = new Vehicles(new T.Scene()).add('octavia',0,0,0,paint,0);
    const b = moto(mode), gas = +(mode!=='stopped');
    startMotor(b);
    const input={keys:new Set(),moveZ:-gas,moveX:0};
    for (let i=0;i<180;i++) {
      driveStep(car,{gas,steer:0,brake:false},dt,world);
      driveMoto(b,dt,input,{world});
      updateVehicleMud(dt,car,false,null);
      updateVehicleMud(dt,b,true,null);
    }
    assert.equal(offroadWheels(car).length,4);
    assert.equal(offroadWheels(b).length,2);
    assert.equal(!!body(car).material.vehicleMud,mode==='mud',mode+' car');
    assert.equal(motoMud.has(mode),mode==='mud',mode+' motorcycle');
    if (gas) assert.ok(car.z < -3 && b.z < -3);
    updateVehicleMud(300,null,false,null);
  }
});

test('only a close camera in the path of a strong spray gets hit', () => {
  const w=wheel(), v={heading:0};
  const hit = z=>lensHit(w,v,{position:{x:0,y:2,z}});
  assert.ok(hit(4)>.8 && hit(4)>hit(10));
  assert.equal(hit(16),0);
  assert.equal(hit(-5),0);
  w.treadSpeed=-15;
  assert.ok(hit(-5)>.8);
  w.treadSpeed=0;
  assert.equal(hit(-5),0);
});

test('a lifted machine and a locked wheel produce no fresh deposit', () => {
  const b = moto('jump');
  const w = [wheel(),wheel()];
  publishWheels(b,{wheels:w});
  b.air = true;
  updateVehicleMud(dt,b,true,null);
  assert.equal(motoMud.has(b.id),false);
  b.air = false;
  w[0].grounded = false;
  w[1].treadSpeed = 0;
  updateVehicleMud(dt,b,true,null);
  assert.equal(motoMud.has(b.id),false);
  w[1].treadSpeed = 5;
  updateVehicleMud(dt,b,true,null);
  assert.ok(motoMud.get(b.id).wheels[1][13]>0);
  updateVehicleMud(300,null,false,null);
});
