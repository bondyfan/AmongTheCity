import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';
import './car-canvas.mjs';
register(new URL('./three-alias.mjs', import.meta.url));

const { Scene } = await import('three');
const { climate } = await import('../js/climate.js');
const { driveStep, Vehicles } = await import('../js/vehicles.js');
const { offroadWheels } = await import('../js/offroad-contact.js');
const { SkidMarks } = await import('../js/skidmarks.js');
const { updateVehicleMud } = await import('../js/vehicle-mud.js');

test('right tyres on a wet verge share their contacts with debris and paint, then rejoin the road', t => {
  const scene = new Scene(), fleet = new Vehicles(scene), marks = new SkidMarks(scene);
  const car = fleet.add('octavia', 0, 30, 0);
  const weather = { ...climate };
  t.after(() => {
    marks.dispose();
    fleet.remove(car);
    updateVehicleMud(1, null, false, null);
    if (!('soilWet' in weather)) delete climate.soilWet;
    Object.assign(climate, weather);
  });
  Object.assign(climate, { rain: 1, wet: 1, soilWet: 1, snow: 0 });
  let probes = 0, verge = true;
  const world = {
    collide: () => false, heightAt: () => 0, supportY: () => 0,
    surfaceY(x) {
      probes++;
      return { y: 0, road: !verge || x <= 0 };
    },
  };
  const dt = 1 / 60;
  car.speed = 10;
  function step() {
    driveStep(car, { gas: .8, steer: 0, brake: false }, dt, world, []);
    const before = probes;
    marks.update(dt, car, world);
    updateVehicleMud(dt, car, false, null);
    assert.equal(probes, before, 'both consumers reuse the physics contacts');
  }
  let thrown = false;
  for (let i = 0; i < 240; i++) {
    step();
    thrown ||= marks.debris.n > 0;
  }
  assert.ok(thrown);
  const dirt = () => car.mesh.userData.carState.body.material.vehicleMud;
  assert.deepEqual(Array.from(dirt().slice(0, 4), Boolean), [false, true, false, true]);
  const load = dirt()[1];
  // The spray dies away much faster than the mud on the body.
  verge = false;
  for (let i = 0; i < 120; i++) step();
  assert.ok(offroadWheels(car).every(w => !w.grass && !w.mud));
  assert.equal(marks.debris.n, 0);
  assert.ok(dirt()[1] > 0 && dirt()[1] < load);
});
