import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { climate } from '../js/climate.js';
import { parkMotion } from '../js/carcontrol.js';
import { roadDrift } from '../js/drift-road.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { driveStep, kindOf } = await import('../js/vehicles.js');
const world = { collide: () => false, surfaceY: () => ({ y: 0, road: true }) };
const slip = c => -Math.atan2(c._lat, c.speed);
const original = { wet: climate.wet, rain: climate.rain, snow: climate.snow };
test.beforeEach(() => Object.assign(climate, { wet: 0, rain: 0, snow: 0 }));
test.afterEach(() => Object.assign(climate, original));

function road(pts, exits = [], w = 8) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    const [x, z] = pts[i], [u, v] = pts[i - 1];
    cum.push(cum[i - 1] + Math.hypot(x - u, z - v));
  }
  const dir = i => pts[i + 1].map((p, j) => (p - pts[i][j]) / (cum[i + 1] - cum[i]));
  const [fdx, fdz] = dir(0), [ldx, ldz] = dir(pts.length - 2);
  const e = { pts, cum, len: cum.at(-1), fdx, fdz, ldx, ldz, road: { w }, b: { out: exits } };
  e.a = { out: [e] };
  return e;
}

function curve() {
  const pts = Array.from({ length: 13 }, (_, i) =>
    [20 * (1 - Math.cos(i * Math.PI / 24)), -20 * Math.sin(i * Math.PI / 24)]);
  return road([[0, 100], ...pts, [120, -20]]);
}

function car(kind, z = 6) {
  const { len, wid } = kindOf(kind);
  return { kind, len, wid, x: 0, y: 0, z, speed: 60 / 3.6, steer: 0, heading: 0, espEnabled: true };
}

const graph = e => ({ edgesNear: (x, z, visit) => visit(e) });
const input = (traffic, t, side = 1) => ({ traffic, brake: t < .13, gas: 1, steer: t < .43 ? side : 0 });

for (const kind of ['silvia', 'rx7']) {
  test(kind + ' earns speed through a real change of direction and recovers on throttle', () => {
    for (const wet of [0, 1]) {
      Object.assign(climate, { wet, rain: wet });
      const traffic = graph(curve()), c = car(kind);
      let peak = 0, gained = false, finish = 0;
      for (let i = 0; i < 240; i++) {
        driveStep(c, input(traffic, i / 60), 1 / 60, world);
        const distance = c.z > 0 ? c.x : c.x > 20 ? c.z + 20 : Math.hypot(c.x - 20, c.z) - 20;
        assert.ok(Math.abs(distance) < 3.5);
        if (c.x >= 45 && !finish) finish = (i + 1) / 60;
        peak = Math.max(peak, slip(c));
        if (c.driftBoost) {
          assert.ok(peak > .23 && c.x > 2);
          gained = true;
        }
      }
      assert.ok(gained && peak > .62 && finish > 0 && finish < 2.8);
      assert.ok(Math.abs(slip(c)) < .025 && Math.abs(c.heading + Math.PI / 2) < .07);
      assert.equal(c.driftBoost, 0);
    }
  });

  test(kind + ' follows the chosen exit across a junction despite a countersteer tap', () => {
    for (const hz of [20, 60, 120]) for (const side of [-1, 1]) {
      const straight = road([[0, 0], [0, -100]]);
      const left = road([[0, 0], [-100, 0]]), right = road([[0, 0], [100, 0]]);
      const start = road([[0, 100], [0, 0]], [straight, left, right], 9.5);
      const traffic = graph(start), c = car(kind, 14);
      let picked = null, gained = false;
      for (let i = 0; i < 3 * hz; i++) {
        const t = i / hz, ctl = input(traffic, t, side);
        if (t >= .6 && t < .74) ctl.steer = -side;
        driveStep(c, ctl, 1 / hz, world);
        if (c._driftRoad) picked = c._driftRoad.e;
        gained ||= c.driftBoost > 0;
      }
      assert.equal(picked, side > 0 ? right : left);
      assert.ok(gained && side * c.x > 30 && Math.abs(c.z) < 4);
    }
  });
}

