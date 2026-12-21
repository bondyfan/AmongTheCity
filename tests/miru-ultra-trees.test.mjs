import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
const THREE = await import('three');
const { Trees } = await import('../js/trees.js');
const { farTemplate, treeSpec, treeMatrices, crownColor, SP } = await import('../js/treeshapes.js');
const { createLayer } = await import('../js/miru-ultra/trees.js');
const { linden } = await import('../js/miru-ultra/trees-form.js');
const { shoots } = await import('../js/miru-ultra/trees-leaves.js');

test('near leaves fold along the midrib, distant leaves keep the same outline and placement', () => {
  const { near, distant } = shoots();
  assert.ok(distant.index.count < near.index.count * 0.55);
  assert.deepEqual(distant.attributes.position.array, near.attributes.position.array);
  const pos = near.attributes.position;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const curl = near.attributes.curl;
  const close = index => new THREE.Vector3().fromBufferAttribute(pos, index)
    .add(new THREE.Vector3().fromBufferAttribute(curl, index));
  a.copy(close(6));
  b.copy(close(7));
  c.copy(close(8));
  assert.ok(a.lerp(c, 0.5).distanceTo(b) > 0.003);
  const lengths = [];
  for (let j = 0; j < pos.count; j += 54) {
    for (let i = j + 7; i < j + 54; i += 6)
      lengths.push(a.fromBufferAttribute(pos, i).distanceTo(b.fromBufferAttribute(pos, i + 3)));
  }
  assert.ok(Math.max(...lengths) < 0.126);
  assert.ok(Math.min(...lengths) < 0.08);
  near.dispose();
  distant.dispose();
});

test('each variant has rooted wood, finite normals and a bounded summer triangle count', () => {
  const { near, distant } = shoots();
  for (let i = 0; i < 6; i++) {
    const { wood, buds } = linden(537 + i * 1204);
    wood.computeBoundingBox();
    assert.ok(wood.boundingBox.min.y < -0.15);
    assert.ok(wood.boundingBox.max.y > 5);
    assert.ok(wood.attributes.normal.array.every(Number.isFinite));
    assert.ok(buds.every(({ d }) => Math.abs(d.length() - 1) < 1e-5));
    assert.ok((wood.index.count + buds.length * near.index.count) / 3 < 115000);
    wood.dispose();
  }
  near.dispose();
  distant.dispose();
});

function avenue(t) {
  const scene = new THREE.Scene(), group = new THREE.Group(), chunk = new THREE.Group();
  scene.add(group, chunk);
  const x = 1255.6, z = -572.2;
  const cell = { trees: [{ p: [[x, z]] }] };
  const world = {
    built: new Map([['10,-5', chunk]]),
    city: { chunkIndex: new Map([['10,-5', cell]]) },
    terrain: { heightAt: () => 220 },
    mats: { crown: new THREE.MeshBasicMaterial() },
  };
  const trees = new Trees(scene, world, null);
  const ctx = { trees, group, world, climate: { snow: 0, bare: false, autumn: 0 } };
  const layer = createLayer(ctx);
  const source = new THREE.InstancedMesh(farTemplate(), world.mats.crown, 1);
  const matrix = new THREE.Matrix4();
  const spec = { ...treeSpec({ x, z, seed: 56 }, 0, {}), sp: SP.LINDEN };
  treeMatrices(spec, x, 220, z, matrix);
  chunk.position.set(1260, 0, -540);
  const local = matrix.clone();
  local.elements[12] -= chunk.position.x;
  local.elements[14] -= chunk.position.z;
  source.setMatrixAt(0, local);
  source.setColorAt(0, crownColor(spec, new THREE.Color()));
  chunk.add(source);
  trees.radius = 95;
  const band = trees.uniforms.uTreeNear.value, previous = band.clone();
  layer.update(ctx);
  const move = distance => {
    const cx = chunk.position.x + Math.fround(local.elements[12]) + distance, cz = chunk.position.z + Math.fround(local.elements[14]);
    trees._rebuild(cx, cz);
    band.set(cx, cz, 66.5, 95);
    layer.update(ctx);
  };
  t.after(() => {
    layer.dispose();
    band.copy(previous);
    source.geometry.dispose();
    source.dispose();
    world.mats.crown.dispose();
  });
  move(6);
  assert.equal(group.children.length, 1);
  const node = group.children[0];
  return { ...ctx, layer, node, source, move, leaves: node.getObjectByName('foliage') };
}

