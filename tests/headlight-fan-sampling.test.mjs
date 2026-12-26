import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
const T = await import('three');
const { LightPools, TUNE } = await import('../js/lightpools.js');
const { LampMap, BEAM_COVER, SHAPES_GLSL } = await import('../js/lampmap.js');
const { surfaceMaterial } = await import('../js/surfaces.js');
const { avenueSun } = await import('../js/miru-material.js');

test('moving the eye by a texel keeps both beam grids locked to the road', () => {
  const pools = new LightPools(new T.Scene());
  const renderer = {
    getRenderTarget() {}, setRenderTarget() {}, clear() {}, render() {},
    getClearAlpha() { return 1; }, getClearColor() {}, setClearColor() {},
  };
  assert.equal(BEAM_COVER, 384);
  for (const [size, pitch] of [[1024, .375], [TUNE.mapDirect, .75]]) {
    const m = new LampMap(pools.pools, pools.beams, 430, 190, size);
    const u = m.beamMat.uniforms;
    assert.equal(BEAM_COVER / m.rtBeam.width, pitch);
    assert.equal(u.uBeamTexel.value, pitch);
    assert.equal(m.rtBeam.texture.magFilter, T.LinearFilter);
    assert.equal(m.rtBeam.texture.minFilter, T.LinearFilter);
    const camera = new T.PerspectiveCamera();
    for (const [x, z] of [[458.1, -1782], [-95031.22, 3534.11]]) {
      for (let i = -10; i <= 10; i++) {
        camera.position.set(x + .09 * i, 220, z - .05 * i);
        const o = m.bake(renderer, camera, 600, 218, 1, .85, .91);
        assert.ok(Math.abs(camera.position.x - o.bx) <= pitch / 2);
        assert.ok(Math.abs(camera.position.z - o.bz) <= pitch / 2);
        assert.ok(Number.isInteger(o.bx / pitch) && Number.isInteger(o.bz / pitch));
        assert.equal(u.uMap.value.x, o.bx);
        assert.equal(u.uMap.value.y, o.bz);
      }
    }
    assert.ok(m.beamMat.fragmentShader.includes(SHAPES_GLSL));
    assert.ok(pools.beamMat.fragmentShader.includes(SHAPES_GLSL));
    assert.match(m.beamMat.fragmentShader, /atcVisible\(x-r,z,slot\)\+atcVisible\(x\+r,z,slot\)/);
    assert.doesNotMatch(SHAPES_GLSL, /abs\(p\.x\)\s*-/);
    assert.equal(u.atcStops, pools.beamMat.uniforms.atcStops);
    assert.equal(u.atcLampOffset, pools.beamMat.uniforms.atcLampOffset);
    m.dispose();
  }
});

test('snow response follows twilight on the same road material without replacing tyre coverage', t => {
  const original = avenueSun.day;
  const mat = surfaceMaterial();
  t.after(() => { avenueSun.day = original; mat.dispose(); });
  const sh = { ...T.ShaderLib.standard, uniforms: {} };
  mat.onBeforeCompile(sh);
  for (const daylight of [1, .5, 0, 1]) {
    avenueSun.day = daylight;
    assert.equal(sh.uniforms.uSnowNight.value, 1 - daylight);
  }
  const src = sh.fragmentShader;
  // Ploughed lanes scatter less light than the snow on a dirt track.
  assert.match(src, /float scatter = snowK;\s*if \(materialId == 6\. && stoneK < \.01 && !onTrack\)/);
  assert.match(src, /mix\(diffuseColor\.rgb, powder, scatter\)/);
  assert.match(src, /snowSlope \*= snowK/);
  assert.match(src, /roughnessFactor = mix\(roughnessFactor, \.91, snowK\)/);
});
