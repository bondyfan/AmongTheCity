import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
const THREE = await import('three');
const { CityWorld } = await import('../js/city.js');
const { WALK } = await import('../js/config.js');
const { Frame } = await import('../js/landmarksframe.js');
const { Kit, LandmarkSink, K } = await import('../js/landmarkskit.js');
const { buildTynskaSkola, skolaSolids } = await import('../js/landmarks-tyn.js');

const facade = new Frame(null, -95531.99, -6227.90, -.954, .301).sub(0, 58.3);
const bays = [-13.77, -9.31, -4.59, .07];
const ground = 192;
function school(terrain = null) {
  const sink = new LandmarkSink();
  buildTynskaSkola(new Kit(sink, ground, terrain));
  const mesh = new THREE.Mesh(sink.geo(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  return (u, v, y, du, dv, dy, range) => {
    const [dx, dz] = facade.dir(du, dv);
    const ray = new THREE.Raycaster(new THREE.Vector3(...facade.P(u, v, y + ground)),
      new THREE.Vector3(dx, dy, dz), 0, range);
    return ray.intersectObject(mesh)[0];
  };
}

test('Týnská škola has four open arches and a continuous player-width walk behind the piers', () => {
  const walls = skolaSolids().filter(s => s.bot <= .5);
  const blocked = (u, v) => {
    const [x, z] = facade.xz(u, v);
    return walls.some(s => CityWorld.prototype._pushOutOfPoly({ x, z }, WALK.radius, s.ring, s.holes, true));
  };
  const cast = school();
  for (const x of bays) {
    for (let v = 1; v > -1.8; v -= .12) assert.equal(blocked(x, v), false);
    assert.equal(blocked(x, -2.37), true);
    assert.equal(cast(x, 1, 1.6, 0, -1, 0, 2.8), undefined);
    assert.ok(cast(x, 1, 1.6, 0, -1, 0, 3.6), 'missing rear wall');
    assert.ok(cast(x, -.42, 2, 0, 0, 1, 2), 'missing vault');
  }
  for (const u of [-15.95, -11.54, -7, -2.26, 2.35]) {
    assert.equal(blocked(u, .3), true);
    assert.ok(cast(u, 1, 1.3, 0, -1, 0, 1), 'missing pier');
  }
  for (let u = -16.3; u < 2; u += .12) assert.equal(blocked(u, -1.65), false);
  for (const v of [-1.65 - WALK.radius, -1.65, -1.65 + WALK.radius]) {
    assert.equal(cast(-16.2, v, 1.75, 1, 0, 0, 18.4), undefined);
    assert.ok(cast(-7, v, 1.75, 0, 0, 1, 2.3), 'open ceiling behind central pier');
  }
});

test('Týnská škola flagstones follow the slope and the glazed transoms sit inside the wall', () => {
  const terrain = { heightAt: (x, z) => ground + .034 * (facade.local(x, z)[0] + 7) };
  const cast = school(terrain);
  for (const u of bays) for (const v of [-2, -1, .2]) {
    const hit = cast(u, v, 1.2, 0, 0, -1, 2);
    assert.equal(Math.round(hit.uv.x * 16), K.flagstone);
    assert.ok(Math.abs(hit.point.y - terrain.heightAt(hit.point.x, hit.point.z) - .14) < .01);
  }
  for (const u of [-11.4, -1.8]) {
    const hit = cast(u, 1, 7.31, 0, -1, 0, 1.4);
    assert.equal(Math.round(hit.uv.x * 16), K.glassDark);
    assert.ok(hit.distance > 1.18);
  }
});

test('Týnská škola keeps sky reflections above the arcade and shades the paving at the piers', () => {
  const cast = school();
  const colorAt = (u, v) => {
    const hit = cast(u, v, 1, 0, 0, -1, 2);
    const color = hit.object.geometry.getAttribute('color');
    return [hit.face.a, hit.face.b, hit.face.c].reduce((sum, i) => sum + color.getX(i), 0) / 3;
  };
  assert.ok(colorAt(-7, .23) < colorAt(-9.31, .23));
  for (const u of bays) {
    const hit = cast(u, 1, 1.5, 0, -1, 0, 4);
    const material = Math.round(hit.uv.x * 16);
    assert.ok(material !== K.glass && material !== K.glassDark);
  }
  const transoms = [-11.4, -1.8].map(u => cast(u, 1, 7.31, 0, -1, 0, 1.4));
  assert.ok(transoms.some(h => h.uv.y > .05) && transoms.some(h => h.uv.y === 0));
});
