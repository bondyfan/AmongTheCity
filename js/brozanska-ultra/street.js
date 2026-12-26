import { MeshStandardMaterial, RepeatWrapping, TextureLoader } from 'three';
import { createLayer as lighting } from '../miru-ultra/light.js';
import { fitJunction } from './street/junction.js';
import { finishStreet } from './street/finish.js';
import { fittings } from './street/iron.js';

// Road ends overlap the intersection pad. All three original batches
// must evaluate the same material at the same point. Only the junction
// itself gets a geometry change. The shader fades out in street space.
const junctionKey = '13,-32';
const eastKey = '14,-32';
export const brozanskaChunks = [junctionKey, eastKey, '13,-37'];

function surface(source, uniforms) {
  const mat = new MeshStandardMaterial({ vertexColors: source.vertexColors });
  Object.assign(mat.defines, source.defines);
  mat.name = 'Brozanská paving';
  mat.userData.roadMaps = { grit: uniforms.uChips, repairs: uniforms.uRepairs,
    weight: uniforms.uBrozanska, crossing: uniforms.uCrossing };
  const key = source.customProgramCacheKey() + '-brozanska-paving';
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (shader, renderer) => {
    source.onBeforeCompile.call(mat, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    finishStreet(shader);
  };
  return mat;
}

export function createLayer(ctx) {
  const loader = new TextureLoader();
  const anisotropy = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy());
  const uniforms = {
    uChips: { value: null }, uRepairs: { value: null },
    uBrozanska: { value: 0 }, uCrossing: { value: 0 },
  };
  const batches = new Map();
  let disposed = false, fade = 0;

  function load(name, target) {
    loader.load('/assets/brozanska-ultra/street/' + name + '.png', texture => {
      if (disposed) { texture.dispose(); return; }
      texture.flipY = false;
      texture.anisotropy = anisotropy;
      texture.wrapS = texture.wrapT = RepeatWrapping;
      target.value = texture;
    });
  }
  load('grit', uniforms.uChips);
  load('repairs', uniforms.uRepairs);

  function release(key) {
    const bound = batches.get(key);
    if (!bound) return;
    const { mesh, source, mat, junction, iron } = bound;
    if (mesh.material === mat) mesh.material = source;
    junction?.restore();
    iron?.dispose();
    if (key === junctionKey) uniforms.uCrossing.value = 0;
    mat.dispose();
    batches.delete(key);
  }

  function bind(key, group) {
    const mesh = group.children.find(m => m.userData.streetEnd != null && m.material?.userData?.streetSurface);
    if (!mesh) return;
    const source = mesh.material, mat = surface(source, uniforms);
    const bound = { group, mesh, mat, source };
    batches.set(key, bound);
    mesh.material = mat;
    if (key !== junctionKey && key !== eastKey) return;
    bound.junction = fitJunction(mesh, group.position.x + mesh.position.x,
      group.position.z + mesh.position.z, key === eastKey);
    if (key !== junctionKey) return;
    uniforms.uCrossing.value = bound.junction?.crossing ? 1 : 0;
    bound.iron = fittings(ctx.group);
  }

  const light = lighting(ctx);
  return {
    update(frame) {
      if (disposed) return;
      light.update(frame);
      if (!uniforms.uChips.value || !uniforms.uRepairs.value) return;
      for (const key of brozanskaChunks) {
        // Only trim the eastern road end while the pad itself is loaded.
        const group = key === eastKey && !uniforms.uCrossing.value ? undefined : frame.world.built.get(key);
        if (group === batches.get(key)?.group) continue;
        release(key);
        if (group) bind(key, group);
      }
      fade = Math.min(1, fade + frame.dt * 3);
      uniforms.uBrozanska.value = frame.weight * fade;
      batches.get(junctionKey)?.iron?.update(frame.climate, frame.weight);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      light.dispose();
      for (const key of brozanskaChunks) release(key);
      uniforms.uChips.value?.dispose();
      uniforms.uRepairs.value?.dispose();
    },
  };
}
