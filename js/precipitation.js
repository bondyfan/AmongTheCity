import * as THREE from 'three';
import { climate } from './climate.js';
import { COVER, COVER_GLSL } from './street-cover.js';

function particles(scene) {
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
    uniforms: { ...COVER, uTick: { value: 0 }, uLight: { value: 1 }, uRain: { value: 0 } },
    vertexShader: `
      ${COVER_GLSL}
      uniform float uTick, uRain;
      varying float opacityK;
      varying vec2 fall;
      void main() {
        vec3 vol = vec3(32., 17., 32.);
        float speed = mix(1.15 + position.z * 1.7, 12. + position.z * 6., uRain);
        vec3 drift = vec3(.83, -speed, .24) * uTick;
        drift.xz += (1. - uRain) * .46 * sin(uTick * vec2(.8, .91) + position.xz * 71.);
        vec3 p = mod(position * vol + drift - mod(cameraPosition, vol), vol) - vol * .5;
        vec4 v = viewMatrix * vec4(p, 0.);
        gl_Position = projectionMatrix * vec4(v.xyz, 1.);
        gl_PointSize = clamp((6. + 15. * position.x + 54. * uRain) / max(-v.z, .25), 1., 13.);
        opacityK = smoothstep(.7, 3., -v.z) * (1. - smoothstep(9., 16., length(p))) * (.32 + .55 * position.y);
        vec2 cover = streetCover(p.xz + cameraPosition.xz);
        if (p.y + cameraPosition.y < cover.x) gl_Position = vec4(2.,2.,2.,1.);
        vec3 down = mat3(viewMatrix) * vec3(.11, -1., .03);
        fall = normalize(vec2(down.x, -down.y) + .00001);
      }`,
    fragmentShader: `
      uniform float uLight, uRain;
      varying float opacityK;
      varying vec2 fall;
      void main() {
        vec2 p = gl_PointCoord - .5;
        p -= fall * dot(p, fall) * uRain * .86;
        float a = 1. - smoothstep(.03, .5 - .38 * uRain, length(p));
        gl_FragColor = vec4(vec3(.9,.95,1.) * uLight, opacityK * a * (1. - uRain * .48));
      }`,
  });
  const drops = new THREE.Points(geo, mat);
  drops.frustumCulled = false;
  drops.renderOrder = 40;
  drops.name = 'Srážky';
  scene.add(drops);
  return drops;
}

export function updatePrecipitation(scene, sky, low, covered) {
  const amount = climate.rain + climate.flakes;
  if (covered || amount < .01) {
    if (sky.drops) sky.drops.visible = false;
    return;
  }
  const drops = sky.drops ??= particles(scene);
  drops.visible = true;
  drops.geometry.setDrawRange(0, Math.round(amount * (low ? 3300 : 10500)));
  const u = drops.material.uniforms;
  u.uTick.value = sky.time;
  u.uLight.value = 1.25 - 1.14 * sky.nightK;
  u.uRain.value = climate.rain / amount;
}
