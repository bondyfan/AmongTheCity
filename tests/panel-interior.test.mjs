import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { buildingPlan, planToWorld } from '../js/interiors.js';
import { local } from '../js/panel-plan.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { Group, PerspectiveCamera, Vector3 } = await import('three');
const { PanelHouse } = await import('../js/panel-house.js');
const { mirrorFrustum } = await import('../js/interior-mirror.js');
const { fixtures } = await import('../js/panel-fixtures.js');
const { fittings } = await import('../js/panel-fittings.js');

function setup(w, d, lv) {
  const plan = buildingPlan({ o: [[0, 0], [w, 0], [w, d], [0, d]], lv, t: 'panel', h: lv * 3.1 + .5 }, [], [], 204);
  const house = new PanelHouse({ plan, group: new Group() }, new Map());
  house.show(1, true);
  return house;
}

test('arrival keeps the car visible between releasing a rider and opening the doors', () => {
  const h = setup(64, 12, 6), core = h.p.core, cab = h.cabs.get(core);
  const pos = planToWorld(h.p.fr, core.liftU, core.lift.shaft.v0 + 1, {});
  const player = { pos, y: h.floor.y - .04 };
  Object.assign(cab, { y: player.y, rider: true, to: 1 });
  h.ride = cab;
  h.step(1 / 30, player, []);
  assert.equal(cab.rider, false);
  assert.equal(cab.open, true);
  assert.equal(cab.gate, 0);
  assert.equal(player.y, h.floor.y);
  assert.ok(h.lights.some(lens => lens.target.d.cab === cab));
  assert.ok(fixtures(h).items.some(item => item.style === 'rubber'));
  h.step(1 / 30, player, []);
  assert.ok(cab.gate > 0);
  assert.ok(h.lights.some(lens => lens.target.d.cab === cab));
  h.dispose();
});

test('sliding landing leaves retract into the jambs without crossing into the stair flight', () => {
  for (const h of [setup(21, 19, 12), setup(64, 12, 6)]) {
    for (const [core, cab] of h.cabs) {
      const door = h.floor.doors.find(d => d.core === core);
      cab.at = 1;
      cab.y = h.floor.y;
      for (const gate of [0, .35, .9, 1]) {
        cab.gate = gate;
        const leaves = fixtures(h).solid.filter(b => b.target?.d === door);
        assert.equal(leaves.length, gate === 1 ? 0 : 2);
        for (const leaf of leaves) {
          const x = Math.abs(local(h.p.fr, leaf.x, leaf.z).u - door.u);
          assert.ok(Math.abs(x + leaf.hx - door.width / 2) < 1e-6);
          assert.ok(Math.abs(x - leaf.hx - gate * door.width / 2) < 1e-6);
        }
      }
    }
    h.dispose();
  }
});

test('cab light and floor reflection travel with the car and disappear together on damage', () => {
  const h = setup(21, 19, 12), cab = h.cabs.get(h.p.core);
  cab.rider = true;
  h.show(1, true, true);
  for (const offset of [.1, 1.15]) {
    cab.y = h.floor.y + offset;
    const { lights, items } = fixtures(h);
    assert.equal(lights.length, 1);
    assert.equal(lights[0].style, 'diffuser');
    assert.equal(lights[0].target.d.cab, cab);
    const pool = items.find(b => b.style === 'bounce');
    assert.ok(Math.abs(pool.y - cab.y - .018) < 1e-6);
  }
  h.change(fixtures(h).lights[0].target.d).hp = 0;
  assert.ok(!fixtures(h).items.some(b => ['diffuser', 'bounce'].includes(b.style)));
  h.dispose();
});

test('treads follow the rise and finishes add no obstacles to either flight', () => {
  for (const h of [setup(16, 10, 4), setup(21, 19, 12)]) {
    const { items, solid } = fittings(h.p, 1);
    const steps = h.p.block.cores.reduce((n, c) => n + c.steps, 0);
    const treads = items.filter(b => b.style === 'aggregate' && b.hz < .5 && b.hy < .01);
    assert.equal(treads.length, 4 * steps);
    assert.ok(treads.every(b => !solid.includes(b)));
    assert.ok(!solid.some(b => ['contact', 'brushed', 'enamel', 'plaster'].includes(b.style)));
    h.dispose();
  }
});

test('a rotated mirror projects both edges and vertical centre correctly for an off-axis eye', () => {
  for (const yaw of [0, .79, -2.97]) {
    const camera = new PerspectiveCamera(), centre = new Vector3(331, 219, -2047);
    const n = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const right = new Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const eye = centre.clone().addScaledVector(n, 2.58).addScaledVector(right, .44);
    eye.y += .14;
    assert.ok(mirrorFrustum(camera, eye, centre, yaw, 1.06, .87));
    camera.updateMatrixWorld();
    for (const x of [-1, 0, 1]) {
      const projected = centre.clone().addScaledVector(right, x * .53).project(camera);
      assert.ok(Math.abs(projected.x + x) < 1e-6 && Math.abs(projected.y) < 1e-6);
    }
    assert.equal(mirrorFrustum(camera, centre.clone().sub(n), centre, yaw, 1.06, .87), false);
  }
});
