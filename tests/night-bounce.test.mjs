import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
const T = await import('three');
const { NightBounce, bounceStrength } = await import('../js/night-bounce.js');
const { LOOK_AB } = await import('../js/lookab.js');
const { PostFX } = await import('../js/postfx.js');

test('day, the effect switch and the last lamp going out bypass the GPU field immediately', t => {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera();
  const draws = [];
  const post = new PostFX({
    domElement: { width: 640, height: 360 }, toneMappingExposure: 2.5,
    setRenderTarget() {},
    render(object) {
      if (object === post.quadScene && post.quad.material.name.startsWith('night-'))
        draws.push(post.quad.material.name);
    },
  });
  t.after(() => post.dispose());
  post.ab = { ...LOOK_AB };
  const lamps = { pools: { count: 1 }, bake: () => ({
    cx: 0, cz: 0, bx: 0, bz: 0, baseY: 218, size: 600, beamSize: 384,
    amb: new T.Color(.002, .003, .004), knee: .6, top: 8.5, lit: 1.3,
  }) };
  const render = (source, enabled) => {
    post.render(scene, camera, { lamps: source });
    assert.deepEqual(draws.splice(0), enabled ? ['night-ground', 'night-spread', 'night-spread'] : []);
    assert.equal(post.compositeMat.uniforms.uNightBounce.value.w > 0, enabled);
  };
  render(null, false);
  assert.equal(post.nightBounce, undefined);
  render(lamps, true);
  post.ab.bounce = false;
  render(lamps, false);
  assert.equal(post.compositeMat.uniforms.useLamp.value, true);
  post.ab.bounce = true;
  render(lamps, true);
  lamps.pools.count = 0;
  render(lamps, false);
  render(null, false);
});

test('only active light maps feed the night field and snow returns more light', () => {
  const normal = { uniforms: {} };
  const lights = { pools: { count: 0 }, beams: { count: 0 } };
  assert.equal(LOOK_AB.bounce, true);
  assert.equal(bounceStrength(lights, normal, 1), 0);
  lights.beams.count = 1;
  const winter = bounceStrength(lights, normal, 1);
  assert.ok(winter > bounceStrength(lights, normal, 0));
  lights.beams.count = 0;
  lights.pools.count = 1;
  assert.equal(bounceStrength(lights, normal, 1), winter);
  assert.ok(bounceStrength(lights, normal, 0) > 0);
});

test('daylight probes and Old Town retain their light budget during a transition', () => {
  const lights = { pools: { count: 10 } };
  const old = { uniforms: { uDusk: { value: 1 } } };
  assert.equal(bounceStrength(lights, old, 1), 0);
  old.uniforms.uDusk.value = .75;
  assert.equal(bounceStrength(lights, old, 1), .25 * bounceStrength(lights, { uniforms: {} }, 1));
  assert.equal(bounceStrength(lights, { uniforms: { uDaylight: { value: new T.Vector4() } } }, 1), 0);
});

test('the field stays on whole world texels, swaps targets safely and releases resources', () => {
  const uniforms = { uNightBounce: { value: new T.Vector4() }, tNightBounce: { value: null } };
  const passes = [];
  const post = {
    compositeMat: { vertexShader: '', uniforms },
    _pass(material, target) {
      const { tField, uAxis } = material.uniforms;
      assert.notEqual(tField?.value, target.texture);
      passes.push([target, uAxis?.value.toArray(), tField?.value]);
    },
  };
  const field = new NightBounce(post);
  field.draw(post, { x: 437.9, z: -1781.9 }, .5);
  const { x, y, z, w } = uniforms.uNightBounce.value;
  const step = 1 / (field.rt.width * z);
  assert.equal(x / step, Math.round(x / step));
  assert.equal(y / step, Math.round(y / step));
  assert.equal(w, .5);
  assert.deepEqual(passes, [[field.rt, undefined, undefined],
    [field.temp, [1, 0], field.rt.texture], [field.rt, [0, 1], field.temp.texture]]);
  assert.equal(uniforms.tNightBounce.value, field.rt.texture);
  field.draw(post, { x: x + .2 * step, z: y - .2 * step }, .4);
  assert.deepEqual(uniforms.uNightBounce.value.toArray(), [x, y, z, .4]);
  const disposed = new Set();
  for (const resource of [field.rt, field.temp, field.seed, field.spread])
    resource.addEventListener('dispose', () => disposed.add(resource));
  field.dispose();
  assert.equal(disposed.size, 4);
});
