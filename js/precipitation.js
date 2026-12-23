import * as THREE from 'three';
import { climate } from './climate.js';
import { COVER, COVER_GLSL } from './street-cover.js';

export const precipitationByScene = new WeakMap();

// Draw the same points once, over the lit surface. Their original depth
// test lives on the scene target, so compare against its resolved depth.
export function drawLitPrecipitation(renderer, drops, camera, depth) {
  const u = drops.material.uniforms, clear = renderer.autoClear;
  renderer.autoClear = false;
  u.uLate.value = true;
  u.uSceneDepth.value = depth;
  try { renderer.render(drops, camera); }
  finally {
    renderer.autoClear = clear;
    u.uLate.value = false;
    u.uSceneDepth.value = null;
  }
}

function particles(scene, pools) {
  const coords = new Float32Array(10500 * 3);
  let seed = 22;
  for (let i = 0; i < coords.length; i++) {
    seed = Math.imul(seed, 1664525) + 1013904223 | 0;
    coords[i] = (seed >>> 0) / 4294967296;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(coords, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: {
      ...COVER, uTick: { value: 0 }, uLight: { value: 1 }, uRain: { value: 0 },
      uVelocity: { value: new THREE.Vector2() }, uScale: { value: 1 },
      uLamp: { value: null }, uBeam: { value: null },
      uLate: { value: false }, uSceneDepth: { value: null },
      uPools: { value: new THREE.Vector4() }, uBeams: { value: new THREE.Vector3() },
    },
    vertexShader: `
      ${COVER_GLSL}
      uniform float uTick, uRain, uLight, uScale;
      uniform vec2 uVelocity;
      uniform sampler2D uLamp, uBeam;
      uniform vec4 uPools;
      uniform vec3 uBeams;
      varying float opacityK;
      varying vec3 fall, radiance;

      // The light maps already contain the colour, falloff, damaged bulbs
      // and roof occlusion. Their alpha measures road height at this point.
      vec3 scatter(sampler2D source, vec3 area, vec3 world, float top) {
        vec2 uv = (world.xz - area.xy) * area.z + .5;
        vec4 sampleK = texture2D(source, uv);
        float h = world.y - (sampleK.a - 32. + uPools.w);
        return sampleK.rgb * smoothstep(-.25, .15, h) * (1. - smoothstep(.5 * top, top, h));
      }
      void main() {
        vec3 vol = vec3(32., 17., 32.);
        float speed = mix(1.15 + position.z * 1.7, 12. + position.z * 6., uRain);
        vec3 drift = vec3(.83, -speed, .24) * uTick;
        drift.xz += (1. - uRain) * .46 * sin(uTick * vec2(.8, .91) + position.xz * 71.);
        vec3 p = mod(position * vol + drift - mod(cameraPosition, vol), vol) - vol * .5;
        vec4 v = viewMatrix * vec4(p, 0.);
        gl_Position = projectionMatrix * vec4(v.xyz, 1.);
        vec3 world = p + cameraPosition;
        float depth = max(-v.z, .25);
        opacityK = smoothstep(.9, 2.8, depth) * (1. - smoothstep(9., 16., length(p))) * (.32 + .55 * position.y);
        if (opacityK <= 0. || world.y < streetCover(world.xz).x) {
          gl_Position = vec4(2.,2.,2.,1.);
          gl_PointSize = 1.;
          return;
        }
        radiance = vec3(.82,.90,1.) * uLight;
        if (uPools.z > 0.) {
          vec3 street = scatter(uLamp, uPools.xyz, world, 9.);
          vec3 beams = scatter(uBeam, uBeams, world, 2.8);
          radiance += min(vec3(1.6), 1.65 * street + 3.2 * beams);
        }
        // Project velocity relative to the moving car. In a straight run
        // the snow rushes out to the sides, even looking through a mirror.
        vec3 vel = mat3(viewMatrix) * vec3(.83 - uVelocity.x, -speed, .24 - uVelocity.y);
        vec2 path = (vel.xy + v.xy * (vel.z / depth)) * vec2(1., -1.);
        float stretch = mix(min(.66, length(path) * .028), .76, uRain);
        fall = vec3(path / max(length(path), .001), stretch);
        float size = mix(7. + 19. * position.x * position.x, 19., uRain);
        gl_PointSize = clamp(uScale * size / (depth * (1. - stretch)), 1.3, 26.);
        opacityK *= 1. - .58 * stretch;
      }`,
    fragmentShader: `
      uniform bool uLate;
      uniform sampler2D uSceneDepth;
      varying float opacityK;
      varying vec3 fall, radiance;
      void main() {
        if (uLate && gl_FragCoord.z > texelFetch(uSceneDepth, ivec2(gl_FragCoord.xy), 0).r) discard;
        vec2 p = gl_PointCoord - .5;
        p -= fall.xy * dot(p, fall.xy) * fall.z;
        float a = 1. - smoothstep(.065, .5, length(p) / (1. - fall.z));
        gl_FragColor = vec4(radiance, opacityK * a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const drops = new THREE.Points(geo, mat);
  drops.frustumCulled = false;
  drops.renderOrder = 40;
  drops.name = 'Srážky';
  // Both render paths bake after the simulation step. Read the current
  // textures here, including when a quality switch replaces the targets.
  drops.onBeforeRender = renderer => {
    const u = mat.uniforms;
    const map = pools?.map?.out;
    u.uScale.value = Math.max(.65, (renderer.getRenderTarget()?.height ?? renderer.domElement.height) / 850);
    if (map && pools._on > .002 && (pools.count || pools.beams.count)) {
      u.uLamp.value = map.tex;
      u.uBeam.value = map.beamTex;
      u.uPools.value.set(map.cx, map.cz, 1 / map.size, map.baseY);
      u.uBeams.value.set(map.bx, map.bz, 1 / map.beamSize);
    } else {
      u.uPools.value.z = 0;
      u.uLamp.value = u.uBeam.value = null;
    }
  };
  scene.add(drops);
  precipitationByScene.set(scene, drops);
  return drops;
}

export function updatePrecipitation(scene, sky, low, covered, pools, car) {
  const amount = climate.rain + climate.flakes;
  if (covered || amount < .01) {
    if (sky.drops) sky.drops.visible = false;
    return;
  }
  const drops = sky.drops ??= particles(scene, pools);
  drops.visible = true;
  drops.geometry.setDrawRange(0, Math.round(amount * (low ? 3300 : 10500)));
  const u = drops.material.uniforms;
  u.uTick.value = sky.time;
  u.uLight.value = .012 + 1.18 * (1 - sky.nightK);
  u.uRain.value = climate.rain / amount;
  const speed = car?.speed ?? 0, lateral = car?._lat ?? 0;
  const sin = Math.sin(car?.heading ?? 0), cos = Math.cos(car?.heading ?? 0);
  u.uVelocity.value.set(lateral * cos - speed * sin, -lateral * sin - speed * cos);
}
