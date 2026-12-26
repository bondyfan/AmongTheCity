import * as THREE from 'three';
import { GLTFLoader } from '../../libs/GLTFLoader.js';
import { markPistol } from './pistol-focus.js';

// A shared, mip-filtered grain tile keeps fine highlights stable as the rig moves.
function grainTile() {
  const size = 128;
  const bytes = new Uint8Array(size * size);
  let seed = 1217;
  for (let i = 0; i < bytes.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    bytes[i] = seed >>> 24;
  }
  const tile = new THREE.DataTexture(bytes, size, size, THREE.RedFormat);
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  tile.magFilter = THREE.LinearFilter;
  tile.minFilter = THREE.LinearMipmapLinearFilter;
  tile.generateMipmaps = true;
  tile.needsUpdate = true;
  return tile;
}

function finishP12(shader, grain) {
  // COLOR_0 includes local occlusion. Blender packs the finish of each facet into
  // TEXCOORD_0 so polished edges and matte recesses share the same draw.
  const varyings = 'varying vec3 vP12Point; varying vec2 vP12Finish;\n';
  shader.uniforms.p12Grain = { value: grain };
  shader.vertexShader = varyings + shader.vertexShader.replace('#include <begin_vertex>', `
    #include <begin_vertex>
    vP12Point = position * 1000.;
    vP12Finish = uv;
  `);
  shader.fragmentShader = varyings + 'uniform sampler2D p12Grain;\n' + shader.fragmentShader
    .replace('#include <metalnessmap_fragment>', `
      #include <metalnessmap_fragment>
      vec3 p12 = vP12Point;
      vec2 pores = p12.xy + p12.z * vec2(.64, -.83);
      vec2 brush = vec2(p12.x + p12.y * .83, p12.z * .16 - p12.y * .59);
      float metal = smoothstep(.2, .7, vP12Finish.y);
      float grain = texture2D(p12Grain, mix(pores, brush, metal) * .014).r - .5;
      float wear = texture2D(p12Grain, pores * .0014).r - .5;
      diffuseColor.rgb *= 1. + grain * mix(.37, .22, metal) + wear * .075;
      roughnessFactor = clamp(vP12Finish.x + grain * .18 + wear * .11, .16, .95);
      metalnessFactor = vP12Finish.y;
    `)
    .replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      float paint = (1. - step(.06, vP12Finish.y)) * step(.7, vColor.r);
      totalEmissiveRadiance += diffuseColor.rgb * .16 * paint;
    `);
  markPistol(shader);
}

export async function loadP12Geometry() {
  const url = new URL('./p12.glb', import.meta.url);
  const { scene } = await new GLTFLoader().loadAsync(url.href);
  const surfaces = new Map();
  for (const name of ['Frame', 'Slide', 'Magazine']) {
    const geometry = scene.getObjectByName(name)?.geometry;
    const count = geometry?.attributes.position?.count;
    if (!count || !geometry.index?.count || geometry.index.count % 3 ||
        ['color','uv','normal'].some(k => geometry.attributes[k]?.count !== count) ||
        geometry.index.array.some(i => i >= count) ||
        Object.values(geometry.attributes).some(a => !a.array.every(Number.isFinite))) {
      throw new Error(`Incomplete P12 surface: ${name}`);
    }
    surfaces.set(name, geometry);
  }
  return surfaces;
}

export async function loadP12(parts) {
  const surfaces = await loadP12Geometry();
  const grain = grainTile();
  return parts.map(({ name: part }, i) => {
    const geometry = surfaces.get(part);
    // WebGPU reads the vertex colours and these per-part PBR defaults directly.
    const material = new THREE.MeshStandardMaterial({
      name: `P12 ${parts[i].name}`, vertexColors: true,
      roughness: parts[i].material.roughness, metalness: parts[i].material.metalness,
    });
    material.onBeforeCompile = shader => finishP12(shader, grain);
    return { geometry, material };
  });
}
