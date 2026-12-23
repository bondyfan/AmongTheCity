import * as THREE from 'three';
import { COVER_GLSL } from './street-cover.js';

// Irradiance in a fixed street grid, independent of resolution and view
// direction. Leave a margin inside the 240 m building cover. The source is
// light that actually reached the street, including moving headlight shadows.
const SIZE = 144, STEP = 1.5, SPAN = SIZE * STEP;
const SIGMA = 13 / STEP, RADIUS = Math.ceil(2.6 * SIGMA);
const falloff = -.5 * Math.LOG2E / (SIGMA * SIGMA);
let weight = 1;
for (let i = 1; i <= RADIUS; ++i) weight += 2 * 2 ** (falloff * i * i);

// Old Town's amber fill already owns the square. The avenue probes are
// selected only with sufficient daylight. Do not retain the last night map
// when lights are disabled or all emitters have left the streamed area.
export function bounceStrength(lamps, composite, snow) {
  if ((!lamps?.pools?.count && !lamps?.beams?.count) || composite.uniforms.uDaylight) return 0;
  return (1 - (composite.uniforms.uDusk?.value ?? 0)) * (.32 + .31 * snow);
}

const seed = /* glsl */`
  varying vec2 vUv;
  uniform vec4 uNightBounce, uLampMap, uLampShape;
  uniform vec3 uBeamMap;
  uniform sampler2D tLamp, tBeam;
  ${COVER_GLSL}

  vec4 groundLight(sampler2D map, vec3 area, vec2 p, float knee) {
    vec2 uv = (p - area.xy) * area.z + .5;
    // At the last lit texel linear filtering mixes the encoded road
    // elevation with zero (no light), moving the road down by metres.
    vec4 m = texelFetch(map, ivec2(uv * vec2(textureSize(map, 0))), 0);
    vec3 e = m.rgb / (1. + knee * max(m.r, max(m.g, m.b)));
    // Carry a first moment of height. Empty cells contribute no height.
    return vec4(e, (m.a - 32.) * dot(e, vec3(.25,.5,.25)));
  }
  void main() {
    vec2 p = (vUv - .5) / uNightBounce.z + uNightBounce.xy;
    // Negative red is a barrier. A dark open street is still transmissive.
    if (streetCover(p).x > -9999.) {
      gl_FragColor = vec4(-1.,0.,0.,0.);
      return;
    }
    gl_FragColor = groundLight(tLamp, uLampMap.xyz, p, uLampShape.x)
                 + groundLight(tBeam, uBeamMap, p, uLampShape.w);
  }`;

// A separable diffusion kernel. Stop each half at its first building and
// leave the missing energy absorbed (no renormalisation along the wall).
const spread = /* glsl */`
  uniform sampler2D tField;
  uniform ivec2 uAxis;
  vec4 gatherOpen(ivec2 p, ivec2 stepDir) {
    vec4 sum = vec4(0.);
    for (int i = 1; i <= ${RADIUS}; ++i) {
      p += stepDir;
      if (min(p.x,p.y) < 0 || max(p.x,p.y) >= ${SIZE}) break;
      vec4 v = texelFetch(tField, p, 0);
      if (v.r < 0.) break;
      sum += v * exp2(${falloff} * float(i*i));
    }
    return sum;
  }
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy);
    vec4 v = texelFetch(tField, p, 0);
    if (v.r < 0.) {
      gl_FragColor = uAxis.x == 1 ? v : vec4(0.);
      return;
    }
    gl_FragColor = (v + gatherOpen(p, uAxis) + gatherOpen(p, -uAxis)) * ${1/weight};
  }`;

export class NightBounce {
  constructor(post) {
    const target = () => new THREE.WebGLRenderTarget(SIZE, SIZE, {
      type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false,
    });
    this.rt = target();
    this.temp = target();
    const { vertexShader, uniforms } = post.compositeMat;
    const pass = (name, fragmentShader, uniforms) => new THREE.ShaderMaterial({
      name, vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false,
    });
    this.seed = pass('night-ground', seed, uniforms);
    this.spread = pass('night-spread', spread, {
      tField: { value: null }, uAxis: { value: new THREE.Vector2() },
    });
  }

  draw(post, eye, strength) {
    const u = this.seed.uniforms;
    u.uNightBounce.value.set(Math.round(eye.x / STEP) * STEP,
      Math.round(eye.z / STEP) * STEP, 1 / SPAN, strength);
    post._pass(this.seed, this.rt);
    const s = this.spread.uniforms;
    s.uAxis.value.set(1, 0);
    s.tField.value = this.rt.texture;
    post._pass(this.spread, this.temp);
    s.uAxis.value.set(0, 1);
    s.tField.value = this.temp.texture;
    post._pass(this.spread, this.rt);
    u.tNightBounce.value = this.rt.texture;
  }

  dispose() {
    this.rt.dispose();
    this.temp.dispose();
    this.seed.dispose();
    this.spread.dispose();
  }
}

// Use the original linear colour before adding any lamp light. Fade by
// height above the illuminated street, even when looking down from a roof.
export const NIGHT_BOUNCE_GLSL = /* glsl */`
  uniform sampler2D tNightBounce;
  uniform vec4 uNightBounce; // centre xz, inverse span, diffuse return
  vec3 nightBounceLight(vec3 c, vec3 p, vec3 dx, vec3 dy, vec3 direct) {
    vec3 ray = p - uCamPos;
    float d2 = dot(ray, ray);
    if (d2 > 10201. || uNightBounce.w <= 0.) return vec3(0.);
    if (uCabinBounds.w > 0.) {
      vec3 local = (uCabinLocal * vec4(p,1.)).xyz;
      if (inCabin(local) || (local.y > 0. && inCabin(local * vec3(.69,1.,1.)))) return vec3(0.);
    }
    vec3 n = cross(dx,dy);
    n *= inversesqrt(max(dot(n,n),1.e-24));
    if (dot(n,ray)>0.) n = -n;
    // Look out from the receiver so the facade sees its own side of the
    // street. Check the fine footprint before stepping out of the coarse cell.
    vec2 roof = streetCover(p.xz + n.xz * .65);
    if (roof.x > p.y && roof.y < p.y + .5) return vec3(0.);
    float reach = 4.;
    if (abs(n.y) < .9 && streetCover(p.xz + n.xz * 2.25).x > -9999.) reach = 1.;
    vec2 uv = (p.xz + n.xz * reach - uNightBounce.xy) * uNightBounce.z + .5;
    vec4 field = texture2D(tNightBounce, uv);
    float e = dot(field.rgb, vec3(.25,.5,.25));
    if (e < .0001) return vec3(0.);
    float h = p.y - uLampMap.w - field.a / e;
    float k = smoothstep(-3.,-.6,h) * (1. - smoothstep(2.,21.,h));
    k *= (1. - smoothstep(4900.,10201.,d2)) * uNightBounce.w;
    // Pale surfaces return less than a linear extrapolation. Lit windows,
    // signs and spot-lit surfaces already brighter than white get no fill.
    vec3 albedo = c / max(uLampAmb, vec3(.0001));
    k *= 1. - smoothstep(uLampShape.y, 2.6*uLampShape.y, dot(albedo,LUMA));
    albedo = clamp(albedo,0.,1.);
    albedo /= 1. + albedo;
    float face = mix(2.45, 1.02, max(n.y,0.));
    return albedo * field.rgb * (k * face / (1. + 13.*e + 45.*dot(direct,LUMA)));
  }`;
