import test from 'node:test';
import assert from 'node:assert/strict';
import { clothingPlaces, doorAt, seller } from '../js/stores/clothing.js';
import { aisleClear, curtainZ, fittingWalk } from '../js/stores/fitting-walk.js';

function until(s, phase) {
  for (let i = 0; i < 220 && s.phase !== phase; i++) s.step(0.05);
  assert.equal(s.phase, phase);
}
function visit(worn = 0) {
  const s = fittingWalk(worn);
  until(s, 'walk');
  s.guide();
  for (let i = 0; i < 100 && !s.atBooth; i++) s.step(0.05);
  assert.ok(s.atBooth);
  s.use();
  until(s, 'pose');
  return s;
}

test('a shop marker or the other floor cannot sell clothes from a distance', () => {
  const pos = clothingPlaces().find((p) => p.x === 1645.4 && p.z === 880);
  const city = {
    chunkIndex: new Map([
      [
        '13,7',
        {
          buildings: [
            {
              o: [
                [1647, 875],
                [1647, 890],
                [1657, 890],
                [1657, 875],
              ],
            },
          ],
        },
      ],
    ]),
  };
  const world = { city, walkY: () => 230 };
  const door = doorAt(city, pos);
  assert.ok(Math.abs(door.x - 1646.84) < 0.01 && Math.sin(door.yaw) < -0.99);
  assert.equal(seller({ pos, y: 230 }, world), pos);
  assert.equal(seller({ pos: { x: pos.x - 4, z: pos.z }, y: 230 }, world), null);
  assert.equal(seller({ pos, y: 236 }, world), null);
  const mall = clothingPlaces().find((p) => p.name === 'H&M' && p.floor === 0);
  assert.equal(seller({ pos: mall, y: 221.56 }, world), mall);
  world.interiors = { palac: { spot: () => ({ t: { name: 'H&M' } }) } };
  assert.equal(seller({ pos: { x: mall.x - 7, z: mall.z }, y: 221.56 }, world), null);
  assert.equal(seller({ pos: mall, y: 226.76 }, world), null);
});

test('the aisle and a separate interaction at the fitting room are mandatory', () => {
  const s = fittingWalk(0);
  s.use();
  assert.equal(s.tryOn(1), false);
  until(s, 'walk');
  s.use();
  assert.equal(s.phase, 'walk');
  for (let i = 0; i < 15; i++) s.step(0.05, 0, -1);
  for (let i = 0; i < 30; i++) s.step(0.05, 1, 0);
  assert.ok(s.x > 1.3 && s.x < 1.62);
  assert.equal(s.tryOn(1), false);
  s.guide();
  for (let i = 0; i < 110 && s.walking; i++) s.step(0.05);
  assert.equal(s.atBooth, true);
  assert.equal(s.tryOn(1), false);
  s.use();
  until(s, 'pose');
  assert.equal(s.tryOn(1), true);
});

test('all cross aisles lead to the booth and back without clipping a fixture', () => {
  const s = fittingWalk(0);
  until(s, 'walk');
  for (let x = -4.4; x <= 4.4; x += 0.29)
    for (let z = -4.38; z <= 5.94; z += 0.18) {
      if (!aisleClear(x, z)) continue;
      for (const exit of [false, true]) {
        s.x = x;
        s.z = z;
        s.guide(exit);
        for (let i = 0; i < 150 && s.walking; i++) {
          s.step(0.05);
          assert.ok(aisleClear(s.x, s.z), 'route from ' + [x, z] + ' crosses ' + [s.x, s.z]);
        }
        assert.ok(exit ? s.atExit : s.atBooth);
      }
    }
});

test('each preview walks in and out, only changing behind the closed curtain', () => {
  const s = visit(1);
  for (const outfit of [129, 257, 1, 1025, 0]) {
    const before = s.stride;
    assert.equal(s.tryOn(outfit), true);
    assert.equal(s.tryOn(512), false);
    let transitions = 0,
      passes = 0;
    for (let i = 0; i < 110 && s.phase === 'change'; i++) {
      const { z, shown } = s;
      s.step(0.043, 1, 1);
      if (s.z < curtainZ !== z < curtainZ) {
        passes++;
        assert.ok(s.open > 0.96);
      }
      if (s.shown !== shown) {
        transitions++;
        assert.ok(s.z < curtainZ - 0.5);
        assert.equal(s.open, 0);
      }
    }
    assert.equal(transitions, 1);
    assert.equal(passes, 2);
    assert.ok(s.stride - before > 6);
    assert.equal(s.shown, outfit);
    assert.equal(s.open, 0);
    assert.equal(s.phase, 'pose');
    assert.ok(Math.cos(s.yaw) < -0.98);
  }
});

test('cancellation restores the confirmed outfit at every stage, including the return walk', () => {
  for (const frames of [0, 6, 16, 19, 23, 26, 34, 40, 52]) {
    const s = visit(128);
    s.tryOn(1152);
    for (let i = 0; i < frames; i++) s.step(0.1);
    s.cancel(128);
    until(s, 'walk');
    assert.equal(s.shown, 128);
    assert.ok(s.atBooth);
    s.guide(true);
    for (let i = 0; i < 100 && s.walking; i++) s.step(0.05);
    assert.ok(s.atExit);
    s.use();
    until(s, 'outside');
    assert.equal(s.shown, 128);
  }
});
