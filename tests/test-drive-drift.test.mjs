import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { GATE, SITE, START, WIDTH } from '../js/test-drive/course.js';
import { sitePlan } from '../js/test-drive/site.js';
import { climate } from '../js/climate.js';
import { carControls } from '../js/carcontrol.js';
import { offroadWheels } from '../js/offroad-contact.js';
import { roadDrift } from '../js/drift-road.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { Scene } = await import('three');
const { driveStep, kindOf } = await import('../js/vehicles.js');
const { SkidMarks } = await import('../js/skidmarks.js');
const { SURF } = await import('../js/surfaces.js');
const plan = sitePlan(), { course } = plan;
const world = { circuit: plan, collide: plan.collide,
  surfaceY: (x, z, y, track) => plan.contact(x, z, track, {}) };
const street = { collide: () => false, surfaceY: () => ({ y: 0, road: true }) };
const traffic = { edgesNear() {} }; // The race course is absent from the street tiles.
const saved = { ...climate };
test.beforeEach(() => Object.assign(climate, { rain: 0, wet: 0, snow: 0, flakes: 0 }));
test.afterEach(() => Object.assign(climate, saved));

function carAt(kind, s = -28, offset = 0, direction = 1) {
  const { len, wid } = kindOf(kind), q = course.point(s, offset);
  const x = SITE.x + q.x, z = SITE.z + q.z;
  return { kind, len, wid, x, z, y: world.surfaceY(x, z).y, speed: 0, steer: 0, yaw: 0,
    heading: Math.atan2(-q.nz * direction, q.nx * direction), ignition: 'running', testDrive: 'loan' };
}

for (const kind of ['silvia', 'rx7']) {
  test(kind + ' follows both Brno bends on throttle with no public street under the car', () => {
    for (const [s, side] of [[565, 1], [797, -1]]) for (const hz of [20, 60, 120]) {
      const car = carAt(kind, s);
      car.speed = 19;
      let helped = false, gained = false, slip = 0, worst = 0;
      for (let i = 0; i < 2.25 * hz; i++) {
        const t = i / hz;
        driveStep(car, { traffic, gas: 1, brake: t < .16, steer: t < .45 ? side : 0 }, 1 / hz, world);
        const r = car._driftRoad;
        helped ||= r?.help > 0 && side * r.accel > 0;
        gained ||= car.driftBoost > 0;
        slip = Math.max(slip, -side * Math.atan2(car._lat, car.speed));
        worst = Math.max(worst, course.project(car.x - SITE.x, car.z - SITE.z).distance);
      }
      assert.ok(helped, 'no guidance at ' + s);
      assert.ok(worst < WIDTH / 2, 'deviation ' + worst + ' at ' + s);
      assert.ok(gained && slip > .5, 'no powered slide at ' + s);
      assert.equal(car.offroad, 0);
    }
  });

  test(kind + ' burns both rear tyres at the grid just as on dry street asphalt', () => {
    function burn(map, car) {
      const marks = new SkidMarks(new Scene());
      const ctl = carControls({ keys: new Set(['Space', 'KeyW']), moveX: 0, moveZ: -1 });
      try {
        for (let i = 0; i < 100; i++) {
          driveStep(car, { ...ctl, traffic }, 1 / 60, map);
          marks.update(1 / 60, car, map);
        }
        assert.ok(car._drift.burn && !car.vGround && !car.driftBoost);
        const tyres = offroadWheels(car);
        assert.ok(tyres.length === 4 && tyres.every(p => p.grounded && !p.loose));
        assert.deepEqual(tyres.map(p => p.treadSpeed), [0, 0, 21, 21]);
        assert.equal(marks._n, 2);
        assert.ok(marks.smoke.mesh.visible && marks.smoke.rear.every(w => w.live && w.heat > .8));
        return marks.smoke.mesh.geometry.instanceCount;
      } finally { marks.dispose(); }
    }
    const trial = carAt(kind);
    const normal = { ...trial, testDrive: undefined, x: 0, z: 0, y: 0 };
    assert.equal(burn(world, trial), burn(street, normal));
    assert.ok(Math.hypot(trial.x - START.x, trial.z - START.z) < .001);
  });

  test(kind + ' accepts throttle one frame before Space only from rest on dry pavement', () => {
    for (const hz of [20, 60, 120]) for (const mode of ['grid', 'street', 'rolling', 'wet', 'grass', 'late']) {
      const map = mode === 'street' ? street : world;
      const car = mode === 'grass' ? carAt(kind, 350, 16) : carAt(kind);
      if (map === street) Object.assign(car, { y: 0, testDrive: undefined });
      climate.wet = climate.rain = +(mode === 'wet');
      if (mode === 'rolling') car.speed = .18;
      for (let i = 0; i < (mode === 'late' ? hz : 1); i++) {
        driveStep(car, { gas: 1 }, 1 / hz, map);
      }
      assert.ok(car.speed > .035);
      for (let i = 0; i < 2 * hz; i++) {
        driveStep(car, { gas: 1, brake: true }, 1 / hz, map);
        if (car._drift?.burn) assert.equal(car.vGround, 0);
      }
      assert.equal(!!car._drift?.burn, mode === 'grid' || mode === 'street', mode + ' at ' + hz);
    }
  });
}

