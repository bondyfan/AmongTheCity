import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
const THREE = await import('three');
const { PostFX, compositeFragment } = await import('../js/postfx.js');
const { lampCoverage, LAMP_GROUND_ALPHA } = await import('../js/lamp-receiver.js');
const { updatePrecipitation } = await import('../js/precipitation.js');
const { RearSpill } = await import('../js/rear-spill.js');
const { LAMP_DIRECT_U } = await import('../js/lampmap.js');
const { surfaceMaterial } = await import('../js/surfaces.js');
const { climate } = await import('../js/climate.js');

function frame(t) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(54, 16 / 9, .5, 5200);
  const sky = { time: 12, nightK: 1 }, prev = { ...climate };
  Object.assign(climate, { rain: 0, flakes: 1 });
  updatePrecipitation(scene, sky);
  const drops = sky.drops, u = drops.material.uniforms;
  const calls = [];
  const renderer = {
    domElement: { width: 640, height: 360 }, autoClear: true, toneMappingExposure: 2.5,
    setRenderTarget(target) { this.target = target; },
    render(object) {
      if (object === scene) calls.push(['scene', drops.visible, lampCoverage.value]);
      if (object === drops) {
        assert.equal(this.target, null);
        assert.equal(this.autoClear, false);
        assert.equal(u.uSceneDepth.value, post.rtScene.depthTexture);
        calls.push(['particles', drops.visible, u.uLate.value]);
      }
      if (object === post.quadScene && !this.target) calls.push(['composite']);
      if (object === this.fail) throw new Error('render failed');
    },
  };
  const post = new PostFX(renderer);
  const lamps = { bake: () => ({ cx: 0, cz: 0, bx: 0, bz: 0, baseY: 218, size: 600,
    beamSize: 384, amb: new THREE.Color(.002, .003, .004), knee: .6, top: 8.5, lit: 1.3 }) };
  t.after(() => {
    Object.assign(climate, prev);
    drops.geometry.dispose();
    drops.material.dispose();
    post.dispose();
  });
  const draw = (night = true) => post.render(scene, camera, { lamps: night ? lamps : null });
  return { calls, renderer, draw, drops, scene, u, post };
}

