import * as THREE from 'three';

// The HDR buffer uses alpha > 1 for wet paving. Reserve negative values
// for the local pistol and its hands. Carry the smooth normal's upward
// component along with the mask, avoiding a noisy depth derivative at 50 cm.
export function markPistol(shader, holding) {
  if (holding) {
    shader.uniforms.uHoldingPistol = holding;
    shader.fragmentShader = 'uniform bool uHoldingPistol;\n' + shader.fragmentShader;
  }
  shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
    #include <opaque_fragment>
    #ifndef TONE_MAPPING
      if (${holding ? 'uHoldingPistol' : 'true'}) {
        float up = dot(viewMatrix[1].xyz, normal);
        float face = smoothstep(-.4, 1., up);
        gl_FragColor.a = -1. - ${holding ? 'face' : '(.43 + .26 * face)'};
      }
    #endif
  `);
}

export const PISTOL_FOCUS_GLSL = /* glsl */`
  // Sample the street and headlights at the grip without inheriting the
  // wet road's specular lobe. The steel already reflects the environment.
  vec3 pistolLamp(vec3 c, vec3 world, float mask) {
    float hp, hb;
    vec4 pool = atcLampTap(tLamp, (world.xz-uLampMap.xy)*uLampMap.z+.5, world.y, uLampMap.w, hp);
    vec4 beam = atcLampTap(tBeam, (world.xz-uBeamMap.xy)*uBeamMap.z+.5, world.y, uLampMap.w, hb);
    beam.a *= 1. - smoothstep(.72, 2.35, hb);
    vec3 light = pool.rgb * pool.a + beam.rgb * beam.a;
    light /= 1. + max(light.r, max(light.g, light.b)) * uLampShape.x;
    vec3 alb = min(c / max(uLampAmb, vec3(.005)), vec3(1.));
    // At a multisample edge the mask is diluted by the road behind it.
    float face = mix(.085, .52, clamp(-mask - 1., 0., 1.)) + .61 * smoothstep(-1., 0., mask);
    return light * face * alb / (1. + alb * uLampSurf.y);
  }
  // Relative circle of confusion. The grip is closer than the front sight.
  float pistolCoC(float depth) {
    return clamp(.70 * (1. / max(depth, .1) - .58), 0., 1.);
  }
`;

const depthGLSL = /* glsl */`
  varying vec2 vUv;
  uniform sampler2D tLit;
  uniform sampler2D tDepth;
  uniform sampler2D tPlane;
  uniform vec2 uProjZ;
  uniform vec2 texel;
  float diopters(vec2 uv) {
    float d = texture2D(tDepth, uv).x;
    return max(0., (d * 2. - 1. + uProjZ.x) / uProjZ.y);
  }
`;

// One texel of history, kept on the GPU. Use a short horizontal median
// across the reticle to suppress rain and subpixel gaps. A rising slide
// must never become the new subject during recoil.
const meter = /* glsl */`
  ${depthGLSL}
  uniform float uHistory;
  void main() {
    vec2 uv = vec2(.5);
    vec2 dx = vec2(2. * texel.x, 0.);
    float previous = texture2D(tPlane, uv).r;
    bool blocked = textureLod(tLit, uv, 0.).a > 0.;
    if (blocked) uv.y += .035;
    float a = diopters(uv - dx), b = diopters(uv), c = diopters(uv + dx);
    float target = clamp(b, min(a,c), max(a,c));
    float plane = blocked && uHistory > 0. ? previous : mix(target, previous, uHistory);
    gl_FragColor = vec4(plane, target, 0., 1.);
  }
`;

// Resolve on the lit image so the lamp, the sight inlays and the silhouette
// defocus together. Alpha is zero everywhere outside the local view model.
const resolve = /* glsl */`
  ${depthGLSL}
  uniform float uPistolFocus;
  uniform float uRadius; // maximum foreground radius in pixels at 1080p
  void main() {
    vec4 centre = textureLod(tLit, vUv, 0.);
    float limit = uRadius * min(1.6, 1. / (1080. * texel.y));
    float aperture = uPistolFocus * limit;
    float plane = texture2D(tPlane, vec2(.5)).r;
    float delta = abs(diopters(vUv) - plane) / max(.056, plane);
    // Keep an entire face and torso sharp at the selected depth. Far
    // scenery and intervening objects fall out of focus on either side.
    float sceneRadius = smoothstep(.12, .95, delta) * limit * .5 * sqrt(uPistolFocus);
    // Let the near edge extend a few pixels over the background.
    float edge = textureLod(tLit, vUv, log2(max(1., aperture * .60))).a;
    float radius = aperture * (centre.a > 0. ? centre.a : min(1., 2. * edge));
    vec3 color = centre.rgb;
    if (sceneRadius > .25 && centre.a == 0.) {
      float level = log2(max(1., sceneRadius * .65));
      vec2 d = texel * sceneRadius * .36;
      color = textureLod(tLit, vUv + d, level).rgb + textureLod(tLit, vUv - d, level).rgb;
      d.x = -d.x;
      color += textureLod(tLit, vUv + d, level).rgb + textureLod(tLit, vUv - d, level).rgb;
      color *= .25;
    }
    if (radius > .25) {
      float lod = log2(max(1., radius * .34));
      vec3 sum = textureLod(tLit, vUv, lod).rgb * 2.;
      // Two concentric rings, with a filtered footprint between taps.
      vec2 dir = vec2(1., 0.);
      for (int i = 0; i < 8; ++i) {
        vec2 d = dir * texel * radius;
        sum += textureLod(tLit, vUv + d * .38, lod).rgb;
        sum += textureLod(tLit, vUv + d * .81, lod).rgb;
        dir = .70710678 * vec2(dir.x - dir.y, dir.x + dir.y);
      }
      float weight = smoothstep(0., .20, max(centre.a, edge));
      color = mix(color, sum / 18., weight);
    }
    gl_FragColor = vec4(color, 1.);
  }
`;

export class PistolLens {
  constructor(post) {
    const { vertexShader, uniforms } = post.compositeMat;
    const { texel, tDepth, uProjZ, uPistolFocus } = uniforms;
    const target = () => new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType, depthBuffer: false,
    });
    this.plane = target();
    this.next = target();
    this.lit = new THREE.WebGLRenderTarget(post.rtScene.width, post.rtScene.height, {
      depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
    });
    const shared = { texel, tDepth, uProjZ, tLit: { value: this.lit.texture } };
    const pass = (name, fragmentShader, params) => new THREE.ShaderMaterial({
      name, vertexShader, fragmentShader, depthTest: false, depthWrite: false,
      uniforms: { ...shared, ...params, tPlane: { value: null } },
    });
    this.meter = pass('pistol-meter', meter, { uHistory: { value: 0 } });
    this.resolve = pass('pistol-focus', resolve, { uPistolFocus, uRadius: { value: 12 } });
    this.reset();
  }

  reset() {
    this.ready = false;
  }

  render(post, composite, dt = 1 / 60) {
    this.lit.setSize(post.rtScene.width, post.rtScene.height);
    post._pass(composite, this.lit);
    this.meter.uniforms.tPlane.value = this.ready ? this.plane.texture : post._blank;
    this.meter.uniforms.uHistory.value = this.ready ? Math.exp(-19 * dt) : 0;
    post._pass(this.meter, this.next);
    [this.plane, this.next] = [this.next, this.plane];
    this.ready = true;
    this.resolve.uniforms.tPlane.value = this.plane.texture;
    post._pass(this.resolve, null);
  }

  dispose() {
    for (const resource of [this.plane, this.next, this.lit, this.meter, this.resolve]) resource.dispose();
  }
}
