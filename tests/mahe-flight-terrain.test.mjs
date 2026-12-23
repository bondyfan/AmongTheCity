import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFile } from 'node:fs/promises';

register(new URL('./three-alias.mjs', import.meta.url));
globalThis.location = { search: '?region=mahe' };
const THREE = await import('three');
const { Canopy } = await import('../js/canopy.js');
const { CHUNK } = await import('../js/config.js');
const { flightBand, islandTerrain, landCover } = await import('../js/mahe/flight-terrain.js');
const { setFarEdge } = await import('../js/heightfog.js');
const { planRings } = await import('../js/streamplan.js');

test('high island detail fades before any newly promoted cells, even with full lead', () => {
  for (const base of [3, 4, 6]) for (const height of [180, 230, 300, 540]) {
    const { view } = planRings(83, height, base);
    const { start, end, k } = flightBand(view, height);
    assert.equal(k, 1);
    assert.ok(start > 0 && end - start >= 100);
    assert.ok(end + 2 * CHUNK + 20 < view * CHUNK);
  }
  assert.equal(flightBand(10, 0), null);
  assert.equal(flightBand(2, 500), null);
});

test('native cover samples stay aligned over tile edges and when a slot is reused', async () => {
  const canopy = new Canopy();
  for (const [tx,tz] of [[0,-21],[1,-21],[1,-20]]) {
    const data = await readFile(new URL(`../public/data/regions/mahe/canopy/${tx}_${tz}.bin`, import.meta.url));
    canopy.grids.set(tx + ',' + tz, data);
  }
  const { texture, update } = landCover(canopy);
  update(4721, -96124);
  const { data, width } = texture.image;
  const mod = x => ((x % width) + width) % width;
  const lookup = (x,z) => data[mod(z/10)*width + mod(x/10)] * .25;
  let covered = 0;
  for (let z=-99100; z<-95100; z+=30) for (let x=4410; x<6650; x+=10) {
    assert.equal(lookup(x,z), canopy.heightAt(x,z));
    if (lookup(x,z)>0) covered++;
  }
  assert.ok(covered > 200);
  const v = texture.version;
  update(4725, -96100);
  assert.equal(texture.version, v);
  update(-9720, -96100);
  assert.ok(data.every(value => value === 0));
  texture.dispose();
});

test('aircraft detail and underlying terrain have separate ranges that reunite on landing', () => {
  const world = { terrain:{}, canopy:new Canopy(), mats:{ flat:new THREE.MeshStandardMaterial() },
    viewChunks:10, edgeR:4080, islandFlightHorizon:true };
  const reset = islandTerrain(world);
  const shader = { ...THREE.ShaderLib.standard, uniforms:{} };
  world.mats.flat.onBeforeCompile(shader);
  const edge = THREE.UniformsLib.fog.atcEdge;
  setFarEdge(4450, -97938, 3880, 4060, true);
  world.islandFlightView({x:4210, y:545, z:-97938});
  assert.equal(edge.value[3], 936);
  assert.equal(edge.value[0], 4210);
  assert.equal(shader.uniforms.atcEdge, world.terrain.islandEdge);
  assert.deepEqual([...shader.uniforms.atcEdge.value], [4450,-97938,3880,4060]);
  assert.match(shader.vertexShader, /float metres = lod \* coast/);
  assert.ok(shader.vertexShader.includes('transformed.y += metres / length(modelMatrix[1].xyz)'));
  assert.match(shader.fragmentShader, /atcFogColour\(\.22\)/);
  assert.match(shader.fragmentShader, /diffuseColor.rgb = mix\(diffuseColor.rgb, canopy/);
  reset();
  setFarEdge(6800,-94800,760,940,true);
  world.islandFlightView({x:6800, y:4, z:-94800});
  assert.equal(shader.uniforms.uIslandBand.value.z, 0);
  assert.equal(shader.uniforms.atcEdge.value, edge.value);
  const detail = shader.uniforms.uIslandDetail.value;
  assert.equal(detail.generateMipmaps, true);
  assert.equal(detail.wrapS, THREE.RepeatWrapping);
  assert.equal(detail.wrapT, THREE.RepeatWrapping);
  detail.dispose();
  shader.uniforms.uIslandCover.value.dispose();
  world.mats.flat.dispose();
});

test('one metre of relief stays one metre across the geometry codec boundary', async () => {
  const { encode, decode } = await import('../js/geomcodec.js');
  const mats = { flat: new THREE.MeshStandardMaterial() };
  const group = new THREE.Group();
  for (const width of [120, 480]) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([
      0, 4, 0, width, 5, 0, 0, 4, 120,
    ], 3));
    group.add(new THREE.Mesh(geo, mats.flat));
  }
  const decoded = decode(encode(group, mats), mats);
  decoded.updateMatrixWorld(true);
  assert.deepEqual(decoded.children.map(m => m.scale.y), [60, 1]);
  for (const mesh of decoded.children) {
    const matrix = mesh.matrixWorld;
    const scale = new THREE.Vector3().setFromMatrixColumn(matrix, 1).length();
    const local = new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.position, 0);
    const base = local.clone().applyMatrix4(matrix);
    local.y += 1 / scale;
    assert.ok(Math.abs(local.applyMatrix4(matrix).y - base.y - 1) < 1e-6);
  }
});
