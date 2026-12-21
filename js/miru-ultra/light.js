import * as THREE from 'three';
import { focusStreetShadow } from '../sky.js';
import { compositeFragment, streetLighting } from '../postfx.js';
import { fieldGLSL, makePalette, probeFragment } from './light-map.js';

// Resolve in the linear scene buffer, before contact occlusion, lamps,
// reflections and tone mapping. Both moving people and static meshes sample
// the same light field, irrespective of how their materials were made.
const bounce = /* glsl */`
  #define STREET_BOUNCE
  ${fieldGLSL}
  uniform sampler2D uBounce;
  uniform vec4 uDaylight; // local daylight, direct fraction, foliage, wetness
  uniform vec3 uCrownMap;
  uniform sampler2D uCrowns;
  uniform vec2 uShadowSize;

  vec3 adjacent(vec2 offset) {
    vec2 uv = vUv + texel * offset;
    float z = texture2D(tDepth, uv).x;
    vec4 v = uInvProj * vec4(uv * 2. - 1., z * 2. - 1., 1.);
    return (uCamWorld * vec4(v.xyz / v.w, 1.)).xyz;
  }

  // The solar disc subtends about .0093 radians. Broaden the transition
  // from a high roof or a crown, while a shoe stays in contact with stone.
  // Distances come from the same orthographic depth pass as the casters.
  float penumbra(vec3 sc, float lit) {
    float reach = .057 / uShadowSize.x;
    vec2 d = vec2(.92388, .38268);
    float blocker = 0., visibility = 0.;
    for (int i = 0; i < 8; ++i) {
      d = mat2(.707107, .707107, -.707107, .707107) * d;
      float r = reach * (.47 + .53 * mod(float(i), 2.));
      float dz = (sc.z - atcShadowDepth(sc.xy + d * r)) * uShadowSize.y;
      blocker = max(blocker, dz);
      visibility += 1. - smoothstep(.16, .3, dz);
    }
    return (visibility * .125 - lit) * smoothstep(2., 10., blocker);
  }

  float streetBounce(inout vec3 c, vec3 p, vec3 dx, vec3 dy) {
    vec3 ray = p - uCamPos;
    float dist = length(ray);
    vec3 sc = (uSunShadowMat * vec4(p, 1.)).xyz;
    float edge = length(sc.xy - .5);
    // Continue the shadow of the buildings past the fine map. The cover
    // field follows the streamed blocks independently of the view angle.
    if (edge > .43 && dist < 106. && p.y < uTownOrigin.y + 3.) {
      float block = 0.;
      for (int i = 1; i <= 8; ++i) {
        float t = float(i) * (1. + .45 * float(i));
        vec3 q = p + t * uSunDir;
        vec2 roof = streetCover(q.xz);
        block = max(block, smoothstep(-1., 1., roof.x - q.y) * smoothstep(-.4,.4,q.y - roof.y));
      }
      float farK = smoothstep(.43, .5, edge) * (1. - smoothstep(75., 106., dist))
        * (1. - smoothstep(1., 3., p.y - uTownOrigin.y));
      c *= 1. - vec3(.71,.67,.58) * (block * farK * uDaylight.x * uDaylight.y);
    }
    float k = uDaylight.x * (1. - smoothstep(44., 61., dist));
    if (k < .001) return 0.;
    float h = p.y - groundLevel(townUV(p.xz));
    k *= smoothstep(-1.3, -.35, h) * (1. - smoothstep(12., 23., h));
    if (k < .001) return 0.;

    // At a silhouette a derivative may jump across the whole street.
    // Use the short side to keep a sunlit arm from borrowing the normal
    // (and too much reflected light) of a wall behind it.
    float limit = .009 * max(.5, dist);
    if (length(dx) > limit) {
      vec3 a = adjacent(vec2(1.,0.)) - p, b = p - adjacent(vec2(-1.,0.));
      dx = length(a) < length(b) ? a : b;
    }
    if (length(dy) > limit) {
      vec3 a = adjacent(vec2(0.,1.)) - p, b = p - adjacent(vec2(0.,-1.));
      dy = length(a) < length(b) ? a : b;
    }
    vec3 n = cross(dx, dy);
    n /= max(length(n), 1.e-10);
    if (dot(n, ray) > 0.) n = -n;
    float jump = max(length(dx), length(dy)) / max(.5, dist);
    float unreliable = smoothstep(.015, .05, jump);
    float level = smoothstep(.57, .97, n.y);
    float vertical = 1. - smoothstep(.21, .94, abs(n.y));

    // Sample out from the receiver so the foot of a wall sees the paving
    // in front of it. Higher floors see more distant sunlit stone.
    vec2 uv = (p.xz - uPatch.xy) * uPatch.z + .5;
    vec2 outDir = n.xz * (1.55 + clamp(h, 0., 8.) * .57) * uPatch.z;
    vec4 nearLight = texture2D(uBounce, uv + outDir);
    vec4 farLight = texture2D(uBounce, uv + outDir * 2.2);
    vec4 probe = mix(nearLight, farLight, .45 * vertical);
    float crown = 0.;
    if (uCrownMap.z > 0.) {
      vec2 tc = (p.xz - uCrownMap.xy) * uCrownMap.z + .5;
      crown = smoothstep(.005,.48,1. - texture2D(uCrowns, tc).r) *
        (1. - smoothstep(4., 7., h)) * uDaylight.z;
    }

    // Estimate the diffuse part from irradiance in the original pass.
    // The compressed response protects bright windows, metal and paint.
    float sun = uDaylight.y;
    float ndl = max(dot(n, uSunDir), 0.);
    float lit = ndl > .025 ? atcSunLit(p, n) : 1.;
    float direct = ndl * sun * lit;
    float shade = 1. / (1. + 4.2 * direct);
    float lum = dot(c, LUMA);
    float diffuse = 1. / (1. + 4.2 * lum * lum + .54 * lum);
    float stone = (.19 + .81 * probe.a) * (1. - .55 * uDaylight.w);
    vec3 fromGround = vec3(1.,.875,.78) * stone *
      (.09 + .99 * vertical + .47 * max(-n.y, 0.));
    vec3 fromWalls = probe.rgb * vec3(1.57,1.48,1.41);
    vec3 sky = vec3(.55, .61, .745) * (.78 + .22 * level);
    vec3 leaves = vec3(.16, .24, .085) * crown;
    vec3 fill = (fromWalls + fromGround + sky + leaves) * shade;
    vec3 key = vec3(.25,.195,.16) * (1. - shade);
    vec3 gain = mix(fill + key, vec3(.49,.46,.43), unreliable);
    // Sunlit curved surfaces need only a little diffuse fill. The straight
    // return from open pavement matters most on walls facing away from it.
    gain *= 1. - .32 * smoothstep(.08,.38,lum) * vertical;
    // Keep skylight on the floor, but partition the bounce that foliage
    // intercepts. Otherwise the trunk and the lit tips look equally bright.
    gain *= 1. - .61 * smoothstep(.05,.81,crown) * smoothstep(.08,.85,h);
    gain *= 1. - level * smoothstep(.25,.7,direct) * vec3(.34,.48,.56);
    if (ndl > .4 && edge < .425 && dist < 24.) {
      float soft = penumbra(sc, lit) * smoothstep(.4,.7,ndl) * (1. - smoothstep(16.,24.,dist));
      gain += soft * sun * (.52 + 1.65 * shade) * vec3(1.,.91,.76);
    }
    c += c * gain * (k * diffuse);
    return k * (1. - .62 * crown);
  }
`;

