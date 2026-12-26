import * as THREE from 'three';
import { CHUNK } from '../config.js';
import { setFarEdge } from '../heightfog.js';
import { marineLight } from './air.js';

// The 4 m terrain grid extends through all three flight rings. Small
// objects only exist in the full ring. Using the terrain's 4 km dissolve
// for both made each promotion add a whole 120 m strip in clear view.
// The stream centre can lead the eye by two cells. Leave that margin and
// a further 24 m for geometry straddling a cell boundary.
export function flightBand(view, altitude) {
  const end = (view - 2) * CHUNK - 24;
  if (end < 300 || altitude <= 85) return null;
  const k = THREE.MathUtils.smoothstep(altitude, 85, 180);
  return { start: end * .68, end, k };
}

// A 3 by 3 rolling window into the existing Mahé land-cover grids. No
// additional fetches. Each sample lives at its world coordinate, including
// across negative tile indices. The redundant final row/column belongs to
// the next tile. The sampled radius stays below one tile.
export function landCover(canopy) {
  const side = canopy.n - 1, size = 3 * side;
  const bytes = new Uint8Array(size * size), slots = new Array(9);
  const texture = new THREE.DataTexture(bytes, size, size, THREE.RedFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  const mod = i => ((i % 3) + 3) % 3;
  function update(x, z) {
    const i = Math.floor(x / canopy.tile), j = Math.floor(z / canopy.tile);
    let dirty = false;
    for (let tz = j - 1; tz <= j + 1; tz++) for (let tx = i - 1; tx <= i + 1; tx++) {
      const col = mod(tx), row = mod(tz), slot = row * 3 + col;
      const data = canopy.grids.get(tx + ',' + tz) || undefined;
      if (slots[slot] === data) continue;
      slots[slot] = data;
      dirty = true;
      for (let r = 0; r < side; r++) {
        const to = (row * side + r) * size + col * side;
        if (data) bytes.set(data.subarray(r * canopy.n, r * canopy.n + side), to);
        else bytes.fill(0, to, to + side);
      }
    }
    if (dirty) texture.needsUpdate = true;
  }
  return { texture, update };
}

// Sub-grid relief of the canopy. Store the upper envelope of overlapping
// lobes as slopes, exposure and tint. The sun can then light the surface
// through the ordinary ground material. Mip levels integrate the slopes
// where several lobes fit inside one pixel in the distance.
function canopyDetail() {
  const n = 256, data = new Uint8Array(n * n * 4);
  let seed = 1207;
  const rand = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let k = 0; k < n * n; k++) data[k * 4] = data[k * 4 + 1] = 128;
  for (let i = 0; i < 3900; i++) {
    const x = n * rand(), z = n * rand(), r = 1.8 + 4.2 * rand();
    const tint = 255 * rand(), top = .56 + .44 * rand();
    for (let v = Math.ceil(z-r); v <= z+r; v++) for (let u = Math.ceil(x-r); u <= x+r; u++) {
      const a = (u-x)/r, b = (v-z)/r, h = 1 - a*a - b*b;
      if (h <= 0) continue;
      const off = ((v & 255) * n + (u & 255)) * 4;
      const exposure = 255 * top * h;
      if (exposure <= data[off+2]) continue;
      data[off] = 128 + 126*a;
      data[off+1] = 128 + 126*b;
      data[off+2] = exposure;
      data[off+3] = tint;
    }
  }
  const map = new THREE.DataTexture(data, n, n);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = map.needsUpdate = true;
  return map;
}

