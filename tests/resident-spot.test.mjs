import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickRoom, residentSpot } from '../js/resident-spot.js';

const room = (u, v) => ({ kind:'flat', u0:u-1, u1:u+1, v0:v-1, v1:v+1 });
const mid = () => 0.5;
const flat = room(2, 8);
function corner() {
  return {
    plan: {
      fr: { cx:0, cz:0, ux:1, uz:0, vx:0, vz:-1 },
      ring: [[0,0],[12,0],[12,-5],[5,-5],[5,-12],[0,-12]],
      holes: [[[6,-1],[9,-1],[9,-4],[6,-4]]],
      floors: [{ y:191 }, { y:194, rooms:[flat] }],
    },
    supportY: (x, z) => z < -9 ? 191 : 194,
  };
}

test('a valid interior point keeps its original seeded draw', () => {
  const m = corner();
  const draws = [.5, .25, .75];
  const random = () => draws.shift();
  assert.deepEqual(residentSpot(m, 1, pickRoom(m.plan, 1, random), random), { x:1.75, z:-8.25 });
  assert.equal(draws.length, 0);
});

test('retry inside the same floor when rooms extend past a corner, courtyard or open shaft', () => {
  for (const bad of [room(8,8), room(7,2), room(2,10), room(4.9,8), room(5.9,2)]) {
    assert.deepEqual(residentSpot(corner(), 1, bad, mid), { x:2, z:-8 });
  }
});

test('skip a clipped floor if all attempts would put someone in the air', () => {
  const m = corner();
  m.supportY = () => -Infinity;
  assert.equal(residentSpot(m, 1, flat, mid), null);
  m.plan.floors[1].rooms = [{ ...flat, kind:'void' }];
  assert.equal(pickRoom(m.plan, 1, mid), null);
});
