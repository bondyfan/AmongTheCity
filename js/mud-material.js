import { DIRT_NOISE } from './cardirt.js';
import { mudGLSL } from './mud-surface.js';

// Keep the factory finish (including the per-vertex wheel PBR shader) intact.
// Only the affected machine gets these materials. Geometry is never copied.
export function mudPart(base, data) {
  const mat = base.clone();
  mat.vehicleMud = data;
  mat.customProgramCacheKey = () => 'mud|' + base.customProgramCacheKey();
  mat.onBeforeCompile = (sh, renderer) => {
    base.onBeforeCompile(sh, renderer);
    sh.uniforms.uMud = { value: data };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMud;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMud = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vMud;
        float carHash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
        ${DIRT_NOISE}
        ${mudGLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec4 soil = mudSurface(vMud, uMud);
        diffuseColor.rgb = mix(diffuseColor.rgb, soil.rgb, soil.a);`)
      .replace('#include <lights_physical_fragment>', `
        roughnessFactor = mix(roughnessFactor, .94 - .33*uMud[3].z, soil.a);
        metalnessFactor *= 1. - soil.a;
        #include <lights_physical_fragment>`);
  };
  return mat;
}

// Slots are reused. The machine id follows the bike through dismounts.
export const motoMud = new Map();