// Morph the ground itself into the surface model. There is only one
// triangle at the handover, no translucent sheet or second depth surface.
// Use the measured cover on slopes and leave sand, buildings and pavement
// alone. Let the fine terrain return to bare earth before the far patch.
function relief(shader, cover, detail, band) {
  shader.uniforms.uIslandCover = cover;
  shader.uniforms.uIslandDetail = detail;
  shader.uniforms.uIslandBand = band;
  shader.vertexShader = /* glsl */ `
    uniform sampler2D uIslandCover;
    uniform vec4 uIslandBand;
    varying float vIslandCover;
  ` + shader.vertexShader.replace('#include <project_vertex>', /* glsl */ `
    vIslandCover = 0.;
    if (uIslandBand.z > 0. && surf < 2.5 && vWorldY > .8) {
      vec2 p = (modelMatrix * vec4(position,1.)).xz;
      vec2 q = abs(p - cameraPosition.xz);
      float d = max(q.x, q.y);
      float lod = smoothstep(uIslandBand.x, uIslandBand.y, d) * uIslandBand.z;
      // 10 m samples in quarter metres, on a periodic 3 x 4800 m atlas.
      float h = textureLod(uIslandCover, (p + 5.) / 14400., 0.).r * 63.75;
      float coast = smoothstep(.8, 3.2, vWorldY);
      float density = smoothstep(2., 12., h);
      float far = smoothstep(2150., 3100., d);
      vIslandCover = lod * coast * mix(density, .82, far);
      float rise = min(21., h) * density * .74 * smoothstep(.8, 6., vWorldY);
      // geomcodec decodes some chunks by scaling their normalised local
      // coordinates. Apply the same height in metres on either side of
      // the seam with an uncompressed chunk.
      float metres = lod * coast * mix(rise, 7., far)
        * (1. - smoothstep(.76, .94, d / uIslandBand.w));
      transformed.y += metres / length(modelMatrix[1].xyz);
    }
    #include <project_vertex>
  `);
  shader.fragmentShader = 'uniform sampler2D uIslandDetail;\nvarying float vIslandCover;\n' +
    shader.fragmentShader.replace('#include <lights_physical_fragment>', /* glsl */ `
      if (vIslandCover > .001) {
        vec2 p = (cameraPosition - vViewPosition * mat3(viewMatrix)).xz;
        float grove = atcNoise(p*.026);
        vec4 leaf = texture2D(uIslandDetail, (p + vec2(7.,-4.)*grove) / 256.);
        float tint = smoothstep(.13,.88,leaf.a*.67 + grove*.33);
        vec3 canopy = mix(vec3(.014,.081,.028), vec3(.192,.255,.045), tint);
        canopy *= .26 + 1.38 * leaf.b;
        // Match the broad colours on the 40 m ridge mesh at the handover.
        float ridge = smoothstep(2300.,3800.,length(vViewPosition));
        canopy = mix(canopy, vec3(.063,.133,.029), ridge*.78);
        diffuseColor.rgb = mix(diffuseColor.rgb, canopy, vIslandCover);
        vec3 facet = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
        vec2 slope = (leaf.rg * 2. - 1.) * (1. - ridge);
        vec3 raised = facet + mat3(viewMatrix) * vec3(slope.x,0.,slope.y) * 1.7;
        normal = normalize(mix(normal, raised, vIslandCover * .8));
      }
      #include <lights_physical_fragment>
    `);
}

export function islandTerrain(world) {
  const { mats, terrain, canopy } = world;
  const band = { value: new THREE.Vector4() }, cover = { value: null }, detail = { value: null };
  terrain.islandBand=band;
  mats.flat.userData.islandRelief={band,cover,detail};
  let grid;
  const edge = new Float32Array(4);
  const outer = terrain.islandEdge = {
    get value() { return band.value.z > 0 ? edge : THREE.UniformsLib.fog.atcEdge.value; },
  };
  const attached = new WeakSet();
  function useOuterRing(mat) {
    if (!mat || attached.has(mat)) return;
    attached.add(mat);
    const patch = mat.onBeforeCompile, key = mat.customProgramCacheKey();
    mat.customProgramCacheKey = () => key + '-island-air';
    mat.onBeforeCompile = function (shader, renderer) {
      patch.call(this, shader, renderer);
      shader.uniforms.atcEdge = outer;
      if (mat === mats.flat) relief(shader, cover, detail, band);
      marineLight(shader);
    };
    mat.needsUpdate = true;
  }
  useOuterRing(mats.flat);
  useOuterRing(mats.building);
  // Called after the stream planner sets this frame's edge and before
  // drawing the passenger camera. The ordinary edge returns on landing.
  world.islandFlightView = eye => {
    const range = world.islandFlightHorizon && flightBand(world.viewChunks, eye.y);
    if (!range) return;
    useOuterRing(mats._facadeMat);
    grid ??= landCover(canopy);
    detail.value ??= canopyDetail();
    grid.update(eye.x, eye.z);
    cover.value = grid.texture;
    edge.set(THREE.UniformsLib.fog.atcEdge.value);
    const { start, end, k } = range;
    band.value.set(start, end, k, world.edgeR);
    const mix = THREE.MathUtils.lerp;
    setFarEdge(mix(edge[0], eye.x, k), mix(edge[1], eye.z, k),
      mix(edge[2], start, k), mix(edge[3], end, k), true);
  };
  return () => { band.value.z = 0; };
}
