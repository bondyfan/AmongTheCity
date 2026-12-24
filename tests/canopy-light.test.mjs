import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { climate } from '../js/climate.js';
register(new URL('./three-alias.mjs', import.meta.url));

const T = await import('three');
const { Trees } = await import('../js/trees.js');
const { SP, groundOf, treeMatrices, farTemplate, crownColor } = await import('../js/treeshapes.js');
const { CANOPY_LIGHT, directCanopy, setDirectCanopy } = await import('../js/canopy-light.js');
const { AO_UPSAMPLE_GLSL } = await import('../js/postao.js');

function fixture(t) {
  const saved = { ...climate };
  t.after(() => { Object.assign(climate, saved); setDirectCanopy(null); });
  Object.assign(climate, { bare: true, cloud: .9, snow: 1 });
  const calls = [];
  const renderer = {
    target: null, autoClear: false, getRenderTarget() { return this.target; },
    setRenderTarget(rt) { this.target = rt; },
    getClearAlpha: () => 1, setClearColor() {}, getClearColor() {},
    render(scene) { calls.push([this.target, scene.children[0].geometry.instanceCount]); },
  };
  const world = { built: new Map(), terrain: { heightAt: () => 1423 }, mats: { crown: new T.MeshBasicMaterial() } };
  const trees = new Trees(new T.Scene(), world, renderer);
  trees._impostors = () => {};
  trees.landscape = null;
  trees.setQuality({ trees: true, treeDetailR: 32 });
  function add(id, x, sp) {
    const group = new T.Group();
    group.position.set(x, 1400, -900);
    const mesh = new T.InstancedMesh(farTemplate(), world.mats.crown, 1);
    const m = new T.Matrix4(), ry = 16 / (groundOf(sp) + 1);
    treeMatrices({ rx: 3, ry, cy: ry * groundOf(sp), lean: .063, leanDir: .38, yaw: .56 },
      0, 23.5, 0, m);
    mesh.setMatrixAt(0, m);
    mesh.setColorAt(0, crownColor({ sp, variant: 0, light: 0 }, new T.Color()));
    group.add(mesh);
    world.built.set(id, group);
    return mesh;
  }
  return { trees, world, add, calls, renderer };
}

test('leaning trees cast contact at the root and retain slope height across streamed cells', t => {
  const { trees, add, calls, renderer } = fixture(t);
  add('a', 140400, SP.SPRUCE);
  add('b', 140405, SP.OAK);
  add('far', 141000, SP.OAK);
  trees._drawShade(140400, -900);
  const { disc, shape, rtDens, rtMeta } = trees._shade;
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], rtDens);
  assert.equal(calls[0][1], 2);
  for (const i of [0, 1]) {
    assert.ok(Math.abs(disc.getX(i) + shape.getX(i) - (140400 + 5*i)) < .01);
    assert.ok(Math.abs(disc.getY(i) + shape.getY(i) + 900) < .001);
    assert.ok(Math.abs(disc.getW(i) - .5) < .001);
    assert.ok(Math.abs(shape.getZ(i) - 16) < .001);
  }
  assert.ok(shape.getW(0) > shape.getW(1));
  assert.equal(trees.shade(), null);
  trees._drawShade(140400, -900);
  assert.equal(calls.at(-1)[0], rtMeta);
  assert.equal(trees.shade().baseY, 1423);
  assert.equal(renderer.target, null);
  assert.equal(renderer.autoClear, false);
  climate.bare = false;
  trees.setQuality({ trees: true, treeDetailR: 32 });
  trees._drawShade(140400, -900);
  assert.equal(shape.getW(0), shape.getW(1));
});

test('stable while moving, refreshed on cuts, cell disposal and quality changes', t => {
  const { trees, world, add, calls } = fixture(t);
  const tree = add('a', 0, SP.OAK);
  add('b', 15, SP.PINE);
  const draw = x => trees._drawShade(x, -900);
  draw(0); draw(3); draw(9);
  assert.deepEqual(calls.map(c => c[1]), [2]);
  draw(28);
  assert.equal(trees._shadeOut.cx, 28.5);
  tree.instanceMatrix.array.fill(0);
  tree.instanceMatrix.needsUpdate = true;
  draw(28);
  world.built.delete('b');
  draw(28);
  assert.deepEqual(calls.map(c => c[1]), [2, 2, 1, 0]);
  trees.setQuality({ trees: false });
  assert.equal(trees.shade(), null);
});

test('direct terrain and post shading share a response without double shading', t => {
  const { trees, add } = fixture(t);
  add('a', 0, SP.OAK);
  trees._drawShade(0, -900);
  const shader = { uniforms: {}, fragmentShader: T.ShaderLib.standard.fragmentShader };
  directCanopy(shader);
  assert.ok(AO_UPSAMPLE_GLSL.includes(CANOPY_LIGHT));
  assert.ok(shader.fragmentShader.includes(CANOPY_LIGHT));
  assert.match(shader.fragmentShader, /#ifdef TONE_MAPPING\s+if \(uTreePatch.w/);
  setDirectCanopy(trees._shadeOut);
  assert.equal(shader.uniforms.uTreeTransmission.value, trees._shade.rtDens.texture);
  setDirectCanopy(null);
  assert.equal(shader.uniforms.uTreePatch.value.w, 0);
});
