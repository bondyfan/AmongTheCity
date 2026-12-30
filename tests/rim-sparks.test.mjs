import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import { enginePowerLoss } from '../js/drive-damage.js';
import { publishWheels } from '../js/offroad-contact.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { Scene } = await import('three');
const { RimSparks } = await import('../js/rim-sparks.js');
const { Vehicles, driveStep } = await import('../js/vehicles.js');
const { breakCarPart } = await import('../js/shot-car.js');
const { straighten } = await import('../js/garage.js');

const asphalt = {surfaceY:()=>({y:.2,road:true}),collide:()=>false};
function fixture(t) {
  const scene = new Scene(), fleet = new Vehicles(scene);
  fleet.world = asphalt;
  const sparks = new RimSparks(scene,()=>.15);
  t.after(()=>{
    sparks.dispose();
    for (const car of fleet.cars) fleet.remove(car);
  });
  const add = (mask,kind='octavia')=>{
    const car = fleet.add(kind,0,0,0,0x444444,0);
    Object.assign(car,{speed:30,y:.2,ignition:'running'});
    for (let i=0;i<10;i++) if (mask & 1<<i) breakCarPart({object:car,part:'tyre',index:i});
    return car;
  };
  return {scene,fleet,sparks,add};
}

test('only the flat rim can spark, intermittently, at its own loaded contact',t=>{
  const {scene,sparks,add} = fixture(t);
  const c = add(8);
  const w = c.wheels[3].position;
  sparks.emit(c,asphalt,.016);
  assert.ok(sparks.count>1);
  const n = sparks.count;
  for (const p of sparks.items.slice(0,n)) {
    assert.equal(p.x,w.x);
    assert.equal(p.z,w.z);
    assert.ok(p.y>.2 && p.y<.25);
  }
  sparks.step(.016);
  assert.ok(sparks.mesh.visible && sparks.mesh.parent===scene);
  const poses = sparks.mesh.instanceMatrix.array;
  assert.ok(poses[16*(n-1)+14]>poses[14]+.2);
  assert.ok(poses[16*(n-1)+12]>poses[12]);
  sparks.emit(c,asphalt,.016);
  assert.equal(sparks.count,n);
  for (let i=0;i<20;i++) sparks.step(.016);
  assert.ok(!sparks.count && !sparks.mesh.visible);
  for (let i=0;i<80;i++) {
    c.z -= .45;
    sparks.emit(c,asphalt,.016);
  }
  assert.ok(sparks.count>0 && sparks.count<=40);
  straighten(c);
  assert.equal(c.flats,null);
  for (let i=0;i<20;i++) { sparks.emit(c,asphalt,.016); sparks.step(.016); }
  assert.equal(sparks.count,0);
  sparks.dispose();
  assert.ok(!scene.getObjectByName('Rim sparks'));
});

test('no sparks on grass, water, loose ground, a different deck or unloaded wheels',t=>{
  const {sparks,add} = fixture(t);
  const c = add(1);
  const check = (world,wheel) => {
    c.flats.sparkWait = 0;
    publishWheels(c,{wheels:[{grounded:true,...wheel}]});
    sparks.emit(c,world,.05);
    assert.equal(sparks.count,0);
  };
  check({surfaceY:()=>({y:.2,road:false})});
  check({surfaceY:()=>({y:5,road:true})});
  check(asphalt,{grounded:false});
  check(asphalt,{onWater:true});
  check(asphalt,{loose:1,id:0});
  check(asphalt,{id:2});
  c.air=1; check(asphalt);
  c.air=0; c.speed=0; check(asphalt);
  c.speed=30; c._aLat=-17; check(asphalt);
  assert.ok(!sparks.mesh);
});

test('fleet sparks are pooled, then leave the scene after repair',t=>{
  const {scene,fleet,add,sparks} = fixture(t);
  const c = add(15);
  fleet._rims = sparks;
  driveStep(c,{gas:0},1/60,asphalt);
  fleet.update(1/60);
  assert.ok(scene.getObjectByName('Rim sparks')?.visible);
  straighten(c);
  for(let i=0;i<20;i++) fleet.update(1/60);
  assert.ok(!fleet._rims && !scene.getObjectByName('Rim sparks'));
});

test('axle, direction and speed govern the skid, and full braking still stops the car',t=>{
  const {add} = fixture(t);
  function run(mask,steer=0,braking=false) {
    const c = add(mask);
    let sideways=0;
    for (let i=0;i<(braking ? 360 : 90);i++) {
      driveStep(c,{gas:0,steer,freeBrake:braking ? 1 : 0},1/60,asphalt);
      sideways = Math.max(sideways,Math.abs(c._lat));
    }
    assert.equal(enginePowerLoss(c),0);
    return {sideways,v:c.vGround,x:c.x};
  }
  const left=run(1), right=run(2);
  assert.ok(left.x<-.5 && right.x>.5 && Math.abs(left.x+right.x)<.001);
  assert.ok(run(15).v<run(3).v && run(3).v<left.v && left.v<run(0).v);
  assert.ok(run(12,.95).sideways>run(3,.95).sideways);
  assert.ok(run(15,.95).sideways>2);
  assert.ok(run(15,0,true).v<.05 && run(1,0,true).v<.05);
  const c=add(15), control=add(0);
  straighten(c);
  for (const car of [c,control]) for(let i=0;i<90;i++) driveStep(car,{gas:0,steer:.95},1/60,asphalt);
  assert.equal(c.vGround,control.vGround);
  assert.equal(c.heading,control.heading);
});
