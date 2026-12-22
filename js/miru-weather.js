import * as THREE from 'three';
import { climate } from './climate.js';
import { onMiru } from './miru.js';

// Fixed ring in world space. A stationary character never stamps the ground,
// and teleports clear it. A shoe is made up of heel and rounded forefoot.
const MAX = 16;
const prints = Array.from({ length: MAX }, () => new THREE.Vector4());
let next = 0,
  prevX = NaN,
  prevZ = NaN;
const steps = new THREE.Vector4(0, 0, 0, 0);
export const trackUniforms = { uTracks: { value: prints }, uStep: { value: steps } };
export const TRACKS = /* glsl */ `
  uniform vec4 uTracks[${MAX}];
  uniform vec4 uStep;
  float bootPrint(vec2 p) {
    if (uStep.z<.5 || distance(p,uStep.xy)>14.) return 0.;
    float stamp=0.;
    for (int i=0;i<${MAX};i++) {
      if(float(i)>=uStep.z) break;
      vec2 d=p-uTracks[i].xy, dir=uTracks[i].zw;
      vec2 q=vec2(dot(d,dir),dot(d,vec2(dir.y,-dir.x)));
      float toe=length((q-vec2(.052,0.))*vec2(10.3,17.5));
      float heel=length((q+vec2(.097,0.))*vec2(19.,22.));
      stamp=max(stamp, 1.-smoothstep(.76,1.27,min(toe,heel)));
    }
    return stamp;
  }
`;

export function trackSteps(p, enabled, time) {
  const { x, z } = p.pos;
  steps.set(x, z, steps.z, time);
  if (!enabled || climate.snow < 0.05 || !onMiru(x, z)) {
    prevX = NaN;
    steps.z = next = 0;
    return;
  }
  const dx = x - prevX,
    dz = z - prevZ,
    d = Math.hypot(dx, dz);
  if (!Number.isFinite(d) || d > 3 || !p.grounded) {
    if (d > 3) steps.z = next = 0;
    prevX = x;
    prevZ = z;
    return;
  }
  if (d < 0.6) return;
  const offset = (next % 2 ? 0.099 : -0.099) / d;
  prints[next].set(x + dz * offset, z - dx * offset, dx / d, dz / d);
  next = (next + 1) % MAX;
  steps.z = Math.min(MAX, steps.z + 1);
  prevX = x;
  prevZ = z;
}

// One point batch for cold-weather exhaust near the player. Positions
// are renewed every tick instead of leaving trails behind a respawned car.
function makeSpray(scene) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(144 * 3), 3));
  g.setAttribute('mist', new THREE.BufferAttribute(new Float32Array(144 * 2), 2));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uDay: { value: 1 } },
    vertexShader: `
      attribute vec2 mist;
      varying float opacityK;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        gl_PointSize=clamp(mist.x/max(.1,-p.z),1.,37.);
        opacityK=mist.y*smoothstep(.8,2.,-p.z);
      }`,
    fragmentShader: `
      uniform float uDay;
      varying float opacityK;
      void main(){
        float fade=1.-smoothstep(.03,.5,length(gl_PointCoord-.5));
        gl_FragColor=vec4(vec3(.81,.85,.89)*uDay,fade*opacityK);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(g, mat);
  points.frustumCulled = false;
  scene.add(points);
  return points;
}

export function updateMist(scene, sky, eye, cars, own, enabled) {
  if (!enabled || !onMiru(eye.x, eye.z, 19) || climate.snow <= .3) {
    if (sky.spray) sky.spray.visible = false;
    return;
  }
  const batch = (sky.spray ??= makeSpray(scene));
  const g = batch.geometry,
    { position, mist } = g.attributes;
  batch.material.uniforms.uDay.value = 1 - 0.91 * sky.nightK;
  let n = 0;
  function emit(car) {
    if (
      !car ||
      !Number.isFinite(car.heading) ||
      car.gone ||
      car.ev ||
      !Number.isFinite(car.y) ||
      Math.abs(eye.x - car.x) + Math.abs(eye.z - car.z) > 31
    )
      return;
    const sx = Math.sin(car.heading),
      sz = Math.cos(car.heading);
    for (let i = 0; i < 18 && n < position.count; i++) {
      const a = (sky.time * 1.42 + i * 0.38197) % 1;
      const side = 0.52;
      const back = 2.16 + a * .72;
      position.setXYZ(
        n,
        car.x + sx * back + sz * side + 0.14 * a,
        car.y + 0.14 + a * .64,
        car.z + sz * back - sx * side + 0.09 * Math.sin(i * 81) * a,
      );
      mist.setXY(n++, 48 + 169 * a, 0.085 * (1 - a) * climate.snow);
    }
  }
  emit(own);
  for (const car of cars || []) if (n < position.count && car !== own) emit(car);
  batch.visible = n > 0;
  if (n) {
    g.setDrawRange(0, n);
    position.needsUpdate = mist.needsUpdate = true;
  }
}
