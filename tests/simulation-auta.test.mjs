import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));
const { trafficCorners, laneAt, laneFoot, curveCap } = await import('../js/ailane.js');

function addStep(route, pts) {
  const cum = [0];
  const dirs = [];
  for (let k = 1; k < pts.length; k++) {
    const dx = pts[k][0] - pts[k - 1][0], dz = pts[k][1] - pts[k - 1][1];
    const len = Math.hypot(dx, dz);
    cum.push(cum.at(-1) + len);
    dirs.push([dx / len, dz / len]);
  }
  const [fdx, fdz] = dirs[0], [ldx, ldz] = dirs.at(-1);
  const e = { pts, cum, road: { w: 6 }, len: cum.at(-1), fdx, fdz, ldx, ldz };
  const last = route.at(-1);
  route.push({ e, base: last ? last.base + last.e.len : 0 });
}

test('braking and steering agree with uncached geometry on a growing route', () => {
  const route = [];
  addStep(route, [[0, 0], [0, -30], [0, -50]]);
  addStep(route, [[0, -50], [-1, -52]]);
  const cache = trafficCorners(route);
  function check(arc, off, radius) {
    const args = [route, 0, arc, 60, 3.2, 4, off, radius, 5, 1, .2];
    assert.equal(curveCap(...args, cache), curveCap(...args));
    const pt = laneAt(route, 0, 0, arc, off, {}, radius);
    assert.deepEqual(laneAt(route, 0, 0, arc, off, {}, radius, cache), pt);
    const wheel = [route, 0, 0, arc, pt.x + .7, pt.z - .3, off, radius];
    assert.deepEqual(laneFoot(...wheel, {}, arc - 1, arc + 4, cache),
      laneFoot(...wheel, {}, arc - 1, arc + 4));
  }
  check(49, 1.8, 5);
  addStep(route, [[-1, -52], [1, -53]]);
  addStep(route, [[1, -53], [3, -54], [55, -54]]);
  assert.equal(trafficCorners(route), cache);
  check(49, 1.8, 5);
  for (let i = 0; i < 32; i++) addStep(route, [[55 + 7*i, -54], [58 + 7*i, -55], [62 + 7*i, -54]]);
  for (const [off, radius] of [[1.8, 5], [1.8000000001, 5], [-1.4, 5], [-1.4, 8], [0, 300]]) {
    for (let arc = 12; arc < 350; arc += .5) check(arc, off, radius);
  }
  assert.notEqual(trafficCorners(route.slice()), cache);
});
