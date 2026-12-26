import { MeshStandardMaterial, SRGBColorSpace, TextureLoader } from 'three';
import { CHUNK } from '../config.js';
import { scans, STONE } from '../miru-material.js';
import { finish, samplePaving, shadePaving } from './materials-paving.js';
import { cafePaving } from './apron.js';

// Some of the street is the surveyed road, some is the ground under it.
// Keep the original materials alive (including arriving aerial tiles), and
// substitute only on meshes in the few chunks intersecting the avenue.
export const avenueChunks = [];
for (let x = Math.floor(1218 / CHUNK); x <= Math.floor(1444 / CHUNK); ++x)
  for (let z = Math.floor(-656 / CHUNK); z <= Math.floor(-542 / CHUNK); ++z)
    avenueChunks.push(x + ',' + z);

function variant(source, ortho, uniforms) {
  // The club entrance has its own clipped copies of both materials. Chain
  // their actual callbacks so the opening survives either quality change.
  const mat = new MeshStandardMaterial({ vertexColors: source.vertexColors });
  Object.assign(mat.defines, source.defines);
  if (ortho) mat.userData.avenueGround = true;
  else mat.userData.roadMaps = { granite:uniforms.uBlocks, facets:uniforms.uFacets, weight:uniforms.uPavingMix };
  const key = source.customProgramCacheKey() + '-miru-pbr-1';
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (shader, renderer) => {
    source.onBeforeCompile.call(mat, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    if (ortho) shader.uniforms.uShadow = scans.occlusion;
    // Lay stone before contact shadows and road weather. Evaluate the new
    // normal after the base pass so it cannot inherit the old setts' joints.
    const anchor = ortho ? '#include <color_fragment>' : STONE;
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', finish(ortho) + '\nvoid main() {')
      .replace(anchor, anchor + samplePaving(ortho))
      .replace('#include <lights_physical_fragment>', shadePaving(ortho));
  };
  return mat;
}

export function createLayer(ctx) {
  const { grass } = ctx;
  const uniforms = {
    uPavingMix: { value: 0 }, uBlocks: { value: null },
    uFacets: { value: null }, uFinish: { value: null },
  };
  const loader = new TextureLoader();
  const anisotropy = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy());
  const chunks = new Map(), variants = new Map();
  let disposed = false, failed = false, ready = 0, fade = 0;

  function releaseMaps() {
    for (const u of [uniforms.uBlocks, uniforms.uFacets, uniforms.uFinish]) {
      u.value?.dispose();
      u.value = null;
    }
  }

  function load(name, target, color = false) {
    loader.load('/assets/miru-ultra/materials/' + name + '.webp', t => {
      if (disposed || failed) { t.dispose(); return; }
      if (color) t.colorSpace = SRGBColorSpace;
      t.anisotropy = anisotropy;
      target.value = t;
      ready++;
    }, undefined, () => {
      if (disposed || failed) return;
      failed = true;
      releaseMaps();
      console.warn('Míru Ultra paving unavailable', name);
    });
  }
  load('granite', uniforms.uBlocks, true);
  load('relief', uniforms.uFacets);
  load('finish', uniforms.uFinish);

  function restore(chunk) {
    for (const [mesh, source, mat] of chunk.bindings) {
      if (mesh.material === mat) mesh.material = source;
      const entry = variants.get(source);
      if (--entry.refs === 0) {
        variants.delete(source);
        mat.dispose();
      }
    }
  }

  function bind(group) {
    const bindings = [];
    group.traverse(mesh => {
      const source = mesh.material;
      if (!mesh.isMesh || !source) return;
      const ortho = !!source.userData?.orthoDetail;
      if (!ortho && !source.userData?.streetSurface) return;
      let entry = variants.get(source);
      if (!entry) {
        entry = { mat: variant(source, ortho, uniforms), refs: 0, ortho };
        variants.set(source, entry);
      }
      entry.refs++;
      bindings.push([mesh, source, entry.mat]);
      mesh.material = entry.mat;
    });
    return { group, bindings };
  }

  return {
    update({ world, weight, dt }) {
      if (disposed || ready !== 3 || !world?.built) return;
      if (!fade) grass?.setLocalPaving(cafePaving);
      fade = Math.min(1, fade + dt * 3);
      uniforms.uPavingMix.value = weight * fade;
      for (const key of avenueChunks) {
        const group = world.built.get(key), old = chunks.get(key);
        if (group === old?.group) continue;
        if (old) { restore(old); chunks.delete(key); }
        if (group) chunks.set(key, bind(group));
      }
      for (const [source, { mat, ortho }] of variants) {
        if (ortho && mat.map !== source.map) {
          mat.map = source.map;
          mat.needsUpdate = true;
        }
        if (ortho) mat.color.copy(source.color);
      }
    },
    dispose() {
      disposed = true;
      if (grass?.localPaving === cafePaving) grass.setLocalPaving(null);
      for (const chunk of chunks.values()) restore(chunk);
      chunks.clear();
      releaseMaps();
    },
  };
}
