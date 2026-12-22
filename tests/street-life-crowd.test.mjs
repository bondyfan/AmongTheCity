import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { way } from './cyclists-fixture.mjs';
register(new URL('./three-alias.mjs', import.meta.url));
const T = await import('three');
const { StreetCrowd, installStreetLife } = await import('../js/street-life.js');
const { climate } = await import('../js/climate.js');
const { Cyclists } = await import('../js/cyclists.js');
const { PLAYER_SCALE } = await import('../js/config.js');
const focus = { x: 0, z: 30 };
const world = {
  heightAt: () => 190,
  supportY: (x, z, y) => (y > 189 ? 190 + 0.01 * x : 180),
  collide: () => false,
};
const dt = 1 / 30;
const spec = (kind, z = 0) => ({ from: [0, z], to: [50, z], kind, seed: 8911, umbrella: true });
function run(crowd, n = 30) {
  for (let i = 0; i < n; i++) crowd.update(dt, focus, []);
}

test('rain follows the weather on existing walkers, leaves busy hands alone and releases idle arms', () => {
  const scene = new T.Scene();
  const c = new StreetCrowd(scene, world);
  const people = c.set(['walk', 'walk', 'bike', 'pram', 'phone', 'bag'].map((k, i) => spec(k, i * 2)));
  run(c, 1);
  assert.equal(c.rain.cloth, undefined);
  const [a, b] = people;
  a.pose = 1;
  b.pose = 2;
  const before = a.cit.parts.elbowR.rotation.x;
  c.rain.update(dt, 1, people, [], focus);
  assert.equal(c.rain.cloth.count, 1);
  assert.equal(c.rain.frame.count, 1);
  assert.ok(a.cit.parts.elbowR.rotation.x > 1.3);
  assert.ok(c.rain.cloth.instanceMatrix.array.every(Number.isFinite));
  b.pose = 0;
  b.x = a.x;
  b.z = a.z;
  c.rain.update(dt, 1, people, [], focus);
  assert.equal(c.rain.cloth.count, 1, 'avoid overlapping canopies');
  c.rain.update(dt, 0, people, [], focus);
  assert.equal(c.rain.cloth.count, 0);
  assert.ok(a.cit.parts.elbowR.rotation.x < before + 0.3);
  c.dispose();
  assert.equal(scene.children.length, 0);
});

test('street users move with their wheels and resolve the deck rather than the water below', () => {
  const scene = new T.Scene(),
    c = new StreetCrowd(scene, world);
  const [bike, pram, walk] = c.set([{ ...spec('bike'), type: 1 }, spec('pram', 2), spec('walk', 4)]);
  run(c, 1);
  const spin = bike.spin,
    crank = bike.crank,
    phase = walk.walkT;
  const wheel = new T.Matrix4(),
    old = new T.Matrix4();
  c.routes.prams.wheels.getMatrixAt(0, old);
  run(c, 29);
  assert.ok(bike.spin > spin && bike.crank > crank && bike.pos > 4);
  assert.ok(Math.abs(bike.pitch - Math.atan(0.01)) < 1e-6);
  assert.equal(c.routes.fleet.wheel.count, 2);
  assert.ok(walk.walkT > phase && pram.x > 1);
  assert.equal(c.routes.prams.wheels.count, 4);
  for (let i = 0; i < 4; i++) {
    c.routes.prams.wheels.getMatrixAt(i, wheel);
    assert.ok(
      Math.abs(
        wheel.elements[13] - world.supportY(wheel.elements[12], 0, 190) - (i < 2 ? 0.14 : 0.105) * PLAYER_SCALE,
      ) < 0.002,
    );
  }
  assert.notEqual(wheel.elements[5], old.elements[5]);
  assert.throws(() => c.set([spec('hover')]));
  assert.equal(c.routes.active.length, 3);
  c.clear();
  c.dispose();
  assert.equal(scene.children.length, 0);
});

test('a pram rolls to a stop before a wall, resumes after clearance and never jumps a drop', () => {
  let wall = true;
  const w = { ...world, collide: ({ x }) => wall && x >= 3, supportY: (x) => (x > 5 ? 181 : 190) };
  const c = new StreetCrowd(new T.Scene(), w),
    [p] = c.set([spec('pram')]);
  run(c, 120);
  assert.ok(p.x > 1 && p.x < 1.78 && p.v === 0);
  wall = false;
  run(c, 145);
  assert.ok(p.x > 3.5 && p.x + p.nose <= 5 && p.y === 190);
  c.dispose();
});

test('standalone installer reuses the same instance and releases it on dispose', () => {
  const scene = new T.Scene(),
    life = { update() {}, dispose() {} };
  const c = installStreetLife({ life, scene, world });
  assert.equal(c, installStreetLife({ life, scene, world }));
  const [p] = c.set([spec('walk')]);
  climate.rain = 1;
  try {
    life.update(dt, focus);
    assert.ok(p.pos > 0);
    assert.equal(c.rain.cloth.count, 1);
    life.dispose();
    assert.equal(scene.children.length, 0);
  } finally {
    climate.rain = 0;
  }
});

test('only suitable local streets seed trips, a cycleway wins, and tile eviction is reversible', () => {
  const road = (z, extra) =>
    way(
      'residential',
      [
        [0, z],
        [128, z],
        [220, z],
      ],
      { n: 'Tichá', v: 30, w: 5.5, d: 1, ...extra },
    );
  const roads = [road(3), road(12, { v: 50 }), road(20, { w: 3 }), road(25, { br: 1 }), road(30, { n: '' })];
  const cy = new Cyclists(new T.Scene(), { roads });
  const cell = cy._cells.get('0,0');
  cy._sort(cell);
  assert.equal(cell.sorted.length, 1);
  assert.equal(cell.len, 44);
  cy._ingest(roads);
  assert.equal(cell.ways.length, 1);
  const cycle = way('cycleway', [
    [0, 42],
    [200, 42],
  ]);
  cy._ingest([cycle]);
  cy._sort(cell);
  assert.equal(cell.len, 200);
  assert.equal(cell.sorted[0].r, cycle);
  cy.releaseTile({ roads: [cycle] });
  cy._sort(cell);
  assert.equal(cell.len, 44);
  cy.releaseTile({ roads });
  assert.equal(cy._cells.size, 0);
  cy.dispose();
});

test('walkers keep a physical gap and the pedestrian on the lower level stays clear', () => {
  const c = new StreetCrowd(new T.Scene(), world);
  const [a, b] = c.set([spec('walk'), { ...spec('walk'), from: [5, 0], to: [-5, 0] }]);
  run(c, 100);
  assert.ok(a.x > 1 && b.x - a.x >= 0.7);
  assert.equal(a.v, 0);
  assert.equal(b.v, 0);
  const [solo] = c.set([spec('walk')]);
  for (let i = 0; i < 60; i++) c.update(dt, focus, [{ x: 1.2, z: 0, y: 180 }]);
  assert.ok(solo.pos > 2.45);
  c.dispose();
});
