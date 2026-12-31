import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { makeDriverView, chaseRig } from '../js/driving-view.js';
import { classicCabin } from '../js/classic-gauges.js';
register(new URL('./three-alias.mjs', import.meta.url));

const { cabinSpec, eyeAnchor, seatAnchor, cabinGlass, CAR_KINDS, kindOf } = await import('../js/vehicles.js');
const { seatX } = await import('../js/seating.js');
const { buildDashboard } = await import('../js/dashboard.js');
const { buildHull, makeShape, Soup } = await import('../js/carbody.js');
const { STYLE } = await import('../js/cardetail.js');

test('the Roadster front wheel liners stay under the bonnet', () => {
  const shape = makeShape(kindOf('roadster'), STYLE.roadster);
  for (const lod of [false, true]) {
    const dark = new Soup();
    buildHull(shape, { paint: new Soup(), dark, lod });
    let checked = 0;
    for (let i = 0; i < dark.p.length; i += 3) {
      const [x, y, z] = dark.p.slice(i, i + 3);
      if (z >= 0 || Math.abs(x) > .7) continue;
      assert.ok(shape.topAt(z, x) > y, 'liner above hood at ' + [x, y, z]);
      checked++;
    }
    assert.ok(checked > 0);
  }
});

test('eyes follow each rider and the gauges clear the wheel', () => {
  for (const kind of [...CAR_KINDS, 'semi', 'trolleybus', 'roadster']) {
    const s = cabinSpec(kind);
    for (const seat of [0, 1]) {
      const eye = eyeAnchor({ kind }, seat), anchor = seatAnchor({ kind }, seat);
      assert.equal(eye.x, seatX(anchor.x), kind);
      assert.ok(eye.y > s.beltY && eye.y < s.linerY, kind);
    }
    const glass = cabinGlass(kind, 0x667788);
    if (!glass) continue;
    const wx = glass.W[0];
    assert.ok(Math.abs(wx + s.seatX) < .045, kind);
    const dash = buildDashboard(s, 1, wx);
    const attr = dash.instruments.attributes;
    const ev = kind === 'tesla' || kind === 'roadster';
    assert.equal(attr.position.count, ev ? 4 : 8, kind);
    assert.equal(!!dash.phone,classicCabin(kind),kind);
    if (!ev) {
      // The top of the tilted rim is the point closest to the dash.
      const farEdge = s.wheelZ - s.wheelR * Math.sin(s.rake) - .025;
      for (let i=0; i<4; i++) assert.ok(attr.position.getZ(i) < farEdge, kind);
    }
    for (const part of [dash.fascia, dash.instruments, dash.steering]) {
      assert.ok(part.attributes.position.array.every(Number.isFinite), kind);
    }
  }
});

test('head turns with the body even across north, manual look survives a corner, exit resets it', () => {
  const view = makeDriverView();
  const car = { heading: 3.14, yaw: .9, speed: 20, _acc: -10 };
  view(car, 1/60, .4, false);
  car.heading = -3.1;
  const manual = view(car, 1/60, 0, false);
  assert.ok(Math.abs(manual.yaw - car.heading - .4) < 1e-6);
  for (let i=0; i<120; i++) view(car, 1/60, 0, true);
  assert.ok(manual.yaw > car.heading && manual.yaw < car.heading + .14);
  assert.ok(manual.z < 0 && manual.z > -.023);
  assert.ok(Math.abs(manual.x) <= .022);
  view(null);
  assert.equal(view(car, 1/60, 0, false).yaw, car.heading);
});

test('chase rig preserves zoom, and leaves room behind long vehicles', () => {
  for (const kind of CAR_KINDS) {
    const k = kindOf(kind), car = { kind, len:k.len };
    const rig = chaseRig(car, 5, 0, 16/9);
    assert.ok(rig.distance > k.len * .5 + 2.8, kind);
    assert.ok(chaseRig(car, 5, 0, .55).distance > rig.distance);
    assert.ok(chaseRig(car, 5, 1, 16/9).fov > rig.fov);
    assert.ok(Math.abs(chaseRig(car, 14, 0, 16/9).distance - rig.distance - 9) < 1e-10);
  }
});
