import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { vergeUV } from '../js/vergefinish.js';
import { vergeHeights } from '../js/vergegrass.js';

register(new URL('./three-alias.mjs', import.meta.url));
const T = await import('three');
const { SkyEnv } = await import('../js/envmap.js');
const { townUniforms, updateStreetLight } = await import('../js/street-light.js');

test('kerb joints wrap between quads without reversing on the opposite side of the road', () => {
  const uv = Array(24).fill(0);
  vergeUV(uv, 127.5, 130, .2, .4, true, true);
  assert.deepEqual(uv.slice(0, 12), Array(12).fill(0));
  assert.deepEqual(uv.slice(12), [130/256,.4,127.5/256,.4,127.5/256,.2,130/256,.4,127.5/256,.2,130/256,.2]);
  vergeUV(uv, 130, 132, .2, .4, false, false);
  assert.equal(uv[12] * 256, 2);
  assert.equal(uv[14] * 256, 4);
  assert.ok(uv.every(v => v >= 0 && v <= 1));
});

test('turf follows a sloping indexed verge after worker quantisation, leaving a paved triangle empty', () => {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Uint16BufferAttribute([
    0,0,0, 65535,65535,0, 0,0,65535,
    65535,65535,65535, 65535,65535,0, 0,0,65535,
  ], 3, true));
  g.setAttribute('uv', new T.Uint16BufferAttribute(Array(12).fill(32768), 2, true));
  g.setAttribute('surf', new T.Uint8BufferAttribute([0,0,0,12,12,12], 1));
  g.setIndex([0,2,1,3,4,5]);
  const group = new T.Group(), mesh = new T.Mesh(g);
  mesh.castShadow = true;
  mesh.scale.set(2, 1, 2);
  mesh.position.set(1, 221, 1);
  group.position.set(-5, 0, -9);
  group.add(mesh);
  const ring = { cx: -3, cz: -7, i0: -4, i1: -3, j0: -8, j1: -7, j: -7 };
  const out = new Float32Array(4);
  vergeHeights(new Map([[0,group]]), ring, 1, out, () => .25);
  assert.deepEqual([...out], [221.125,221.625,221.125,NaN]);
  vergeHeights(new Map(), ring, 1, out, () => .25);
  assert.ok(out.every(Number.isNaN));
});

test('on low settings the contact under a pedestrian needs no town texture and disappears in a car', () => {
  const player = { pos: { x: 87, z: -111 }, grounded: true, y: 222 };
  updateStreetLight(null, player.pos, player, 0);
  assert.equal(townUniforms.uTownOrigin.value.w, 0);
  assert.deepEqual(townUniforms.uFoot.value.toArray(), [87,222,-111,1]);
  player.inCar = true;
  updateStreetLight(null, player.pos, player, 1);
  assert.equal(townUniforms.uFoot.value.w, 0);
});

test('weather refreshes the reflection map even when clouds are hidden, with throttling', () => {
  const sun = new T.Vector3(0, 1, 0);
  const env = Object.assign(Object.create(SkyEnv.prototype), {
    _dir: new T.Vector3(), _at: -Infinity, gain: 1, bakes: 0, bake() { this.bakes++; },
  });
  env.update(sun, 0, 0, 0);
  env.update(sun, 0, 0, 100, .9);
  assert.equal(env.bakes, 1);
  env.update(sun, 0, 0, 700, .9);
  env.update(sun, 0, 0, 1400, .91);
  assert.equal(env.bakes, 2);
  env.update(sun, 0, 0, 2100, .9, .8);
  assert.equal(env.bakes, 3);
});

test('only a raised grassy strip can use the kerb margin and a crossing still wins', async () => {
  const { GrassMask, _test } = await import('../js/grassmask.js');
  const mask = new GrassMask({ chunkIndex: new Map() });
  const m = new Uint8Array(_test.N ** 2).fill(_test.MOWN);
  mask.masks.set('0,0', m);
  _test.stampLine(m, 0, 0, [[20,0],[20,120]], 1);
  _test.stampLine(m, 0, 0, [[0,60],[120,60]], 6.6, -1, 4);
  assert.equal(mask.heightAt(30,65), 0);
  assert.ok(mask.heightAt(30,65,true) > 0);
  assert.equal(mask.heightAt(20,65,true), 0);
  assert.equal(mask.heightAt(30,60,true), 0);
});