test('night precipitation runs once after lighting, tests original depth and leaves daytime intact', t => {
  const { calls, draw, u, post, drops } = frame(t);
  draw();
  assert.equal(post.rtScene.samples, 4);
  assert.equal(post.compositeMat.uniforms.useFXAA.value, false);
  assert.match(drops.material.fragmentShader, /gl_FragCoord.z > texelFetch\(uSceneDepth/);
  assert.deepEqual(calls.splice(0), [['scene', false, true], ['composite'], ['particles', true, true]]);
  assert.equal(u.uSceneDepth.value, null);
  draw(false);
  assert.deepEqual(calls.splice(0), [['scene', true, false], ['composite']]);
  drops.visible = false;
  post.rtScene.samples = 0;
  draw();
  assert.deepEqual(calls, [['scene', false, false], ['composite']]);
});

test('failed draws restore weather, the shared surface mask and the renderer', t => {
  const { renderer, draw, u, scene, drops } = frame(t);
  for (const fail of [scene, drops]) {
    renderer.fail = fail;
    assert.throws(draw, /render failed/);
    assert.equal(renderer.autoClear, true);
    assert.equal(drops.visible, true);
    assert.equal(lampCoverage.value, false);
    assert.equal(u.uLate.value, false);
    assert.equal(u.uSceneDepth.value, null);
  }
});

test('tail lamps never enter albedo recovery and use this frame’s depth and light maps before rain', t => {
  const { calls, draw, renderer, scene, drops, post } = frame(t);
  const rear = new RearSpill(scene);
  const root = new THREE.Group();
  root.userData.carState = { lit: true, brake: true };
  rear.begin(1, null);
  rear.add(root, { len: 4.7, wid: 1.8 });
  rear.finish();
  const mesh = rear.mesh, u = mesh.material.uniforms;
  t.after(() => { mesh.geometry.dispose(); mesh.material.dispose(); mesh.dispose(); });
  assert.equal(mesh.count, 2);
  assert.equal(u.tLampD, LAMP_DIRECT_U.tLampD);
  assert.equal(u.tBeamD, LAMP_DIRECT_U.tBeamD);
  assert.equal(mesh.material.blendSrc, THREE.OneMinusDstColorFactor);
  const render = renderer.render;
  renderer.render = function (object) {
    if (object === scene) calls.push(['road', mesh.visible]);
    if (object === mesh) {
      assert.equal(this.target, null);
      assert.equal(this.autoClear, false);
      assert.equal(u.uSceneDepth.value, post.rtScene.depthTexture);
      calls.push(['rear', mesh.visible, u.uLate.value]);
    }
    render.call(this, object);
  };
  draw();
  assert.deepEqual(calls.splice(0), [
    ['road', false], ['scene', false, true], ['composite'],
    ['rear', true, true], ['particles', true, true],
  ]);
  draw(false);
  assert.deepEqual(calls.splice(0), [['road', true], ['scene', true, false], ['composite']]);
  for (const fail of [scene, mesh, drops]) {
    renderer.fail = fail;
    assert.throws(draw, /render failed/);
    assert.equal(renderer.autoClear, true);
    assert.equal(mesh.visible, true);
    assert.equal(drops.visible, true);
    assert.equal(u.uLate.value, false);
    assert.equal(u.uSceneDepth.value, null);
  }
});

test('normal recovery precedes beam rejection and keeps the separate pistol and patrol paths', () => {
  const src = compositeFragment();
  const main = src.slice(src.lastIndexOf('void main()'));
  assert.match(main, /if \(surface.a < 0.\) lamp = pistolLamp/);
  assert.match(main, /else if \(!lampShaded[^{}]*\{\s*receiverTangents[\s\S]*?lamp = lampLight[\s\S]*?resolveLampEdge/);
  assert.match(src, /vUv - 2\. \* stepUV/);
  assert.match(src, /vUv \+ 2\. \* stepUV/);
  assert.match(src, /float jump = [^;]+;\s*float up = mix\(abs\(n.y\), 1.0, jump\);[\s\S]*mb.a \*= smoothstep/);
  assert.match(src, /atcSunLit\(world, n\)/);
});

test('only level geometry without a puddle at this pixel lends its MSAA coverage to the lamp composite', t => {
  const mat = surfaceMaterial();
  t.after(() => mat.dispose());
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
  mat.onBeforeCompile(shader);
  assert.equal(shader.uniforms.uLampCoverage, lampCoverage);
  assert.match(shader.fragmentShader, /gl_FragColor.a \+= filmK;/);
  assert.match(shader.fragmentShader, /uLampCoverage && filmK == 0\. && dot\(viewMatrix\[1\].xyz, normalize\(vNormal\)\) > .95\)\s*gl_FragColor.a = 0\.5;/);
  const src = compositeFragment();
  assert.match(src, /if \(mask == groundAlpha\) \{\s*dx = groundDx;/);
  assert.match(src, /if \(mask <= .001 \|\| mask >= .999\) return lamp;/);
  assert.match(src, /abs\(mask \* 4\. - round\(mask \* 4\.\)\) > .004\) return lamp;/);
  assert.match(src, /mix\(floorLight, upright, mask\)/);
});

test('road coverage survives MSAA and leaves room for translucent tyre edges above the pistol mask', () => {
  const src = compositeFragment();
  assert.ok(src.includes(`const float groundAlpha = ${LAMP_GROUND_ALPHA};`));
  assert.ok(src.includes('float mask = (alpha - groundAlpha) / (1. - groundAlpha);'));
  for (const n of [2, 4]) for (let count = 0; count <= n; count++) {
    const alpha = (count + (n - count) * LAMP_GROUND_ALPHA) / n;
    const resolved = THREE.DataUtils.fromHalfFloat(THREE.DataUtils.toHalfFloat(alpha));
    assert.equal((resolved - LAMP_GROUND_ALPHA) / (1 - LAMP_GROUND_ALPHA), count / n);
  }
  const fringe = -.05;
  assert.ok(fringe + (1 - fringe) * LAMP_GROUND_ALPHA > 0);
});
