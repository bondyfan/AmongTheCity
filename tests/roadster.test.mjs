import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import { ROADSTER_WHITE, paintFromSeed } from '../js/carlook.js';
import { SHOW_CARS } from '../js/stores/showlayout.js';
import { fill } from '../js/fuel.js';
import { CAR } from '../js/config.js';
register(new URL('./three-alias.mjs',import.meta.url));
const THREE = await import('three');
const { Vehicles, makeCarMesh, attachCabin, detachCabin, cabinGlass, eyeAnchor } = await import('../js/vehicles.js');
const { Garage } = await import('../js/garage.js');
const { seat } = await import('../js/driver-optics.js');
const { roadsterDisplay } = await import('../js/roadster-display.js');

test('2026 presentation paint survives old red saves, remote meshes and all new spawns',()=>{
  assert.equal(ROADSTER_WHITE,0xeceee9);
  assert.equal(SHOW_CARS.roadster.color,ROADSTER_WHITE);
  for(let i=0;i<256;i++) assert.equal(paintFromSeed('roadster',i).color,ROADSTER_WHITE);
  const old=0xa61c26;
  for(const kind of ['roadster','tesla']){
    const mesh=makeCarMesh(old,kind).group;
    assert.equal(mesh.userData.carState.hex,kind==='roadster'? ROADSTER_WHITE : old);
  }
  const garage=new Garage({parked:[],vehicles:new Vehicles(new THREE.Scene())});
  garage.restore({kind:'roadster',fuel:87,damage:.13,x:12,z:50,parkIdx:null,color:old,look:32,h:0},true);
  const saved=garage.snapshot();
  assert.equal(saved.color,ROADSTER_WHITE);
  assert.equal(saved.look,32);
  assert.equal(saved.fuel,87);
  assert.equal(saved.damage,.13);
});

test('two fixed buckets, one landscape panel, short steering travel and clear sightline',()=>{
  const fleet=new Vehicles(new THREE.Scene());
  const car=fleet.add('roadster',0,0,0);
  const root=attachCabin(car),{spec,panel,steering}=root.userData;
  assert.equal(spec.nSeats,2);
  assert.equal(cabinGlass(car.kind,car.color).S[3],0);
  assert.ok(steering.geometry.userData.grip.yoke);
  assert.equal(panel.mesh.geometry.attributes.position.count,4);
  const eye=eyeAnchor(car);
  for(const mesh of [steering,panel.mesh]){
    const box=new THREE.Box3().setFromObject(mesh);
    assert.ok(box.max.y < eye.y-.08);
    assert.ok(box.max.z < eye.z-.28);
  }
  for(const direction of [-1,0,1]){
    car.steer=CAR.steerMax*direction;
    fleet.update(.016);
    assert.ok(Math.abs(steering.rotation.z + direction*1.34)<1e-6);
  }
  try{
    seat(car,.016);
    assert.ok(root.getObjectByName('Driver rain').material.uniforms.goldGlass.value);
    assert.ok(root.getObjectByName('Driver lens 0'));
    assert.equal(root.getObjectByName('Hanging pine'),undefined);
    assert.equal(detachCabin(car),true);
    assert.equal(car.mesh.getObjectByName('Driver lens 0'),undefined);
  } finally {seat(null)}
});

test('track page shows live charge, gear, thrusters, route and radio even with sound disabled',()=>{
  const labels=[], g=new Proxy({
    fillText(t){
      labels.push(t);
      if(this.fillStyle==='#170809') labels.push('active '+t);
    }
  }, {get:(obj,key)=>obj[key]??(()=>{})});
  const car={kind:'roadster',speed:12,driveLoad:1};
  fill(car,Infinity);
  const page=roadsterDisplay(g,car);
  const draw=()=>{
    labels.length=0;
    page.draw(43,'13:00',{}, {waypoint:{},nav:{nextTurn:{dir:'left',dist:110}}},
      'Kosmonautů',{station:{name:'FM'},volume:48});
  };
  page.step(.08,{tank:.5,thrust:.68});
  draw();
  for(const label of ['43','active D','100%','2750 PSI','68%','↰ 110 m','FM 48%']) assert.ok(labels.includes(label),label);
  page.step(.1,null);
  draw();
  assert.ok(parseInt(labels.find(t=>t.endsWith('PSI')),10)<2750);
  car.speed=-1;
  draw();
  assert.ok(labels.includes('active R'));
  car.ignition='off';
  draw();
  assert.deepEqual(labels,[]);
});