test('the same linden survives the walk and hands off its shadow once in the far blend', t => {
  const { group, node, trees, leaves, move } = avenue(t);
  const full = leaves.count, near = leaves.geometry;
  const check = () => {
    assert.equal(group.children.length, 1);
    assert.equal(group.children[0], node);
    assert.equal(trees.lindens[0].pool.count, 0);
    assert.equal(trees.lindens[0].replaced, true);
  };
  for (let d = 6; d <= 94; d += 0.25) {
    const count = leaves.count;
    move(d);
    check();
    assert.ok(count >= leaves.count && count - leaves.count <= 5);
    assert.equal(leaves.castShadow, d < 80.75);
    assert.equal(node.getObjectByName('bark').castShadow, leaves.castShadow);
  }
  assert.ok(leaves.count < 0.4 * full);
  const distant = leaves.geometry;
  assert.notEqual(distant, near);
  for (const d of [81, 80, 60, 53, 38, 17, 15, 14.5]) {
    move(d);
    check();
    assert.equal(leaves.geometry, distant);
  }
  move(12);
  assert.equal(leaves.geometry, near);
  assert.equal(leaves.count, full);
  move(96);
  assert.equal(group.children.length, 0);
});

test('blades and their shadows have identical cutouts and wind, with roots inside the pit', t => {
  const { climate, node, leaves, move } = avenue(t);
  const bark = node.getObjectByName('bark');
  const grate = node.getObjectByName('grate');
  const { material, customDepthMaterial } = leaves;
  assert.equal(material.map, customDepthMaterial.map);
  assert.ok(material.alphaTest > 0);
  assert.equal(material.alphaTest, customDepthMaterial.alphaTest);
  const shaders = [material, customDepthMaterial, bark.material, bark.customDepthMaterial].map(mat => {
    const shader = { uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: '' };
    mat.onBeforeCompile(shader);
    return shader;
  });
  for (const sh of shaders) {
    assert.equal(sh.uniforms.uLimeWind, shaders[0].uniforms.uLimeWind);
    assert.ok(sh.vertexShader.includes('uLimeWind.y'));
  }
  assert.ok(grate.visible);
  const coverage = grate.geometry.drawRange.count;
  bark.geometry.computeBoundingBox();
  grate.geometry.computeBoundingBox();
  assert.ok(bark.geometry.boundingBox.intersectsBox(grate.geometry.boundingBox));
  climate.autumn = 1;
  move(7);
  assert.ok(grate.geometry.drawRange.count > coverage);
  climate.bare = true;
  climate.snow = 1;
  move(8);
  assert.ok(bark.visible && bark.castShadow);
  assert.ok(!leaves.visible && !grate.visible);
});

test('removed source, streamed chunk and disposal restore exactly one owner of the near instance', t => {
  const { group, source, layer, trees, move, world } = avenue(t);
  const original = source.instanceMatrix.array.slice();
  source.setMatrixAt(0, new THREE.Matrix4().makeScale(0, 0, 0));
  source.instanceMatrix.needsUpdate = true;
  move(6);
  assert.equal(group.children.length, 0);
  source.instanceMatrix.array.set(original);
  source.instanceMatrix.needsUpdate = true;
  move(6);
  assert.equal(group.children.length, 1);
  const chunk = source.parent;
  world.built.clear();
  move(6);
  assert.equal(group.children.length, 0);
  world.built.set('10,-5', chunk);
  move(6);
  const pool = trees.lindens[0].pool;
  const resources = new Set();
  for (const mesh of group.children[0].children) {
    for (const resource of [mesh.geometry, mesh.material, mesh.customDepthMaterial, mesh.material.map, mesh.material.normalMap])
      if (resource) resources.add(resource);
    if (mesh.isInstancedMesh) resources.add(mesh);
  }
  for (const resource of resources) resource.addEventListener('dispose', () => resources.delete(resource));
  layer.dispose();
  layer.dispose();
  assert.equal(resources.size, 0);
  assert.equal(group.children.length, 0);
  assert.equal(trees.lindenDetail, false);
  assert.equal(pool.count, 1);
  assert.deepEqual(source.instanceMatrix.array, original);
});
