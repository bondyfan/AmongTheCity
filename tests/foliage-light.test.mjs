import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
const T = await import('three');
const { Trees } = await import('../js/trees.js');
const { sprayMaterial } = await import('../js/miru-trees.js');
const { farTreeMaterials, nearTreeMaterial, treeDepthMaterial, TREE_U, leafNoise } =
  await import('../js/treeshader.js');
const { FOLIAGE_LIGHT, CROWN_VERTEX } = await import('../js/foliage-light.js');

test('filtered leaf tilt stays coherent inside clusters and has no strong directional bias', () => {
  const tex = leafNoise();
  assert.equal(leafNoise(), tex);
  assert.equal(tex.format, T.RGBAFormat);
  assert.equal(tex.generateMipmaps, true);
  assert.equal(tex.minFilter, T.LinearMipmapLinearFilter);
  const { data, width, height, depth } = tex.image;
  assert.equal(data.length, width * height * depth * 4);
  for (const channel of [2, 3]) {
    let sum = 0, same = 0;
    for (let i = channel; i < data.length; i += 4) {
      sum += data[i];
      if (data[i] === data[i + 4]) same++;
    }
    const n = data.length / 4;
    assert.ok(Math.abs(sum / n - 127.5) < 12);
    assert.ok(same / n > .4 && same / n < .94);
  }
});

test('solid crowns, cutout sprays and distant pictures use the same daylight before street lamps', () => {
  const { crown, trunk } = farTreeMaterials();
  trunk.dispose();
  for (const mat of [crown, nearTreeMaterial(), sprayMaterial(nearTreeMaterial())]) {
    const sh = { ...T.ShaderLib.lambert, uniforms: {} };
    mat.onBeforeCompile(sh);
    assert.ok(sh.vertexShader.includes(CROWN_VERTEX));
    assert.equal(sh.uniforms.uTreeDay, TREE_U.uTreeDay);
    assert.ok(sh.fragmentShader.indexOf(FOLIAGE_LIGHT) > sh.fragmentShader.indexOf('#include <lights_fragment_end>'));
    assert.ok(sh.fragmentShader.indexOf(FOLIAGE_LIGHT) < sh.fragmentShader.indexOf('float tLampLeaf'));
    mat.dispose();
  }
  for (const kind of ['near', 'crown']) {
    const mat = treeDepthMaterial(kind);
    const sh = { ...T.ShaderLib.depth, uniforms: {} };
    mat.onBeforeCompile(sh);
    assert.ok(!sh.fragmentShader.includes(FOLIAGE_LIGHT));
    mat.dispose();
  }
});

test('one continuous day factor takes the summer lighting out of moonlight', t => {
  const world = { built: new Map(), terrain: { heightAt: () => 0 } };
  const trees = new Trees(new T.Scene(), world, null);
  trees.landscape?.dispose();
  trees.landscape = null;
  trees._impostors = () => {};
  const camera = new T.PerspectiveCamera();
  const old = TREE_U.uTreeDay.value;
  t.after(() => { TREE_U.uTreeDay.value = old; });
  for (const night of [0, .25, 1, .5, 0]) {
    trees.update(camera, .016, night);
    assert.equal(TREE_U.uTreeDay.value, 1 - night);
  }
});
