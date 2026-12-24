import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import './car-canvas.mjs';
register(new URL('./three-alias.mjs',import.meta.url));
const {Scene}=await import('three');
const {Vehicles,driveStep,dentCar}=await import('../js/vehicles.js');
const {crushDepth}=await import('../js/crumple.js');
const {straighten}=await import('../js/garage.js');

const world={surfaceY:()=>({y:0,road:true}),collide:()=>false};
function fixture(t) {
  const fleet=new Vehicles(new Scene());
  t.after(()=>{ for (const c of [...fleet.cars]) fleet.remove(c); });
  return (z=0,h=0)=>fleet.add('octavia',0,z,h,0x671317,0);
}

test('absorbed work, a protected cabin and private geometry on both LODs',t=>{
  const add=fixture(t);
  const a=add(),b=add(9), original=b.mesh.userData.carState;
  assert.ok(crushDepth(140)>crushDepth(20));
  assert.ok(crushDepth(140,true)<crushDepth(140));
  const frame=a.mesh.userData.carState;
  const pristine=original.body.geometry.attributes.position.array.slice();
  const wheels=a.wheels.map(w=>w.position.clone());
  dentCar(a,0,.55,-2.16,0,1,crushDepth(320),.78);
  assert.notEqual(frame.body.geometry,original.body.geometry);
  assert.notEqual(frame.far.geometry,original.far.geometry);
  let largest=0,rise=0;
  const after=frame.body.geometry.attributes.position.array;
  for(let i=0;i<pristine.length;i+=3) {
    if (pristine[i+2]>.5) assert.equal(after[i+2],pristine[i+2]);
    largest=Math.max(largest,after[i+2]-pristine[i+2]);
    rise=Math.max(rise,after[i+1]-pristine[i+1]);
  }
  assert.ok(largest>.5 && largest<1);
  assert.ok(rise>.05);
  assert.equal(a.brokenLamps&3,3);
  assert.ok(a.crush.power>.1);
  assert.ok(a.panes && Object.values(a.panes).some(p=>p.hits.length));
  assert.ok(a.wheels[0].position.z>wheels[0].z);
  assert.equal(a.wheels[3].position.z,wheels[3].z);
  for(let i=0;i<5;i++) dentCar(a,0,.55,-2.16,0,1,.65,.78);
  assert.ok(after.every(Number.isFinite));
  for(let i=2;i<pristine.length;i+=3) assert.ok(after[i]-pristine[i]<1);
  assert.deepEqual(original.body.geometry.attributes.position.array,pristine);
  straighten(a);
  assert.equal(a.damage,0);
  assert.equal(a.crush,undefined);
  assert.equal(a.flatTyres|a.brokenLamps,0);
  assert.equal(a._crushR,0);
  assert.equal(frame.body.geometry,original.body.geometry);
  assert.equal(frame.far.geometry,original.far.geometry);
  assert.deepEqual(a.wheels.map(w=>w.position),wheels);
});

test('a light corner impact can rotate the car but cannot keep steering it',t=>{
  const add=fixture(t), dt=1/60;
  for (const side of [-1,1]) {
    const car=add();
    car.speed=5;
    // Clip just one front corner at 18 km/h, then drive on clear asphalt.
    const wall=-(car.len/2-.2+.02);
    driveStep(car,{gas:0,steer:0},dt,{...world,collide(p) {
      if (p.x*side<=.45 || p.z>=wall) return false;
      p.z=wall;
      return true;
    }},null);
    assert.equal(car.impactWith,'wall');
    assert.ok(Math.abs(car.yaw)>.1);
    assert.ok(car.crush.toe[side<0 ? 0 : 1]);
    assert.ok(!car.flatTyres);
    const straight={gas:1,steer:0};
    for (let i=0;i<120;i++) driveStep(car,straight,dt,world,null);
    const {x,z,heading:h}=car;
    for (let i=0;i<300;i++) driveStep(car,straight,dt,world,null);
    assert.ok(Math.hypot(car.x-x,car.z-z)>50);
    assert.equal(car.steer,0);
    assert.ok(Math.abs(car.heading-h)<1e-6);
    assert.ok(Math.abs((car.x-x)*Math.cos(h)-(car.z-z)*Math.sin(h))<.001);
  }
});

test('a hard corner hit can still puncture the tyre and pull until repaired',t=>{
  const add=fixture(t), a=add();
  dentCar(a,-.75,.56,-2,0,1,.5);
  assert.ok(a.crush.bent[0]>a.crush.bent[1]);
  assert.ok(a.crush.toe[0] && !a.crush.toe[1]);
  assert.equal(a.brokenLamps,1);
  assert.equal(a.flatTyres,1);
  a.speed=10;
  for(let i=0;i<30;i++) driveStep(a,{gas:0,steer:0},1/60,world,null);
  assert.ok(Math.abs(a.heading)>.003);
  straighten(a);
  assert.ok(!a.crush);
});

test('opposing vehicles both fold inward at the contact, including the rotated body',t=>{
  const add=fixture(t),a=add(),b=add(-6,Math.PI);
  const front=c=>c.mesh.userData.hulls[0].geometry.attributes.position;
  const minZ=c=>{
    const p=front(c);let z=Infinity;
    for(let i=0;i<p.count;i++)z=Math.min(z,p.getZ(i));
    return z;
  };
  const rest=minZ(a);
  a.speed=20;
  b.speed=8;
  for(let i=0;i<30&&!a.impactV;i++) driveStep(a,{gas:0,steer:0},1/60,world,[b]);
  assert.equal(a.impactWith,'car');
  assert.ok(minZ(a)>rest+.05 && minZ(b)>rest+.05);
});
