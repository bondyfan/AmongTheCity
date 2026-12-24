import * as THREE from 'three';

// Each crown filters a share of the visible sky. The green channel stores
// the product of those transmissions, including trees off to either side.
// R is the tighter overhead crown footprint also used by street lighting.
// B follows the foot of the trunk, even when the crown leans away.
export const CANOPY_LIGHT = /* glsl */`
  float canopyLight(vec3 transmission, float strength) {
    float forest = smoothstep(.44, .94, 1. - transmission.g);
    float overhead = 1. - transmission.r;
    float light = (1. - .89 * forest) * (1. - .34 * overhead) * transmission.b;
    return mix(1., light, strength);
  }
  float canopyReach(vec2 eyeDelta) {
    return 1. - smoothstep(.28, .42, length(eyeDelta));
  }
`;

// On Low the scene goes straight to the canvas. Only that program variant
// samples the map here. Offscreen render targets use the depth pass instead.
const direct = {
  uTreeTransmission: { value: null },
  uTreePatch: { value: new THREE.Vector4() },
};

export function setDirectCanopy(map) {
  direct.uTreeTransmission.value = map?.densTex ?? null;
  const patch = direct.uTreePatch.value;
  if (map) patch.set(map.cx, map.cz, 1 / map.size, map.strength);
  else patch.set(0, 0, 0, 0);
}

export function directCanopy(shader, tree = false) {
  Object.assign(shader.uniforms, direct);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      #ifdef TONE_MAPPING
        uniform sampler2D uTreeTransmission;
        uniform vec4 uTreePatch;
        ${CANOPY_LIGHT}
      #endif`)
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      #ifdef TONE_MAPPING
      if (uTreePatch.w > 0.) {
        vec2 ray = (vViewPosition * mat3(viewMatrix)).xz;
        float k = canopyReach(ray * uTreePatch.z) * uTreePatch.w;
        if (k > 0.) {
          vec2 delta = ((cameraPosition.xz - uTreePatch.xy) - ray) * uTreePatch.z;
          vec3 tr = texture2D(uTreeTransmission, .5 + delta).rgb;
          float sky = canopyLight(tr, k${tree ? ' * (.78 - .66 * treeThru)' : ''});
          reflectedLight.indirectDiffuse *= sky;
          reflectedLight.directDiffuse *= sky;
        }
      }
      #endif`);
}
