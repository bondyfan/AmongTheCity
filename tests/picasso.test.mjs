import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import { engineKind } from '../js/enginekinds.js';
import { seatsOf, makeSeatBook } from '../js/netride.js';
import { parkedKinds, passengerKind, townKind } from '../js/traffic-models.js';
import { mwKind } from '../js/mwtraffic.js';
register(new URL('./three-alias.mjs', import.meta.url));

const THREE = await import('three');
const { buildCar } = await import('../js/cardetail.js');
const { kindOf, bodySurface, eyeAnchor, seatAnchor, cabinSpec, driveStep, tyreStep,
  attachCabin, detachCabin, Vehicles } = await import('../js/vehicles.js');
const { setDoor } = await import('../js/cardoor.js');
const { spawnKinds } = await import('../js/spawn-space.js');
const kind = 'picasso', K = kindOf(kind);

test('2009 Grand has a full-length roof, both wheel arches, lights and glazing', () => {
  assert.ok(spawnKinds.includes(kind));
  const s = bodySurface(kind);
  assert.deepEqual([K.len,K.wid,K.axle*2],[4.59,1.83,2.728]);
  assert.ok(Math.abs(s.z1-s.z0-K.len)<.001);
  assert.ok(s.topAt(1.8,0)>1.59 && Math.abs(s.topAt(.45,0)-1.68)<.01);
  const car = buildCar(kind,K);
  assert.deepEqual(car.shape.arches,[-K.axle,K.axle]);
  for (const lod of [car.near, car.far]) {
    for (const name of ['paint','detail','head','tail','indicator']) {
      const v = lod[name].attributes.position.array;
      assert.ok(v.length && v.every(Number.isFinite), name);
    }
    lod.tail.computeBoundingBox();
    assert.ok(lod.tail.boundingBox.max.y>1.45);
  }
  assert.ok(car.near.brake && car.near.glass.userData.panes.length>=5);
});

test('three rows of 2, 3 and 2, with no overlapping seats or eighth rider', () => {
  const capacity = seatsOf(kind), book = makeSeatBook(), rows = new Map();
  assert.equal(capacity,7);
  assert.equal(cabinSpec(kind).nSeats,capacity);
  for (let i=0;i<capacity;i++) {
    const a=seatAnchor({kind},i), eye=eyeAnchor({kind},i);
    assert.ok(eye.y > a.y+.5 && eye.y+.13 < bodySurface(kind).topAt(a.z,eye.x));
    const row=rows.get(a.z) ?? [];
    assert.ok(row.every(x=>Math.abs(x-eye.x)>.44));
    row.push(eye.x);
    rows.set(a.z,row);
    if (i===0) continue;
    assert.equal(book.seatFor('driver',capacity),i);
    assert.ok(book.claim('peer'+i,'driver',i));
  }
  assert.deepEqual([...rows.values()].map(row=>row.length),[2,3,2]);
  assert.equal(book.seatFor('driver',capacity),-1);
});

test('the door opens and the steering rim turns around the fixed controls', () => {
  const fleet=new Vehicles(new THREE.Scene()), car=fleet.add(kind,0,0,0,0x587784);
  try {
    assert.ok(setDoor(car,0,1));
    const {steering,badge,fixedHub,panel}=attachCabin(car).userData;
    assert.ok(setDoor(car,0,0));
    car.steer=.21;
    fleet.update(.02);
    assert.ok(Math.abs(steering.rotation.z)>1);
    assert.equal(fixedHub,true);
    assert.equal(badge.rotation.z,0);
    const pos = panel.mesh.geometry.attributes.position;
    assert.ok(Math.abs(pos.getX(0)+pos.getX(1))<.001);
    assert.ok(pos.getY(0)>K.green.sts[0][1]);
    assert.ok(detachCabin(car));
  } finally { fleet.remove(car); }
});

test('the front-drive five-speed HDi accelerates, steers and stops', () => {
  const {eng,box,vmax,accel}=engineKind(kind);
  assert.deepEqual([K.driveRear,eng.cyl,eng.diesel,box.kph.length,vmax*3.6],[0,4,1,5,180]);
  assert.equal(accel,K.accel);
  const c={kind,x:0,y:0,z:0,len:K.len,wid:K.wid,speed:0,steer:0,heading:0,yaw:0,_lat:0,offroad:0};
  let t=0;
  while (c.speed<100/3.6 && t<20) { tyreStep(c,K,1,false,1/120); t+=1/120; }
  assert.ok(Math.abs(t-12.7)<.3);
  const world={surfaceY:()=>({y:0,road:true}),collide:()=>false};
  for(let i=0;i<50;i++) driveStep(c,{gas:0,steer:.35},1/60,world);
  assert.ok(Math.abs(c.heading)>.1);
  for(let i=0;i<360 && c.speed>0;i++) driveStep(c,{gas:-1,steer:0},1/60,world);
  assert.equal(c.speed,0);
});

function counts(n,draw) {
  const out={};
  for (let i=0;i<n;i++) {
    const model = draw((i+.5)/n);
    out[model]=(out[model] ?? 0)+1;
  }
  return out;
}
test('town and motorway preserve passenger weights and separate commercial draws', () => {
  assert.ok(parkedKinds.includes(kind));
  const mix={octaviaCombi:4,octavia:2,fabia:4,bmw:2,mercedes:2,tesla:2,picasso:1};
  const slots = ['octaviaCombi','octavia','fabia','fabia','octaviaCombi','bmw','mercedes','tesla'];
  for (const [i,previous] of slots.entries()) {
    assert.deepEqual(counts(17,u=>passengerKind((i+u)/8)),{[previous]:16,picasso:1});
  }
  const town = counts(136,u=>townKind(30/3.6,.5,0,u));
  for (const [k,n] of Object.entries(mix)) assert.equal(town[k],8*n);
  assert.deepEqual(counts(450,u=>townKind(50/3.6,u,.5,.999)),{roadster:1,picasso:449});
  assert.deepEqual(counts(100,u=>townKind(50/3.6,.5,u,.999)),{van:22,picasso:78});
  assert.deepEqual(counts(4,u=>townKind(50/3.6,.5,0,u)),{van:3,truck:1});
  const highway=counts(3400,mwKind);
  for(const [k,n] of Object.entries(mix)) assert.equal(highway[k],120*n);
  assert.deepEqual([highway.semi,highway.truck,highway.van,highway.bus],[714,306,272,68]);
});