test('gravel and grass beside the circuit do not give asphalt grip, guidance or rubber smoke', () => {
  for (const [s, offset, id] of [[599, -16, SURF.gravel], [350, 16, SURF.grass]]) {
    const car = carAt('silvia', s, offset), marks = new SkidMarks(new Scene());
    try {
      for (let i = 0; i < 90; i++) {
        driveStep(car, { traffic, gas: 1, brake: true, steer: 0 }, 1 / 60, world);
        marks.update(1 / 60, car, world);
      }
      assert.ok(car.offroad > .8 && offroadWheels(car).every(p => p.loose && p.id === id));
      assert.equal(marks.smoke.n, 0);
      Object.assign(car, { speed: 18, _drift: { side: 1 }, offroad: 0 });
      roadDrift(car, traffic, world, 1, 1, false, 1 / 60);
      assert.equal(car._driftRoad, null);
    } finally { marks.dispose(); }
  }
});

test('a public visit can follow the course either way without a traffic graph or a loan', () => {
  for (const direction of [1, -1]) {
    const car = carAt('rx7', 599, 0, direction);
    delete car.testDrive;
    car.speed = 19;
    car._drift = { side: direction };
    roadDrift(car, null, world, direction, 1, false, 1 / 60);
    assert.ok(car._driftRoad?.help > 0 && car._driftRoad.accel * direction > 0);
    roadDrift(car, traffic, { ...world, circuit: null }, direction, 1, false, 1 / 60);
    assert.equal(car._driftRoad, null);
    assert.equal(car.driftBoost, 0);

    const grid = carAt('silvia', -direction, 0, direction);
    grid.speed = 19;
    grid._drift = { side: direction };
    roadDrift(grid, traffic, world, direction, 1, false, 1 / 60);
    const path = grid._driftRoad;
    grid.x += 2 * direction;
    roadDrift(grid, traffic, world, direction, 1, false, 1 / 60);
    assert.ok(path && path === grid._driftRoad && !path.help && !grid.driftBoost);
  }
});

test('the pit apron, exit lane and a sideways crossing cannot acquire the racing line', () => {
  const across = carAt('rx7', 599);
  across.heading += Math.PI / 2;
  for (const car of [across, carAt('silvia', 100, 17),
    { ...carAt('silvia'), x: SITE.x + GATE, z: SITE.z - 300 }]) {
    assert.ok(world.surfaceY(car.x, car.z).road);
    car.speed = 19;
    car._drift = { side: 1 };
    roadDrift(car, { edgesNear: () => assert.fail('street lookup on site') }, world, 1, 1, false, 1 / 60);
    assert.equal(car._driftRoad, null);
  }
});
