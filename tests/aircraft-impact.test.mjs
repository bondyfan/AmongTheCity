import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));

const { Fighter } = await import('../js/aircraft.js');
const { TreeSolids } = await import('../js/treesolid.js');
const { boxHit } = await import('../js/interior-ray.js');
const vitals = await import('../js/vitals.js');
const terrain = 221;
const scene = { add() {} };
const dt = 0.05;
const rect = (x, z, w, l) => [
  [x, z],
  [x + w, z],
  [x + w, z + l],
  [x, z + l],
];
const building = (z = 45) => ({ _id: 1, _lm: '', h: 12, o: rect(48, z, 4, 0.06) });
const car = (x = 50, z = 45) => ({
  x,
  z,
  y: terrain,
  heading: Math.PI / 2,
  len: 4.7,
  wid: 1.83,
  height: 1.5,
  speed: 0,
});
function setup({ cars = [], buildings = [], altitude = 0, speed = 690 } = {}) {
  const world = {
    heightAt: () => terrain,
    _base: () => terrain,
    jetVehicles: () => cars,
    city: { chunkIndex: new Map([['0,0', { buildings }]]) },
    trunks: new TreeSolids(),
  };
  const jet = new Fighter(scene, 50, 60, 0, world);
  jet.speed = speed;
  if (altitude) {
    jet.y = terrain + altitude;
    jet.airborne = true;
  }
  return { jet, world };
}

// A linden crown, 3 m radius, centre 6.2 m above its foot. Decode the same
// matrix and colour tags as a streamed chunk including its vertical origin.
function tree(world, x = 50, z = 45) {
  world.trunks.register('0,0', {
    gx: 0,
    gy: terrain,
    gz: 0,
    n: 1,
    fold: 1,
    col: new Uint8Array([0, 0, 0]),
    a: new Float32Array([3, 0, 0, 0, 0, 3.8, 0, 0, 0, 0, 3, 0, x, 6.2, z, 1]),
  });
}

test('the first of several obstacles stops a fast Gripen before its nose enters it', () => {
  const { jet, world } = setup({ cars: [car(50, 41)], buildings: [building(47)] });
  tree(world, 50, 35);
  jet.update(dt, {}, world);
  assert.equal(jet.impact?.kind, 'building');
  assert.ok(jet.z > 54.45 && jet.z < 54.6);
  assert.equal(jet.mesh.position.z, jet.z);
  assert.equal(jet.speed, 0);
  assert.equal(jet.reheat, false);
  for (let i = 0; i < 80; i++) jet.update(dt, { throttle: 1 }, world);
  assert.ok(jet.z >= 54.45, 'holding thrust must not creep through the wall');
});

test('parked car, moving vehicle, wing-only contact and overflight', () => {
  for (const [other, altitude, expected] of [
    [car(), 0, true],
    [car(56, 44), 0, true],
    [car(57, 44), 0, false],
    [{ ...car(58, 44), speed: 60 }, 0, true],
    [car(), 4, false],
    [{ ...car(), tallY: 3.5 }, 4, true],
    [car(), 7, false],
    [{ ...car(), mesh: { visible: false } }, 0, false],
  ]) {
    const { jet, world } = setup({ cars: [other], altitude });
    jet.update(dt, {}, world);
    assert.equal(jet.impact?.car, expected ? other : undefined, JSON.stringify(other) + ' at ' + altitude);
    assert.equal(jet.speed === 0, expected);
  }
});

test('trunks and crowns block a wing even across a full speed step, with clear air above', () => {
  for (const [x, altitude, expected] of [
    [50, 0, true],
    [54.1, 0, true],
    [55, 0, false],
    [50, 8, true],
    [55, 6, true],
    [50, 12, false],
  ]) {
    const { jet, world } = setup({ altitude });
    tree(world, x);
    jet.update(dt, {}, world);
    assert.equal(jet.impact?.kind, expected ? 'tree' : undefined, 'tree x=' + x + ' altitude=' + altitude);
  }
  const { jet, world } = setup();
  tree(world);
  world.trunks.unregister('0,0');
  jet.update(dt, {}, world);
  assert.equal(jet.impact, null);
});

test('bank rotates the tips, and elevated walls leave the passage below them clear', () => {
  for (const [roll, expected] of [
    [0, false],
    [-Math.PI / 2, true],
  ]) {
    const { jet, world } = setup({ cars: [car()], altitude: 5 });
    jet.roll = roll;
    jet.update(dt, {}, world);
    assert.equal(!!jet.impact, expected);
  }
  for (const altitude of [0, 8, 16]) {
    const { jet, world } = setup({ buildings: [{ ...building(), y: 6 }], altitude });
    jet.update(dt, {}, world);
    assert.equal(!!jet.impact, altitude === 8);
  }
});

test('a steep descent hits the roof but can pass through an open courtyard', () => {
  for (const open of [false, true]) {
    const f = { ...building(), o: rect(15, 10, 75, 90), i: open ? [rect(35, 25, 30, 50)] : [] };
    const { jet, world } = setup({ altitude: 19, speed: 125, buildings: [f] });
    jet.vy = -180;
    jet.update(dt, {}, world);
    assert.equal(!!jet.impact, !open);
    if (!open) assert.ok(jet.y > terrain + 12);
  }
});

test('active buildings use the remaining pieces, not the hidden footprint', () => {
  for (const intact of [true, false]) {
    const { jet, world } = setup({ buildings: [building()], altitude: 6 });
    const wall = { x: 50, y: terrain + 6, z: 40, hx: 10, hy: 6, hz: 0.05, yaw: 0 };
    world.interiors = { hidden: new Set([1]), traceImpact: (o, d, m) => (intact ? boxHit(wall, o, d, m) : null) };
    jet.update(dt, {}, world);
    assert.equal(!!jet.impact, intact);
    if (intact) assert.ok(jet.z > 47 && jet.z < 48);
  }
});

test('a taxi bump is survivable, but a full speed strike costs the pilot health once', () => {
  for (const speed of [3, 10, 110]) {
    const { jet, world } = setup({ speed, cars: [car(50, 51.6)] });
    vitals.reset();
    vitals.update(dt, { jet });
    jet.update(dt, {}, world);
    assert.equal(jet.impact?.kind, 'vehicle');
    vitals.update(dt, { jet });
    const hp = vitals.hp();
    assert.equal(vitals.down(), speed === 110);
    assert.equal(hp === vitals.hpMax(), speed === 3);
    vitals.update(dt, { jet });
    assert.equal(vitals.hp(), hp, 'a second reading of the same impact must not cost health');
    jet.update(dt, {}, world);
    vitals.update(dt, { jet });
    assert.equal(jet.impact, null);
    assert.equal(vitals.hp(), hp);
  }
});

test('after contact with a roof, a stalled fighter settles and allows exit', () => {
  const { jet, world } = setup({ altitude: 15, speed: 0, buildings: [{ ...building(), o: rect(30, 40, 40, 40) }] });
  for (let i = 0; i < 80; i++) jet.update(dt, {}, world);
  assert.equal(jet.airborne, false);
  assert.ok(jet.y >= terrain + 12 && jet.y < terrain + 14);
  assert.equal(jet.impact, null);
});

test('a moving car can hit a stationary Gripen', () => {
  const other = { ...car(58, 64), speed: 60 };
  const { jet, world } = setup({ cars: [other], speed: 0 });
  jet.update(dt, {}, world);
  assert.equal(jet.impact?.car, other);
  assert.equal(jet.impact.speed, 60);
});