const SPAN = 144;

export function createLayer(ctx, { focusShadows = true, bounceStrength = 1 } = {}) {
  const { world, scene, sky, camera } = ctx;
  const palette = makePalette(world);
  const target = new THREE.WebGLRenderTarget(SPAN, SPAN, { depthBuffer: false });
  const uniforms = {
    ...palette.uniforms,
    uPatch: { value: new THREE.Vector3() },
    uBounce: { value: target.texture },
    uCrowns: { value: null },
    uCrownMap: { value: new THREE.Vector3() },
    uDaylight: { value: new THREE.Vector4() },
    tSunShadow: { value: null },
    uSunShadowMat: { value: sky.sun.shadow.matrix },
    uSunDir: { value: new THREE.Vector3() },
    uSunShadowK: { value: new THREE.Vector3() },
    uShadowSize: { value: new THREE.Vector2() },
  };
  let probes, composite;
  const layer = {
    update({ weight, climate }) {
      const sun = sky.sunDir;
      const day = (1 - sky.nightK) * THREE.MathUtils.smoothstep(sun.y, -.04, .31);
      const clear = 1 - climate.cloud;
      uniforms.uDaylight.value.set(bounceStrength * weight * day * (.37 + .63 * clear) * (1 - .52 * climate.snow),
        clear, climate.bare ? 0 : 1 - climate.autumn * .55, climate.wet);
      focusStreetShadow(sky, camera, focusShadows ? weight * day * THREE.MathUtils.smoothstep(clear, .08, .68) : 0);
    },
    prepare(post, canopy) {
      const { sun } = sky;
      const sh = sun.shadow;
      if (palette.dirty || !sh.map || !sun.castShadow || !uniforms.uTownOrigin.value.w ||
          uniforms.uDaylight.value.x < .001) return;
      if (!probes) {
        const vertexShader = post.compositeMat.vertexShader;
        probes = new THREE.ShaderMaterial({
          name: 'street-probes', vertexShader, fragmentShader: probeFragment, uniforms,
          depthTest: false, depthWrite: false,
        });
        composite = new THREE.ShaderMaterial({
          name: 'street-composite', vertexShader, fragmentShader: compositeFragment(bounce),
          uniforms: { ...post.compositeMat.uniforms, ...uniforms },
          depthTest: false, depthWrite: false,
        });
      }
      const { x, z } = camera.position;
      uniforms.uPatch.value.set(Math.round(x / 8) * 8, Math.round(z / 8) * 8, 1 / SPAN);
      uniforms.tSunShadow.value = sh.map.texture;
      uniforms.uSunDir.value.subVectors(sun.position, sun.target.position).normalize();
      uniforms.uSunShadowK.value.set(1, sh.normalBias, 1 / sh.mapSize.x);
      uniforms.uShadowSize.value.set(sh.camera.right * 2, sh.camera.far - sh.camera.near);
      uniforms.uCrowns.value = canopy?.densTex ?? null;
      uniforms.uCrownMap.value.set(canopy?.cx ?? 0, canopy?.cz ?? 0, canopy ? 1 / canopy.size : 0);
      post._pass(probes, target);
      return composite;
    },
    dispose() {
      if (streetLighting.get(scene) === layer) {
        streetLighting.delete(scene);
        focusStreetShadow(sky, camera, 0);
      }
      palette.dispose();
      target.dispose();
      probes?.dispose();
      composite?.dispose();
    },
  };
  streetLighting.set(scene, layer);
  return layer;
}
