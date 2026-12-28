import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import { DRIVE_DAMAGE, enginePowerLoss, frontPowerLoss } from '../js/drive-damage.js';
import { ignitionStep } from '../js/ignition.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { Scene } = await import('three');
const { Vehicles, driveStep, kindOf } = await import('../js/vehicles.js');
const { crushImpact } = await import('../js/crumple.js');
const { Gunfire } = await import('../js/copfire.js');
const { damageCar } = await import('../js/shot-car.js');
const { straighten } = await import('../js/garage.js');

const asphalt = { surfaceY: () => ({ y:0, road:true }), collide: () => false };
const wall = { ...asphalt, collide(p, r) {
  if (p.z >= r) return false;
  p.z = r;
  return true;
} };

function fixture(t) {
  const fleet = new Vehicles(new Scene());
  t.after(() => { for (const car of [...fleet.cars]) fleet.remove(car); });
  return (kmh = 0, kind = 'octavia') => {
    const car = fleet.add(kind, 0, kindOf(kind).len/2+.24, 0, 0x842122, 0);
    car.ignition = 'running';
    if (kmh) {
      car.speed = kmh/3.6;
      for (let i=0; i<60 && !car.impactV; i++) driveStep(car, {gas:0}, 1/60, wall);
      assert.equal(car.impactWith, 'wall');
      assert.ok(car.damage > 0 && car.speed < 0);
    }
    return car;
  };
}

function rounds(car, count) {
  // Zero scatter, real occupied-car trace and damage path, no audio or FX.
  const gun = new Gunfire({ rnd:() => .25, audio:{report(){}}, vitals:{damage(){}} });
  const before = car.damage ?? 0;
  car.mesh.position.set(car.x,car.y,car.z);
  for (let i=0; i<count; i++) gun.shoot(car.x,car.y+1.42,car.z+10,{car},false);
  assert.equal(gun.stats.hitCar, count);
  assert.ok(Math.abs(car.damage-before-count*.012) < 1e-9);
  gun.dispose();
}

function run(car, hz=60) {
  // Same standing start after the collision impulse. Keep all damage.
  Object.assign(car,{x:0,z:0,heading:0,steer:0,speed:0,_lat:0,yaw:0});
  const gas = {gas:1,steer:0};
  let atFive, toHundred = Infinity;
  for (let i=1; i<=180*hz; i++) {
    driveStep(car,gas,1/hz,asphalt);
    if (i===5*hz) atFive = car.vGround*3.6;
    if (car.vGround*3.6>=100 && toHundred===Infinity) toHundred = i/hz;
  }
  return {atFive, toHundred, top:car.vGround*3.6};
}

test('light frontal damage and police rounds preserve acceleration and full speed together and alone', t => {
  const add=fixture(t), healthy=run(add());
  assert.ok(healthy.top > .99*kindOf('octavia').vmax*3.6 && healthy.toHundred<6);
  for (const [kmh, shots] of [[30,0],[0,10],[36,6],[40,10]]) {
    const car=add(kmh);
    if (shots) rounds(car,shots);
    assert.ok(car.damage>0 && !car.flatTyres);
    assert.equal(enginePowerLoss(car),0);
    assert.deepEqual(run(car),healthy);
  }
});

test('light hits on heavy vehicles can fully deform panels without disabling wheels or drive', t => {
  const add=fixture(t);
  for (const kind of ['van','semi']) {
    const car=add(36,kind);
    assert.ok(car.crush.bent.some(Boolean) && !car.flatTyres);
    assert.deepEqual(run(car,30),run(add(0,kind),30));
  }
});

test('a single continuous impact charges only the increase, even after mesh saturation', t => {
  const add=fixture(t), car=add(0,'semi'), mass=kindOf(car.kind).mass;
  const hit={work:0};
  const nose=car.z-(car.len/2-.2); // same contact point as both front wall probes
  const strike=energy=>crushImpact(car,hit,mass,energy*mass,0,nose,0,1,false,.85);
  strike(DRIVE_DAMAGE.powerStart);
  assert.equal(enginePowerLoss(car),0);
  strike(DRIVE_DAMAGE.punctureStart);
  assert.ok(enginePowerLoss(car)>0 && enginePowerLoss(car)<.02 && !car.flatTyres);
  strike(140);
  strike(130);
  strike(140);
  assert.ok(Math.abs(enginePowerLoss(car)-frontPowerLoss(140))<1e-10);
  assert.ok(car.flatTyres);
});

test('a hard frontal crash costs pull and speed, a repair restores both, and a wreck cannot drive', t => {
  const add=fixture(t);
  const healthy=run(add()), mild=add(45), hard=add(72);
  assert.ok(enginePowerLoss(mild)>0 && enginePowerLoss(mild)<.01 && !mild.flatTyres);
  assert.ok(run(mild).atFive > healthy.atFive*.99);
  assert.ok(hard.damage<1 && enginePowerLoss(hard)>.3 && hard.flats.count===2);
  const damaged=run(hard);
  assert.ok(damaged.atFive < healthy.atFive*.75 && damaged.toHundred > 2*healthy.toHundred);
  assert.ok(damaged.top>90 && damaged.top<healthy.top*.7);
  straighten(hard);
  assert.deepEqual(run(hard),healthy);
  hard.damage=.99;
  rounds(hard,1);
  assert.equal(enginePowerLoss(hard),1);
  assert.equal(ignitionStep(hard,0),'stop');
  hard.speed=0;
  driveStep(hard,{gas:1},1/60,asphalt);
  assert.equal(hard.speed,0);
});

test('a genuine puncture still adds resistance, multiple flats are worse and do not cut engine power', t => {
  const car=fixture(t)(), healthy=run(car);
  const hit=index=>damageCar({object:car,part:'tyre',index});
  hit(0);
  const one=run(car);
  assert.ok(one.atFive>healthy.atFive*.85 && one.atFive<healthy.atFive);
  assert.ok(one.top>healthy.top*.65 && one.top<healthy.top);
  hit(1);
  const two=run(car);
  assert.equal(enginePowerLoss(car),0);
  assert.ok(two.top<one.top && two.toHundred>one.toHundred);
});
