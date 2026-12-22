import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { climate } from '../js/climate.js';
register(new URL('./three-alias.mjs', import.meta.url));

const T = await import('three');
const { SP } = await import('../js/treeshapes.js');
const { nearModel } = await import('../js/treemodels.js');
const { impostorFrame } = await import('../js/treeimpostor.js');
const { farTreeMaterials, nearTreeMaterial } = await import('../js/treeshader.js');
const { standMaterial } = await import('../js/woodland.js');
const { understory } = await import('../js/understory.js');
const { WEATHER } = await import('../js/weather-material.js');
const { surfaceMaterial } = await import('../js/surfaces.js');
const { orthoDetail } = await import('../js/orthodetail.js');

function winter(t) {
  const saved = { ...climate };
  t.after(() => Object.assign(climate, saved));
  Object.assign(climate, { bare: true, snow: 1 });
}

function shaderOf(material) {
  const lib = material.isMeshStandardMaterial ? 'standard' : 'lambert';
  const shader = { ...T.ShaderLib[lib], uniforms: {} };
  material.onBeforeCompile(shader);
  material.dispose();
  return shader;
}

test('bare fork joins fit the atlas and spruce boughs have exposed and sheltered facets', t => {
  winter(t);
  for (const v of [0, 1]) {
    for (const sp of [SP.OAK, SP.LINDEN, SP.BIRCH, SP.POPLAR]) {
      const tree = nearModel(sp, v);
      const frame = impostorFrame(tree);
      const { x, y } = tree.userData.fork;
      assert.equal(frame.xc, x);
      assert.ok(frame.foot < y && frame.foot > -frame.half);
      tree.dispose();
    }
    const spruce = nearModel(SP.SPRUCE, v);
    const { normal, uv, position } = spruce.attributes;
    const tops = new Set(), folds = new Set();
    for (let i = 0; i < uv.count; i++) {
      if (!uv.getY(i)) continue;
      const band = Math.floor(position.getY(i) * 4);
      if (normal.getY(i) > .5) tops.add(band);
      if (normal.getY(i) < -.1) folds.add(band);
    }
    assert.ok(tops.size >= 7 && folds.size >= 7);
    assert.ok(position.count < 500);
    spruce.dispose();
  }
});

test('the same live cover reaches wood, needles, the two stand materials and both floors', t => {
  winter(t);
  const trees = [nearTreeMaterial(), farTreeMaterials().crown, standMaterial({}, true), standMaterial({}, false)];
  const shaders = trees.map(shaderOf);
  const [street, photo] = [surfaceMaterial(), orthoDetail(new T.MeshLambertMaterial())].map(shaderOf);
  for (const sh of shaders) assert.match(sh.fragmentShader, /=\s*treePowder\(/);
  for (const sh of [street, photo, ...shaders]) assert.equal(sh.uniforms.uWeather, WEATHER);
  for (const depth of [.72, .29, 0]) {
    climate.snow = depth;
    for (const sh of [street, photo, ...shaders]) assert.equal(sh.uniforms.uWeather.value.x, depth);
  }
  assert.match(street.fragmentShader, /snowSlope \*= snowK/);
  assert.match(street.fragmentShader, /materialId == 11\..*vUv.y < -\.25.*drift = 0\./);
  assert.match(photo.fragmentShader, /snowSlope \*= blanket/);
  assert.equal(street.uniforms.uBanks.value, photo.uniforms.uBanks.value);
  const { data, width: w, height: h } = street.uniforms.uBanks.value.image;
  assert.equal(data.length, w * h * 4);
  // Sample both wrap seams. The normals must descend the height field,
  // including across the edges of the texture.
  const elevation = (x, y) => {
    const i = 4 * (((y + h) % h) * w + (x + w) % w);
    return data[i] + .065 * data[i + 1];
  };
  let valid = 0;
  for (let j = 0; j < w; j++) for (const [x, y] of [[0,j], [j,0], [w-1,j], [j,h-1]]) {
    const i = 4 * (y*w+x);
    const dx = elevation(x-1,y) - elevation(x+1,y);
    const dz = elevation(x,y-1) - elevation(x,y+1);
    assert.ok((data[i+2]-128)*dx >= 0 && (data[i+3]-128)*dz >= 0);
    if (Math.abs(data[i+2]-128) > 12) valid++;
  }
  assert.ok(valid > w);
});

test('winter regeneration stays within existing cover, off roads and water, without leafy sprouts', t => {
  winter(t);
  const cell = {
    roads: [{ p: [[61,0],[61,120]], w: 6, t: 'primary' }], rails: [], buildings: [], paved: [],
    water: [{ o: [[0,0],[120,0],[120,32],[0,32]] }],
  };
  const world = {
    city: { chunkIndex: new Map([['0,0', cell]]) },
    canopy: { heightAt: () => 15 }, terrain: { heightAt: () => 200 },
    surfaceY: () => ({ y: 200, road: false }),
  };
  const grow = low => {
    const iter = understory(world, 0, 0, 120, false, low);
    let result;
    do { result = iter.next(); } while (!result.done);
    assert.equal(result.value.sprouts.length, 0);
    const items = result.value.shrubs;
    const sites = new Map();
    for (let i = 0; i < items.length; i += 10) {
      const [x, , z, h, radius, atlas, deciduous] = items.slice(i, i + 7);
      assert.equal(atlas >> 1, SP.SPRUCE);
      assert.equal(deciduous, 0);
      assert.ok(z > 32 && Math.abs(x - 61) > 3 + radius * 1.75);
      sites.set(x + ',' + z, h);
    }
    return sites;
  };
  const dense = grow(false), low = grow(true);
  assert.ok(low.size > 0 && low.size < dense.size);
  for (const [key, height] of low) assert.equal(dense.get(key), height);
  world.canopy.heightAt = () => 0;
  assert.equal(grow(false).size, 0);
});
