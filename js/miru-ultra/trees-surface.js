import * as THREE from 'three';
import { lampDirectPatch } from '../lampmap.js';
import { TREE_U } from '../treeshader.js';
import { COVERAGE } from '../coverage.js';
import { WEATHER } from '../weather-material.js';

function texture(data, w, h) {
  const t = new THREE.DataTexture(data, w, h);
  t.generateMipmaps = true;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

// Tileable fissures. Warp the grain across the trunk, then cut narrow splits
// into the longer plates. Alpha stores albedo, RGB the tangent-space normal.
function barkMap(rand) {
  const w = 256,
    h = 512;
  const noise = Float32Array.from({ length: 256 * 256 }, () => rand() - 0.5);
  function at(i, j, n, m) {
    return noise[(i & (n - 1)) + ((j & (m - 1)) << 8)];
  }
  function field(x, y, n, m) {
    const i = Math.floor((x *= n)),
      j = Math.floor((y *= m));
    x -= i;
    y -= j;
    x *= x * (3 - 2 * x);
    y *= y * (3 - 2 * y);
    return (
      (at(i, j, n, m) * (1 - x) + at(i + 1, j, n, m) * x) * (1 - y) +
      (at(i, j + 1, n, m) * (1 - x) + at(i + 1, j + 1, n, m) * x) * y
    );
  }
  const height = new Float32Array(w * h),
    pixels = new Uint8Array(w * h * 4);
  for (let j = 0, i = 0; j < h; j++)
    for (let k = 0; k < w; k++, i++) {
      const u = k / w,
        v = j / h;
      const grain = rand() - 0.5,
        scale = field(u, v, 64, 128);
      const x = u + 0.047 * field(u, v, 8, 8) + 0.016 * field(u, v, 16, 32) + 0.009 * scale;
      const y = v + 0.019 * field(x, v, 32, 32) + 0.008 * grain;
      const plate = field(x, y, 16, 8),
        fibre = field(x, y, 64, 32);
      const split = Math.abs(plate + 0.31 * field(x, y, 32, 16) + 0.16 * fibre);
      const groove = Math.exp(-split * 14);
      const ridge = field(x, y, 128, 64) * 0.15 + fibre * 0.26 + grain * 0.14 + scale * 0.17;
      height[i] = Math.sqrt(split) * 0.84 - groove * 0.18 + ridge;
      const lichen = Math.max(0, field(u, v, 8, 16) + 0.53 * scale - 0.16);
      pixels[4 * i + 3] = THREE.MathUtils.clamp(68 + 152 * height[i] + grain * 54 + 185 * lichen, 15, 255);
    }
  for (let j = 0, i = 0; j < h; j++)
    for (let k = 0; k < w; k++, i++) {
      const x = (height[j * w + ((k - 1) & 255)] - height[j * w + ((k + 1) & 255)]) * 3;
      const y = (height[((j - 1) & 511) * w + k] - height[((j + 1) & 511) * w + k]) * 3;
      const f = 127 / Math.hypot(x, y, 1);
      pixels[4 * i] = 128 + x * f;
      pixels[4 * i + 1] = 128 + y * f;
      pixels[4 * i + 2] = 128 + f;
    }
  const map = texture(pixels, w, h);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}

// One heart-shaped blade with an asymmetric base, serrations and a long tip.
// Keep colour outside the silhouette for mip filtering at street distance.
function bladeMap(rand) {
  const n = 128,
    pixels = new Uint8Array(n * n * 4);
  for (let j = 0, i = 0; j < n; j++)
    for (let k = 0; k < n; k++, i += 4) {
      const x = (k / n) * 2 - 1,
        v = j / n,
        u = Math.abs(x + 0.043 * Math.sin(5 * v));
      const a = v - 0.11 * Math.exp(-u * 8) + 0.024 * x;
      const s = 1.13 * Math.sin(Math.PI * Math.pow(Math.max(a, 0), 0.71)) * (1 - 0.39 * v);
      const t = (v - 0.39 * u - 0.16 * u * u + 0.035 * x) * 7.6;
      const vein = Math.abs(t - Math.round(t));
      const rib = Math.exp(-u * 54) + 0.6 * Math.exp(-vein * 16);
      const ripple = 12 * Math.sin(t * 6.28) + 6 * Math.sin(u * 23 + v * 8);
      const lum = 183 + 29 * (rand() - 0.5) + 67 * rib - 21 * u + ripple;
      pixels[i] = Math.min(255, lum + 14 * rib);
      pixels[i + 1] = Math.min(255, lum);
      pixels[i + 2] = Math.min(255, lum * 0.91);
      const tooth = 0.046 * ((v * 23 + u * 4) % 1);
      const blade = a > 0 && v < 0.985 && u < s + tooth;
      pixels[i + 3] = blade || (u < 0.033 && v < 0.18) ? 255 : 0;
    }
  return texture(pixels, n, n);
}

// Tips and their cutout shadows follow the same world-space gust. Low trunk,
// grate and litter are stationary. Periods line up with the game's 512 s clock.
function wind(shader) {
  shader.uniforms.uLimeWind = TREE_U.uTreeWind;
  shader.uniforms.uLimeBand = TREE_U.uTreeNear;
  shader.vertexShader =
    'uniform vec4 uLimeWind, uLimeBand; attribute vec3 curl;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float eye = distance(modelMatrix[3].xz, uLimeBand.xy);
        transformed += curl * (1. - smoothstep(6.,13.,eye));
      #endif
      vec3 local = transformed;
      #ifdef USE_INSTANCING
        local = (instanceMatrix * vec4(local,1.)).xyz;
      #endif
      vec3 p = (modelMatrix * vec4(local,1.)).xyz;
      float time = uLimeWind.x, phase = dot(p.xz,vec2(.55,.38));
      float gust = sin(time*2.20893+phase)*.034 + sin(time*1.34990+phase*.6)*.017;
      vec3 sway = vec3(gust,.12*gust,gust*.67);
      #ifdef USE_INSTANCING
        sway += .011*uv.y*sin(5.52233*time + dot(p,vec3(4.1,3.2,3.5)))*vec3(.7,1.,-.53);
      #endif
      // Undo the tree's rotation and unequal height/spread. The next
      // transform applies the same world displacement to twig and bud.
      mat3 basis = mat3(modelMatrix);
      sway = (sway * basis) / vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]));
      #ifdef USE_INSTANCING
        sway = (sway * mat3(instanceMatrix)) / dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz);
      #endif
      transformed += sway * smoothstep(1.7,5.6,local.y) * uLimeWind.y;`,
    );
}

// Complement the far tree's ATC_STANDS samples, including on screens
// without MSAA. The pattern is stable while the camera stands still.
function blend(shader) {
  shader.vertexShader = 'varying float vLimeFade;\n' +
    shader.vertexShader.replace('#include <project_vertex>', `
      #include <project_vertex>
      float dist = distance(modelMatrix[3].xz, uLimeBand.xy);
      vLimeFade = (dist - uLimeBand.z) / max(.001, uLimeBand.w - uLimeBand.z);`);
  shader.fragmentShader = 'varying float vLimeFade;\n' +
    shader.fragmentShader.replace('#include <clipping_planes_fragment>', `
      #include <clipping_planes_fragment>
      if (vLimeFade > 0.) {
        float sampleK = fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        if (sampleK <= vLimeFade) discard;
      }`);
}

export function surfaces(rand) {
  const bark = barkMap(rand),
    blade = bladeMap(rand);
  const wood = new THREE.MeshLambertMaterial({ vertexColors: true, normalMap: bark });
  const leaves = new THREE.MeshLambertMaterial({
    vertexColors: true,
    map: blade,
    side: THREE.DoubleSide,
    // Three copies this value from the colour pass onto the custom depth
    // material. Without it even the transparent corners cast a shadow.
    alphaTest: 0.44,
    alphaToCoverage: true,
  });
  const twigDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  leaves.userData.linden = true;
  wood.userData.linden = true;
  const leafDepth = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    side: THREE.DoubleSide,
    map: blade,
    alphaTest: leaves.alphaTest,
  });
  for (const mat of [twigDepth, leafDepth]) {
    mat.customProgramCacheKey = () => 'linden-depth';
    mat.onBeforeCompile = wind;
  }
  for (const mat of [wood, leaves]) {
    const leaf = mat === leaves;
    mat.customProgramCacheKey = () => (leaf ? 'linden-blades' : 'linden-ridges');
    mat.onBeforeCompile = (shader) => {
      lampDirectPatch(shader, true);
      wind(shader);
      blend(shader);
      // The visible pass resolves the contour with coverage below.
      if (leaf) shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>', '');
      Object.assign(shader.uniforms, { uSeason: WEATHER, uMSAA: COVERAGE });
      shader.fragmentShader =
        'uniform vec4 uSeason; uniform float uMSAA;\n' +
        shader.fragmentShader
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
          ${
            leaf
              ? `
            float coverage = diffuseColor.a;
            float w = max(.08,.62*fwidth(coverage));
            if (coverage < (uMSAA>.5 ? .16 : .44)) discard;
            float edge = smoothstep(.47-w,.47+w,coverage);
            float gold = smoothstep(.5,1.1,diffuseColor.r/max(.01,diffuseColor.g));
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.g*vec3(2.03,.86+gold,.14),uSeason.z);
            diffuseColor.rgb *= vec3(1.+.38*uSeason.w,1.+.17*uSeason.w,1.)*(1.-.2*uSeason.y);
          `
              : `
            float grain = texture2D(normalMap,vNormalMapUv,-.37).a;
            float split = texture2D(normalMap,vNormalMapUv*vec2(2.86,2.1),-.74).a;
            float chips = texture2D(normalMap,vNormalMapUv.yx*vec2(7.8,3.8),-.64).a;
            diffuseColor.rgb *= mix(vec3(.47,.44,.38),vec3(1.47,1.46,1.56),grain*grain*1.53)
                * (.24+.36*grain+1.12*split) * (.37+1.32*chips) * (1.-.31*uSeason.y);
            float up = dot(viewMatrix[1].xyz,normalize(vNormal));
            diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.72,.79,.86),uSeason.x*smoothstep(.33,.9,up+.28*grain));
          `
          }`,
          )
          .replace(
            '#include <lights_fragment_end>',
            `#include <lights_fragment_end>
          #if NUM_DIR_LIGHTS > 0
            vec3 sun = directionalLights[0].color * RECIPROCAL_PI;
            float facing = dot(normal,directionalLights[0].direction);
            ${
              leaf
                ? `
              // Three evaluates directional light last. Its colour already
              // includes the shadow seen from this particular leaf.
              vec3 transmitted = directLight.color * RECIPROCAL_PI;
              float back = max(0.,-facing);
              vec3 halfV = normalize(directionalLights[0].direction + normalize(vViewPosition));
              float shine = pow(max(0.,dot(normal,halfV)),36.);
              reflectedLight.indirectDiffuse *= .83;
              reflectedLight.directDiffuse += diffuseColor.rgb * (
                  sun * (.11+.23*back) + transmitted * vec3(1.52,1.1,.51) * (.083+.89*back));
              reflectedLight.directDiffuse += transmitted * shine * vec3(.16,.18,.16);
            `
                : `
              reflectedLight.indirectDiffuse *= .64;
              reflectedLight.directDiffuse += sun * diffuseColor.rgb * (.024+.12*max(0.,facing));
            `
            }
          #endif`,
          )
          .replace(
            '#include <opaque_fragment>',
            '#include <opaque_fragment>' + (leaf ? '\n gl_FragColor.a = edge;' : ''),
          );
    };
  }
  return { wood, leaves, twigDepth, leafDepth, bark, blade };
}
