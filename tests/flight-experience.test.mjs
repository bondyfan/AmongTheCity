import test from 'node:test';
import assert from 'node:assert/strict';
import { securityPlan, screening, SCAN_TIME } from '../js/flight-screening.js';
import { aisleWalk } from '../js/flight-aisle.js';
import { flightSequence } from '../js/flight-sequence.js';
import { LKPD } from '../js/flight-airports.js';

import { register } from 'node:module';
import { seatAt, AIRLINER } from '../js/airliner-layout.js';
register(new URL('./three-alias.mjs', import.meta.url));
const { flightCamera } = await import('../js/flight-camera.js');
const { PerspectiveCamera, Group, Vector3 } = await import('three');
const { fanGeometry, fanPosition } = await import('../js/airliner-engines.js');
const { Bag } = await import('../js/airliner-geom.js');

for (const home of ['LKPD', 'LKPR', 'SEZ']) {
  const plan = securityPlan(home);
  for (const l of plan.lanes)
    test(home + ' screening at detector ' + l.u, () => {
      const p = (d, u = l.u) => plan.point(u, l.arch + d * plan.dir);
      const scan = screening(plan);
      assert.equal(scan.collide(p(-0.05), 0.3), true);
      assert.equal(scan.use(p(2)), null);
      assert.equal(scan.use(p(-3)), 'scan');
      assert.equal(scan.collide(p(-0.1), 0.3), false);
      assert.equal(scan.collide(p(-0.1, l.u + 1), 0.3), true);
      scan.step(0.1, p(0.1, l.u + 1));
      assert.equal(scan.passed, false);
      scan.step(0.1, p(-0.1));
      scan.step(0.1, p(0.1));
      assert.equal(scan.passed, true);
      assert.equal(scan.use(p(2)), null);
      scan.step(SCAN_TIME, p(2));
      assert.equal(scan.use(p(-2)), null);
      assert.equal(scan.use(p(2)), 'security');
      assert.equal(scan.lane, null);
      assert.equal(scan.use(p(2)), null);
    });
}

test('seat to lavatory, close door, wash and rejoin row 14 without crossing a bulkhead', () => {
  const w = aisleWalk();
  const go = (seconds, yaw) => {
    for (let i = 0; i < seconds * 60; i++) w.move(1 / 60, { moveZ: -1 }, yaw);
  };
  assert.ok(w.nearSeat);
  go(9, Math.PI);
  assert.ok(w.z > 12 && w.z < 13);
  go(1, -Math.PI / 2);
  assert.ok(!w.inside);
  assert.equal(w.use(), 'open');
  go(2, -Math.PI / 2);
  assert.ok(w.inside);
  assert.equal(w.door, 0);
  assert.equal(w.use(), 'wash');
  assert.equal(w.use(), 'open');
  go(2, Math.PI / 2);
  assert.ok(!w.inside);
  go(9, 0);
  assert.ok(w.nearSeat);
  assert.equal(w.use(), 'sit');
  go(20, 0);
  assert.ok(w.z > -15);
});

test('direct skip resets approach and parks on the destination stand while ground streams', () => {
  let h = 0;
  const s = flightSequence(LKPD, () => h);
  s.arrive(LKPD);
  s.park();
  assert.equal(s.phase, 'parked');
  assert.equal(s.m.x, LKPD.stand.x);
  assert.equal(s.m.heading, LKPD.stand.heading);
  assert.equal(s.m.speed, 0);
  assert.equal(s.open, false);
  h = 219;
  s.update(14);
  assert.equal(s.open, true);
  assert.equal(s.m.y, h);
});

test('window sides have downward sightlines and a distinct buckle target', () => {
  const c = flightCamera(),
    camera = new PerspectiveCamera(),
    group = new Group();
  const sight = () => {
    c.frame(camera, 0.02, null, group, () => 0, null, 0);
    return camera.getWorldDirection(new Vector3());
  };
  c.lap();
  assert.ok(c.aimed);
  c.window();
  assert.ok(!c.aimed);
  assert.ok(sight().x < 0 && sight().y < -0.2);
  assert.ok(Math.abs(camera.position.z - seatAt(14, 'A').z) < 0.04);
  c.side(1);
  assert.equal(c.savedView, 'starboard');
  assert.ok(sight().x > 0 && sight().y < -0.3);
  assert.ok(camera.position.z < AIRLINER.engineZ - AIRLINER.nacelleLength / 2);
  c.side(-1);
  assert.equal(c.savedView, 'window');
  c.window();
  assert.equal(c.mode, 'seat');
  assert.ok(!c.aimed);
});

test('fan and spinner stay behind the intake and within the inner duct', () => {
  const v = fanGeometry(new Bag()).build().getAttribute('position');
  for (let i = 0; i < v.count; i++) {
    assert.ok(v.getZ(i) + fanPosition(1).z > AIRLINER.engineZ - AIRLINER.nacelleLength / 2);
    assert.ok(Math.hypot(v.getX(i), v.getY(i)) < 0.856);
  }
});

test('standing up by the window keeps the camera under the curved fuselage and the overhead bin', () => {
  const view = flightCamera(),
    camera = new PerspectiveCamera(),
    group = new Group();
  for (let i = 0; i <= 30; i++) {
    const seat = seatAt(14, 'A');
    view.movingSeat(camera, group, { x: seat.x, h: 1.205 + (0.425 * i) / 30, z: seat.z, yaw: 0 });
    const { x, y } = camera.position;
    assert.ok(
      (x / AIRLINER.fuselageHalfWidth) ** 2 + ((y - AIRLINER.fuselageCentreY) / AIRLINER.fuselageHalfHeight) ** 2 < 0.94
    );
    assert.ok(y < AIRLINER.floorY + 1.46);
  }
});
