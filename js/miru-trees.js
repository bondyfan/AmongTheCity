import * as THREE from 'three';
import { scans } from './miru-material.js';

// A cluster of six to twelve leaves, cut from one of two sprays in the
// atlas. Distribute them along actual fork ends, with radial normals so
// light passes through an entire crown, not a row of unrelated planes.
export function addSprays(wood, tips, rand) {
  const arrays = {};
  for (const [k, attr] of Object.entries(wood.attributes)) arrays[k] = Array.from(attr.array);
  const idx = Array.from(wood.index.array);
  const uv = new Array(wood.attributes.position.count * 2).fill(-1);
  const right = new THREE.Vector3(),
    grow = new THREE.Vector3(),
    n = new THREE.Vector3();
  for (const [x, y, z] of tips) {
    // Keep four of the original seven sprays at each tip. Advance the
    // same seed for discarded sprays to preserve the measured clearances
    // against bridges and balconies of every species and variant.
    for (let i = 0; i < 7; i++) {
      if (i >= 4) {
        for (let j = 0; j < 9; j++) rand();
        continue;
      }
      const o = arrays.position.length / 3,
        a = rand() * 6.283,
        b = rand() * 2 - 1;
      const r = 0.161 + 0.092 * rand(),
        k = Math.sqrt(1 - b * b);
      grow.set(Math.cos(a) * k, b, Math.sin(a) * k);
      right.set(-Math.sin(a), 0, Math.cos(a)).applyAxisAngle(grow, rand() * Math.PI);
      const alt = rand() > 0.5;
      for (let j = 0; j < 4; j++) {
        const u = j & 1,
          v = j >> 1,
          w = (u - 0.5) * r,
          l = (v - 0.32) * r * 1.52;
        n.set(x + grow.x * l + right.x * w, y + grow.y * l + right.y * w, z + grow.z * l + right.z * w);
        arrays.position.push(n.x, n.y, n.z);
        n.addScaledVector(grow, 0.3).normalize();
        arrays.normal.push(n.x, n.y, n.z);
        arrays.aGeoN.push(n.x, n.y, n.z);
        const light = 0.81 + n.y * 0.34 + rand() * 0.17;
        arrays.color.push(light, light, light);
        arrays.uv.push(0.92 + v * 0.08, 1);
        // The lower right quadrant is solid backing in both scans.
        // Sample the intact fork above it, occasionally mirrored.
        uv.push(.52 + (alt ? u : 1-u) * .325, .397 + v * .57);
      }
      idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
    }
  }
  for (const [k, a] of Object.entries(arrays)) {
    wood.setAttribute(k, new THREE.Float32BufferAttribute(a, wood.attributes[k].itemSize));
  }
  wood.setAttribute('sprayUV', new THREE.Float32BufferAttribute(uv, 2));
  wood.setIndex(idx);
  wood.computeBoundingSphere();
  return wood;
}

// Bounded pools close to the camera. Use identical cutouts on the shadow
// caster and on the visible branches.
export function sprayMaterial(mat, depth = false) {
  const patch = mat.onBeforeCompile;
  mat.side = THREE.DoubleSide;
  mat.defines.ATC_LEAF_SPRAYS = 1;
  mat.customProgramCacheKey = () => (depth ? 'miru-linden-depth' : 'miru-linden');
  mat.onBeforeCompile = (shader) => {
    patch(shader);
    Object.assign(shader.uniforms, { uSprays: scans.leaves, uCutout: scans.alpha });
    shader.vertexShader =
      'attribute vec2 sprayUV; varying vec2 vSpray;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vSpray=sprayUV;');
    shader.fragmentShader =
      `uniform sampler2D uSprays,uCutout; varying vec2 vSpray;
    ` +
      shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        `
      #include <clipping_planes_fragment>
      if(vSpray.x>=0. && texture2D(uCutout,vSpray).g<.41) discard;
    `,
      );
  };
  return mat;
}