test('a straight slide is unchanged and a burnout never looks for a road', () => {
  let queries = 0;
  const e = road([[0, 100], [0, -100]]);
  const traffic = { edgesNear(x, z, visit) { queries++; visit(e); } };
  const a = car('silvia'), b = car('silvia');
  for (let i = 0; i < 120; i++) {
    driveStep(a, input(traffic, i / 60), 1 / 60, world);
    driveStep(b, input(null, i / 60), 1 / 60, world);
    assert.equal(a.x, b.x);
    assert.equal(a.z, b.z);
    assert.ok(!a.driftBoost);
  }
  assert.equal(queries, 1);
  for (const c of [car('bmw'), car('rx7'), car('silvia')]) {
    if (c.kind === 'rx7') c.speed = 0;
    for (let i = 0; i < 90; i++) {
      const ctl = input(traffic, i / 60);
      if (c.kind !== 'bmw') ctl.brake = c.kind === 'rx7';
      driveStep(c, ctl, 1 / 60, world);
      assert.ok(!c.driftBoost);
    }
  }
  assert.equal(queries, 1);
});

test('a later junction needs fresh turn intent, prolonged countersteering cancels it', () => {
  const straight = road([[0, 0], [0, -100]]), right = road([[0, 0], [100, 0]]);
  const e = road([[0, 100], [0, 0]], [right, straight]);
  const traffic = graph(e), c = car('silvia', 32);
  // The nose points right but the car is still travelling north.
  Object.assign(c, { _drift: { side: 1 }, heading: -.5, _lat: -c.speed * Math.tan(.5) });
  for (; c.z > 12; c.z -= .3) roadDrift(c, traffic, world, 0, 1, false, 1 / 60);
  assert.equal(c._driftRoad.weight, 0);
  roadDrift(c, traffic, world, 1, 1, false, 1 / 60);
  assert.ok(c._driftRoad.help > 0);
  for (let i = 0; i < 21; i++) roadDrift(c, traffic, world, -1, 1, false, 1 / 60);
  assert.equal(c._driftRoad, null);
  assert.ok(!c.driftBoost);
});

test('a road with no connection across the junction cannot take over a drift', () => {
  const crossing = road([[-100, 0], [100, 0]]);
  const main = road([[0, 100], [0, -100]]);
  const traffic = { edgesNear(x, z, visit) { visit(main); visit(crossing); } };
  const c = car('silvia');
  for (let i = 0; i < 120; i++) {
    driveStep(c, input(traffic, i / 60), 1 / 60, world);
    assert.notEqual(c._driftRoad?.e, crossing);
    assert.ok(!c.driftBoost);
  }
});

test('braking, lift, contact, tile eviction and handover cancel the reward', () => {
  for (const reason of ['brake', 'lift', 'hit', 'tile', 'park', 'fuel', 'proxy', 'grass']) {
    const c = car('rx7'), e = curve(), traffic = graph(e);
    for (let i = 0; i < 66; i++) driveStep(c, input(traffic, i / 60), 1 / 60, world);
    assert.ok(c.driftBoost > 0);
    const ctl = input(traffic, 2);
    if (reason === 'brake') ctl.brake = true;
    if (reason === 'lift') ctl.gas = 0;
    if (reason === 'hit') c.impactV = 3;
    if (reason === 'tile') e.a.out.length = 0;
    if (reason === 'fuel') ctl.throttle = () => 0;
    if (reason === 'proxy') c.proxy = true;
    if (reason === 'grass') c.offroad = 1;
    if (reason === 'park') parkMotion(c);
    else driveStep(c, ctl, 1 / 60, world);
    assert.equal(c.driftBoost, 0, reason);
    assert.equal(c._driftRoad, null, reason);
  }
});
