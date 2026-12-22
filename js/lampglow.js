// Shared glow for lamps. The post path adds light in linear space and
// the direct path adds it to the tone-mapped canvas. Fog attenuates both.
import * as THREE from 'three';
import { climate } from './climate.js';

export function glowMaterial({ range, size, floorPx = 1.1, defines }) {
  return new THREE.ShaderMaterial({
    vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG, defines,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uOn: { value: 0 }, uDirect: { value: 0 }, uLevel: { value: 1 }, uNear: { value: 0 },
      uFloorPx: { value: floorPx }, uGive: { value: 1 }, uFlare: { value: 1 },
      uScatter: { get value() { return Math.min(1, climate.flakes + .82 * climate.fog + .22 * climate.rain); } },
      uRange: { value: range }, uPx: { value: 0.001 }, uSize: { value: size } },
    fog: true, transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.AdditiveBlending,
  });
}

const GLOW_VERT = /* glsl */`
  uniform float uRange;
  uniform float uPx;        // world metres per pixel at one metre of depth
  uniform float uSize;      // the glow's real radius, m
  uniform float uNear;      // farlights.js only: nothing nearer than this (0 = off)
  uniform float uFloorPx;   // the quad's least radius, px
  uniform float uGive;      // 1: what the floor adds in area it gives back in brightness
  #ifdef STREET_LENS
    varying float vResolved;
    varying vec2 vScatter;
    uniform float uScatter, uFlare;
  #endif
  #ifdef ATC_GROUND
    // js/airport-lights.js: lamps a few decimetres over a runway, seen from
    // kilometres away and at a grazing angle (see there)
    uniform float uVista;   // past this depth a light is drawn at it, the same size on screen
    uniform float uLift;    // the quad's centre stands this share of its radius above the lamp
    uniform float uFogK;    // a lamp is seen through this share of the haze in front of it
    uniform float uFall;    // brightness 1 / (1 + (depth * uFall)^2)
  #endif
  varying vec2 vP;
  varying vec3 vCol;
  varying float vK;
  #include <fog_pars_vertex>
  void main() {
    vP = position.xy;
    vCol = instanceColor;
    vec4 mvPosition = viewMatrix * modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    float depth = max(0.1, -mvPosition.z);
    // never smaller than about two pixels across, so a far lamp stays a point
    // of light instead of flickering in and out between samples; what it
    // gains in area it gives back in brightness. (js/mwretro.js asks for a
    // wider floor and no give-back: a delineator in the beams is a point that
    // keeps its brightness to the beam's end, see there.)
    float radius = uSize, rangeD = depth;
    #ifdef BIKE_LENS
      // The lamp's local +Z faces out of the lens. Steering moves the
      // headlamp with the fork, while the tail stays on the frame.
      vec3 axis = mat3(modelViewMatrix) * instanceMatrix[2].xyz;
      radius *= length(axis);
      rangeD = max(length(mvPosition.xyz), 0.001);
      float facing = dot(normalize(axis), -mvPosition.xyz / rangeD);
      vCol *= smoothstep(0.0, 0.85, facing);
    #endif
    float size = max(radius, depth * uPx * uFloorPx);
    #ifdef STREET_LENS
      float pixel = max(depth * uPx, 0.000001);
      size = min(size, 14.0 * pixel);
      vResolved = smoothstep(2.0, 7.0, size / pixel);
    #endif
    float fade = 1.0 - smoothstep(uRange * 0.80, uRange, rangeD);
    if (uNear > 0.0) fade *= smoothstep(uNear * 0.80, uNear, depth);
    vK = fade * mix(1.0, min(1.0, (radius * radius) / (size * size) * 3.0), uGive);
    #ifdef STREET_LENS
      // Extend the same depth-tested quad only for nearby lights in a
      // shower. Preserve the angular size and energy of its central lens.
      float mist = uScatter * uFlare * vResolved * (1. - smoothstep(55., 125., depth));
      float spread = 1. + min(6., 86. * pixel / size) * mist;
      vScatter = vec2(spread, mist);
      size *= spread;
    #endif
    #ifdef ATC_GROUND
      // A lamp on the ground seen from far off is a quad many metres across
      // whose lower half is under the paving in front of it, so it is drawn
      // standing on the lamp instead of centred on it (a pixel's shift from a
      // kilometre); one beyond the far plane is drawn at uVista, scaled with it.
      vec3 trueMv = mvPosition.xyz;
      vK /= 1.0 + depth * depth * uFall * uFall;
      mvPosition.y += size * uLift;
      if (depth > uVista) { float q = uVista / depth; mvPosition.xyz *= q; size *= q; }
    #endif
    mvPosition.xy += position.xy * size;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
    #ifdef ATC_GROUND
      #ifdef USE_FOG
        // the haze where the lamp really is, thinned: a bright point carries
        // through air that hides a building. Not the wall: it hides the
        // streamed edge, it is not weather, and from 9 km out on final the
        // whole airport stands behind it.
        vFogDepth = 0.0;
        vAtcRay = (vec4(trueMv * uFogK, 0.0) * viewMatrix).xyz;
      #endif
    #endif
  }`;
const GLOW_FRAG = /* glsl */`
  uniform float uOn;
  uniform float uLevel;
  uniform float uDirect;
  #ifdef STREET_LENS
    uniform float uFlare;
    varying float vResolved;
    varying vec2 vScatter;
  #endif
  varying vec2 vP;
  varying vec3 vCol;
  varying float vK;
  #include <fog_pars_fragment>
  void main() {
    float r = length(vP);
    float edge = 1.0 - smoothstep(0.62, 1.0, r);
    #ifdef STREET_LENS
      // Keep an unresolved lamp visible. As the head resolves, its lens
      // glint has a tight core and a faint horizontal diffraction tail.
      vec2 lens = vP * vScatter.x;
      float core = exp2(-mix(9.0, 50.0, vResolved) * dot(lens, lens));
      float ray = exp2(-6.0 * abs(lens.x) - 40.0 * abs(lens.y));
      float g = core + vResolved * uFlare * (0.36 * ray + 0.055 * exp2(-6.0*dot(lens,lens)));
      // A soft halo and faint horizontal streak through the wet air.
      g += vScatter.y * (.085 * exp2(-6.5*r*r) + .11 * exp2(-4.2*abs(vP.x) - 80.*abs(vP.y)));
      g *= edge;
    #else
      float g = exp(-r * r * 5.5) * edge;
    #endif
    float clear = 1.0;
    #ifdef USE_FOG
      clear = clamp(1.0 - atcFogAmount(), 0.0, 1.0);
    #endif
    gl_FragColor = vec4(vCol * (g * vK * uOn * uLevel * clear), 1.0);
    // Straight to the canvas the glow needs the tone curve and the sRGB
    // encode like anything else. NOT via the tonemapping chunk: heightfog.js
    // puts the fog mix in there, and fog mixed into an additive sprite is a
    // fog-coloured square. Into the post target both of these are no-ops.
    #ifdef TONE_MAPPING
      gl_FragColor.rgb = toneMapping(gl_FragColor.rgb);
    #endif
    gl_FragColor = linearToOutputTexel(gl_FragColor);
    // added in the encoded space a glow reads stronger than added in light
    if (uDirect > 0.5) gl_FragColor.rgb *= 0.7;
  }`;
