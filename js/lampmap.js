import { HEADLIGHT_U, HEADLIGHT_GLSL } from './headlight-shadow.js';
import { CABIN_VOLUME } from './cabin-light.js';
import { COVER, COVER_GLSL } from './street-cover.js';
// ---- lampmap.js: street light as a map of the ground, not as paint on it ----
// The first two versions of the lamp pools were quads lying on the road, blended
// over the frame. A quad cannot follow a kerb, so it floated 17 cm up to clear
// the pavements and painted every tyre and shoe under that height orange. It
// knew nothing of the surface below it, so tarmac, paint and paving all took
// the same cream and a junction under six lamps was a flat sheet. And it lit
// the ground and nothing else: a man under a lamp was a black figure on a
// bright floor.
//
// All three come from the same mistake, treating light as a decal. So the
// light is now DATA. Once a frame every pool and every headlight fan is drawn,
// from straight above, into one small float texture centred on the camera:
// how much lamp light arrives at each square metre of the town, summed the way
// light sums. The composite pass (postfx.js) already rebuilds each pixel's
// world position from the depth buffer for the tree shade; it now also looks
// that position up in this map and LIGHTS the pixel:
//
//     colour += albedo × lamp light,   albedo ≈ colour / ambient
//
// The frame at night is albedo × (moon + sky), and sky.js knows that ambient
// exactly, so dividing it back out recovers the surface. What falls out:
//   * tarmac stays tarmac and paint stays paint under a lamp, cracks and all,
//     because the light multiplies the real surface instead of covering it
//   * nothing floats, nothing is painted: the light lands on whatever is there
//   * a walker, a car, a tree trunk, a shop front standing in the pool are lit
//     exactly as the road under them is, up to the height of the lamp head
//   * a contact shadow or a creased corner stays dark under a lamp, since the
//     recovered albedo carries that shade with it
// It costs two small draw calls into a 1024 texture and one texture read per
// pixel in a pass that was running anyway. No light is added to any material,
// so nothing recompiles and the cost does not grow with the number of lamps.
//
// The local cover field blocks through-wall light. The driven car also
// projects moving silhouettes from each headlight (headlight-shadow.js).
//
// TWO MAPS. Lamp pools and headlight fans used to share one texture, and the
// shoulder that keeps six pools from going to milk was applied to their SUM: a
// fan on a lit road was the last third of an already bent curve and could not
// be seen. The fans now have a map of their own (smaller, and finer: fans only
// exist near the camera), and each kind of light is bent by itself, so a car's
// beam is a patch of whiter light on a sodium street as it is in a real one.
//
// WITHOUT THE COMPOSITE (post off, the low preset) lightpools.js still draws
// the quads over the ground, as before. But the same two maps are baked there
// too, and the things that STAND on the ground (people, cars, trees) read them
// in their own materials through the shared uniforms below (lampDirectPatch):
// a walker under a lamp is lit on the low preset as well. On the post path
// those materials are told to add nothing, the composite does it.

import * as THREE from 'three';
import { BEAM_T1, BEAM_T2 } from './poolspot.js';

// A fan follows its road (js/poolspot.js beamLie): `b` is how far the road
// stands over the fan's chord at its two inner nodes, and the strip runs
// straight from node to node. z is the strip's own coordinate along the fan,
// +1 at the bumper and -1 at the far end. Shared by the map pass here and the
// strip in lightpools.js, so the two paths lay the same fan.
const _f = (v) => v.toFixed(6);
export const BEND_GLSL = /* glsl */`
  float beamBend(vec2 b, float z) {
    float t = 0.5 - 0.5 * z;
    if (t < ${_f(BEAM_T1)}) return b.x * t / ${_f(BEAM_T1)};
    if (t < ${_f(BEAM_T2)}) return mix(b.x, b.y, (t - ${_f(BEAM_T1)}) / ${_f(BEAM_T2 - BEAM_T1)});
    return b.y * (1.0 - t) / ${_f(1 - BEAM_T2)};
  }`;

// The two footprints, shared by the map pass here and the quads in
// lightpools.js so the two paths light the same ground. `p` is the quad's own
// coordinate, -1..1 on both axes.
export const SHAPES_GLSL = /* glsl */`
  // a point source 7 m up over a plane: h^3 / (h^2 + r^2)^1.5, with r measured
  // in units of the pool's own half-length; then a window so the quad's edge is
  // exactly zero and can never show as a square
  float poolShape(vec2 p) {
    float r2 = dot(p, p);
    return (1.0 - smoothstep(0.50, 1.0, sqrt(r2))) / pow(1.0 + r2 * 3.4, 1.5);
  }
  // Dipped beams overlap in the distance. A broad, soft verge falls away
  // faster than the two cores. Keep the centre bright beyond the bonnet.
  float beamShape(vec2 p) {
    float t = .5-.5*p.y;
    float w = p.x/(.25+.75*t);
    // Sum two smooth lobes. Picking the nearer lamp with abs(x) cut a
    // crease down the centre which crawled as it passed between texels.
    vec2 core = (p.x+vec2(-.083,.083))/(.125+.56*t);
    vec2 pair = exp2(-2.9*core*core);
    float spread = .66*exp2(-2.2*w*w)+.17*(pair.x+pair.y);
    // Round the foot and let it rise from zero before the first bright row.
    float foot = t-.16*p.x*p.x*(1.-t);
    return spread*smoothstep(0.,.095,foot)*(1.-smoothstep(.19,1.,t))
      *(1.-smoothstep(.78,1.,abs(p.x)));
  }`;

// Both the direct strips and the baked maps trace from the source towards
// the receiving point. A strip runs from +1 at the bumper to -1 at its tip.
export const SOURCE_VERTEX = /* glsl */`
  varying vec3 vSurface, vSource;
  #ifdef ATC_BEAM
    attribute vec2 aDrive;
    varying vec2 vDrive;
  #else
    attribute vec3 aHead;
  #endif
  void lightRay(vec3 p) {
    vSurface = p;
    #ifdef ATC_BEAM
      vSource = (instanceMatrix * vec4(0.,0.,1.,1.)).xyz + vec3(0.,.60,0.);
      vDrive = aDrive;
    #else
      vSource = aHead;
    #endif
  }`;

export const OCCLUSION_GLSL = /* glsl */`
  ${COVER_GLSL}
  varying vec3 vSurface, vSource;
  #ifdef ATC_BEAM
    ${HEADLIGHT_GLSL}
    varying vec2 vDrive;
    uniform float atcLampOffset;
    #ifndef ATC_LIFTED_STRIP
      uniform float uBeamTexel;
    #endif
    float beamVisibility(float x, float z, int slot) {
      #ifdef ATC_LIFTED_STRIP
        return atcVisible(x,z,slot);
      #else
        // Integrate visibility across the footprint, never the depths.
        // A thin pole can cover part of a texel even when its centre misses.
        float r = .25*uBeamTexel;
        return .5*(atcVisible(x-r,z,slot)+atcVisible(x+r,z,slot));
      #endif
    }
  #endif
  float visibilityAtGround() {
    #ifdef ATC_BEAM
      // The local profile includes buildings. Avoid the coarser roof test
      // for this fan, especially on slopes and roads under bridges.
      if (vDrive.x+vDrive.y>0.) {
        vec2 p = atcLightPlane(vSurface.xz);
        #ifdef ATC_LIFTED_STRIP
          // On low the strip clears kerbs. Follow the eye ray down to
          // the road before querying a shadow, or feet get a bright band.
          float lift = .14+.004*p.y;
          vec3 ray = vSurface-cameraPosition;
          p = atcLightPlane(vSurface.xz+ray.xz*(lift/max(.25,-ray.y)));
          p.y += .68;
        #endif
        vec2 reach = vec2(beamVisibility(p.x+atcLampOffset,p.y,0),beamVisibility(p.x-atcLampOffset,p.y,1));
        return dot(reach,vDrive)/(vDrive.x+vDrive.y);
      }
    #endif
    if (uCoverArea.z<=0. || distance(vSurface.xz,uCoverArea.xy)>112.) return 1.;
    for (int i=1;i<=5;i++) {
      vec3 p = mix(vSource,vSurface,float(i)/5.5);
      vec2 cover = streetCover(p.xz);
      if (cover.x>p.y && cover.y<p.y+.35) return 0.;
    }
    return 1.;
  }`;

const MAP_VERT = /* glsl */`
  uniform vec4 uMap;        // centre x, centre z, 2 / metres covered, base height
  uniform vec3 uEye;        // the camera the frame is drawn from
  uniform float uRange;
  varying vec2 vP;
  ${SOURCE_VERTEX}
  varying vec3 vCol;
  varying float vFade;
  varying float vH;
  #ifdef ATC_BEAM
    attribute vec2 aBend;    // the fan's bend (js/lightpools.js: the direct path's shader has the same)
    ${BEND_GLSL}
  #endif
  void main() {
    vP = position.xz;
    vCol = instanceColor;
    vec4 world = instanceMatrix * vec4(position, 1.0);
    #ifdef ATC_BEAM
      world.y += beamBend(aBend, position.z);
    #endif
    vec3 centre = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    #ifdef ATC_BEAM
      centre = (instanceMatrix * vec4(0., 0., 1., 1.)).xyz;
    #endif
    lightRay(world.xyz);
    vFade = 1.0 - smoothstep(uRange * 0.76, uRange, distance(centre.xz, uEye.xz));
    // the height of the lit plane rides in alpha, relative to the ground under
    // the camera and offset so that 0 can mean "nothing here" (a half float
    // resolves 3 cm at these magnitudes; an absolute 221 m would not)
    vH = clamp(world.y - uMap.w, -30.0, 30.0) + 32.0;
    gl_Position = vec4((world.x - uMap.x) * uMap.z, (world.z - uMap.y) * uMap.z, 0.0, 1.0);
  }`;
const MAP_FRAG = /* glsl */`
  ${OCCLUSION_GLSL}
  uniform float uOn;
  uniform float uLevel;
  varying vec2 vP;
  varying vec3 vCol;
  varying float vFade;
  varying float vH;
  ${SHAPES_GLSL}
  void main() {
    #ifdef ATC_BEAM
    float e = beamShape(vP);
    #else
    float e = poolShape(vP);
    #endif
    if (e <= .0001 || vFade <= .0001) discard;
    e *= visibilityAtGround();
    // At a shadow edge the ground plane still exists. Keeping its height
    // lets the RGB interpolate instead of blending alpha with the void.
    #ifndef ATC_BEAM
      if (e <= .0001) discard;
    #endif
    gl_FragColor = vec4(vCol * (e * uOn * uLevel * vFade), vH);
  }`;

const SIZE = 1024;
// Keep the full traffic range. The composite sees 37.5 cm samples and
// the direct path draws its strips at screen resolution as before.
export const BEAM_SIZE = 1024, BEAM_COVER = 384;

// ---- what a material needs to light itself from the maps (direct path) ----
// ONE set of objects, shared by every patched program: three uploads a uniform
// from whatever .value holds when the program is next used, so the bake writes
// here once and every walker, car and tree follows.
export const LAMP_DIRECT_U = {
  tLampD: { value: null },
  tBeamD: { value: null },
  uLampDMap: { value: new THREE.Vector4(0, 0, 0, 0) },   // pools: centre x, z, 1 / metres covered, base height
  // fans: centre x, z, 1 / metres covered; w: how hard a pale surface is held
  // back (the composite's `soft`, so both paths light a white shirt alike)
  uBeamDMap: { value: new THREE.Vector4(0, 0, 0, 1) },
  // x: 1 while materials light themselves (direct path, lamps on), else 0
  // y: knee of the summed light, z: top of the lamps' reach (m),
  // w: the share of the ground's light a vertical surface takes
  uLampDK: { value: new THREE.Vector4(0, 0.6, 8.5, 0.55) },
};

export class LampMap {
  /** `pools` and `beams` are the InstancedMeshes lightpools.js keeps: the maps
   *  draw twins that share their geometry and instance buffers. `size` is the
   *  pool map's side in texels (the direct path asks for a smaller one). */
  constructor(pools, beams, range, beamRange, size = SIZE) {
    this.size = size;
    const target = (n) => new THREE.WebGLRenderTarget(n, n, {
      type: THREE.HalfFloatType, colorSpace: THREE.LinearSRGBColorSpace,
      depthBuffer: false, stencilBuffer: false, generateMipmaps: false,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    });
    this.rt = target(size);
    this.rtBeam = target(Math.min(size, BEAM_SIZE));
    const mat = (beam, r) => new THREE.ShaderMaterial({
      vertexShader: MAP_VERT, fragmentShader: MAP_FRAG,
      defines: beam ? { ATC_BEAM: '' } : {},
      uniforms: { ...COVER, ...HEADLIGHT_U, uMap: { value: new THREE.Vector4() }, uEye: { value: new THREE.Vector3() },
        uRange: { value: r }, uOn: { value: 0 }, uLevel: { value: 1 } },
      depthTest: false, depthWrite: false, side: THREE.DoubleSide, transparent: true,
      forceSinglePass: true, // flat quads with additive blending
      // light ADDS; the plane height in alpha takes the highest (a bridge deck
      // over a street: the deck's lamps own that column)
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      blendEquationAlpha: THREE.MaxEquation, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
    });
    const twin = (src, m) => {
      const t = new THREE.InstancedMesh(src.geometry, m, src.instanceMatrix.count);
      t.instanceMatrix = src.instanceMatrix;
      t.instanceColor = src.instanceColor;
      t.frustumCulled = false;
      t.matrixAutoUpdate = false;
      return t;
    };
    this.poolMat = mat(false, range);
    this.beamMat = mat(true, beamRange);
    this.beamMat.uniforms.uBeamTexel = { value: BEAM_COVER / this.rtBeam.width };
    this.pools = twin(pools, this.poolMat);
    this.beams = twin(beams, this.beamMat);
    this._src = [pools, beams];
    // one scene each: the two kinds of light land in different targets
    this.scene = new THREE.Scene();
    this.scene.add(this.pools);
    this.sceneB = new THREE.Scene();
    this.sceneB.add(this.beams);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this._clear = new THREE.Color();
    // what postfx.js reads: the textures, where they lie, and the ambient the
    // frame was lit with (the divisor of the albedo estimate)
    this.out = { tex: this.rt.texture, cx: 0, cz: 0, size: 600, baseY: 0,
      beamTex: this.rtBeam.texture, bx: 0, bz: 0, beamSize: BEAM_COVER,
      amb: new THREE.Color(0.02, 0.03, 0.04), on: 0 };
  }

  /** Draw the maps for this frame. `cover` is the side of the square of ground
   *  the pool map spans, in metres; each map is centred on the camera in whole
   *  texels of its own, so a lamp's light never crawls across the road as the
   *  camera moves. */
  bake(renderer, camera, cover, baseY, on, level, beamLevel) {
    const o = this.out, texel = cover / this.size, btexel = this.beamMat.uniforms.uBeamTexel.value;
    o.size = cover; o.baseY = baseY; o.on = on;
    o.cx = Math.round(camera.position.x / texel) * texel;
    o.cz = Math.round(camera.position.z / texel) * texel;
    o.bx = Math.round(camera.position.x / btexel) * btexel;
    o.bz = Math.round(camera.position.z / btexel) * btexel;
    // (two calls, not a loop over a fresh array: this runs every frame)
    this._aim(this.poolMat, o.cx, o.cz, cover, baseY, camera, on, level);
    this._aim(this.beamMat, o.bx, o.bz, BEAM_COVER, baseY, camera, on, beamLevel);
    this.pools.count = this._src[0].count;
    this.beams.count = this._src[1].count;
    this.pools.visible = this.pools.count > 0;
    this.beams.visible = this.beams.count > 0;
    // Streetlights stay where they are while the player looks around.
    // Reuse the map until the texel grid, illumination or occluders change.
    const last = this._poolBake ??= {};
    const roofs = COVER.uCover.value?.version;
    const matrix = this.pools.instanceMatrix.version, colors = this.pools.instanceColor?.version;
    const dirty = last.cx !== o.cx || last.cz !== o.cz || last.cover !== cover || last.baseY !== baseY
      || last.on !== on || last.level !== level || last.count !== this.pools.count
      || last.roofs !== roofs || last.matrix !== matrix || last.colors !== colors;
    const prev = renderer.getRenderTarget(), a = renderer.getClearAlpha();
    renderer.getClearColor(this._clear);
    renderer.setClearColor(0x000000, 0);
    if (dirty) {
      renderer.setRenderTarget(this.rt);
      renderer.clear();
      if (this.pools.visible) renderer.render(this.scene, this.cam);
      Object.assign(last, { cx: o.cx, cz: o.cz, cover, baseY, on, level, count: this.pools.count, roofs, matrix, colors });
    }
    renderer.setRenderTarget(this.rtBeam);
    renderer.clear();
    if (this.beams.visible) renderer.render(this.sceneB, this.cam);
    renderer.setClearColor(this._clear, a);
    renderer.setRenderTarget(prev);
    return o;
  }

  _aim(m, cx, cz, cover, baseY, camera, on, level) {
    const u = m.uniforms;
    u.uMap.value.set(cx, cz, 2 / cover, baseY);
    u.uEye.value.copy(camera.position);
    u.uOn.value = on;
    u.uLevel.value = level;
  }

  dispose() {
    this.rt.dispose(); this.rtBeam.dispose();
    this.poolMat.dispose(); this.beamMat.dispose();
  }
}

// ---- the composite's half ----
// lampLight() returns what to ADD to a pixel, in linear light, given the
// pixel's colour before any screen-space shade and its world position.
//
// THE MOON'S SHADOW UNDER A LAMP. The surface is recovered as colour over
// ambient, and in the shadow of a tree the colour is the hemisphere's alone:
// divided by the full ambient it came out a third too dark, and the lamp, which
// multiplies it, drew the moon's shadow straight through its own pool. So the
// one shadow map the frame was lit with is read here as well (five taps, only
// where lamp light arrives): a pixel the moon does not reach is divided by the
// ambient WITHOUT the moon, its albedo comes out whole, and the pool fills the
// shadow the way a lamp does.
export const LAMP_GLSL = /* glsl */`
  ${CABIN_VOLUME}
  uniform vec4 uDrivenBeam;
  uniform vec3 uBeamSource;   // headlight height, pitch and summed intensity / pi
  uniform float uStreetWet;
  uniform sampler2D tLamp;
  uniform sampler2D tBeam;
  uniform vec4 uLampMap;      // pools: centre x, centre z, 1 / metres covered, base height
  uniform vec3 uBeamMap;      // fans: centre x, centre z, 1 / metres covered
  uniform vec3 uLampAmb;      // what a white horizontal surface shows without lamps
  uniform vec4 uLampShape;    // x: knee of the summed pools, y: how bright a
                              // pixel may be and still count as a lit surface,
                              // z: top of the lamps' reach, metres,
                              // w: knee of the summed fans
  uniform vec3 uLampSurf;     // x: share of the light a wall takes, y: how hard
                              // a pale surface is held back, z: how far
                              // foliage is held back (see below)
  uniform sampler2D tSunShadow;   // the one directional light's shadow map
  uniform mat4 uSunShadowMat;     // world to its uv and depth
  uniform vec3 uSunShadowK;       // x: 1 when it can be read, y: normal bias (m), z: 1 / map size
  uniform vec3 uSunDir;           // unit direction TO that light
  uniform vec3 uSunCol;           // its colour x intensity (the moon, after dark)
  uniform vec3 uHemiSky;          // hemisphere sky colour x intensity
  uniform vec3 uHemiGround;       // hemisphere ground colour x intensity
  // three's RGBA depth packing (packing.glsl), under an own name
  float atcShadowDepth(vec2 uv) {
    return dot(texture2D(tSunShadow, uv), vec4(255.0 / 256.0) / vec4(16777216.0, 65536.0, 256.0, 1.0));
  }
  // 1 where the directional light reaches the point, 0 in its shadow. Five
  // taps a texel apart: about the footprint of three's soft filter, so the
  // edge found here lies on the edge drawn in the frame.
  float atcSunLit(vec3 p, vec3 n) {
    vec4 sc = uSunShadowMat * vec4(p + n * uSunShadowK.y, 1.0);
    sc.xyz /= sc.w;
    if (sc.x < 0.0 || sc.x > 1.0 || sc.y < 0.0 || sc.y > 1.0 || sc.z > 1.0) return 1.0;
    float t = uSunShadowK.z;
    float s = step(sc.z, atcShadowDepth(sc.xy))
      + step(sc.z, atcShadowDepth(sc.xy + vec2(t, t)))
      + step(sc.z, atcShadowDepth(sc.xy + vec2(-t, t)))
      + step(sc.z, atcShadowDepth(sc.xy + vec2(t, -t)))
      + step(sc.z, atcShadowDepth(sc.xy + vec2(-t, -t)));
    // the same feathered rim sky.js gives the box in every material
    return mix(s * 0.2, 1.0, smoothstep(0.86, 1.0, length(abs(sc.xy - 0.5) * 2.0)));
  }
  // one map's light at a world point: rgb, and in a how much of it reaches
  // this height (above the lit plane the light thins out toward the lamp
  // head; under it, the street below a lit bridge, there is none)
  // (h: the point's height over the lit plane, for the caller)
  vec4 atcLampTap(sampler2D map, vec2 uv, float y, float base, out float h) {
    vec2 e = abs(uv - 0.5);
    float em = max(e.x, e.y);
    h = 1e3;
    if (em >= 0.5) return vec4(0.0);
    vec4 m = texture2D(map, uv);
    h = y - (m.a - 32.0 + base);
    float reach = (1.0 - smoothstep(1.8, uLampShape.z, h)) * smoothstep(-2.6, -0.7, h);
    // and no ruled line where the map ends
    return vec4(m.rgb, reach * (1.0 - smoothstep(0.44, 0.5, em)));
  }
  // wdx, wdy: the screen-space derivatives of world, taken by the caller
  // OUTSIDE any branch (a derivative inside one is undefined)
  vec3 lampLight(vec3 c, vec3 world, vec3 wdx, vec3 wdy, vec3 ray, float camY) {
    // The cabin has already traced these lights through its own windows.
    // Reconstructing its albedo here would also turn the dials into lamps.
    if (uCabinBounds.w>0.) {
      vec3 p = (uCabinLocal*vec4(world,1.)).xyz;
      // Include both door mirrors. Their lens already depicts another view.
      if (inCabin(p) || (p.y>0. && inCabin(p*vec3(.69,1.,1.)))) return vec3(0.);
    }
    float hp, hb;
    vec4 mp = atcLampTap(tLamp, (world.xz - uLampMap.xy) * uLampMap.z + 0.5, world.y, uLampMap.w, hp);
    vec4 mb = atcLampTap(tBeam, (world.xz - uBeamMap.xy) * uBeamMap.z + 0.5, world.y, uLampMap.w, hb);
    // The projected low beam dies just above the road. Using the full
    // lamppost height lights the canopy and silhouettes droplets on glass.
    mb.a *= 1.0 - smoothstep(.72, 2.35, hb);
    float Lp = max(mp.r, max(mp.g, mp.b)), Lb = max(mb.r, max(mb.g, mb.b));
    if (Lp * mp.a + Lb * mb.a < 0.0005) return vec3(0.0);
    // Light sums, eyes do not: where six pools meet, the sum is several lamps'
    // worth and the junction went to milk. A soft shoulder on the summed light
    // keeps one lamp's pool as it is and bends the pile-up. The fans have a
    // shoulder of their OWN: bent together with the pools, a headlight on a
    // lit street added a sliver and could not be seen.
    // The map knows how much light reaches the GROUND. A wall stands edge on
    // to a lamp over the road and takes a fraction of it; which way a surface
    // faces comes from how its world position changes across the pixel. At a
    // silhouette that change is a jump between two objects and means nothing,
    // so there the surface is taken as level (no dark line round a figure).
    vec3 n = cross(wdx, wdy);
    float nl = length(n);
    n = nl > 1e-12 ? n / nl : vec3(0.0, 1.0, 0.0);
    if (dot(n, ray) > 0.0) n = -n;
    // A subpixel sliver may have no same-surface neighbour on either
    // side. Reject that normal before the headlight and albedo gates too.
    float jump = smoothstep(0.03, 0.06, max(length(wdx), length(wdy)) / max(length(ray), 0.5));
    float up = mix(abs(n.y), 1.0, jump);
    n = mix(n, vec3(0., 1., 0.), jump);
    n *= inversesqrt(max(dot(n,n), 1e-12));
    // On the driven car only, upright surfaces already have both spots.
    // Recovering their albedo from a spot-lit trunk draws a pale ring at
    // the cut-off. Reserve the projection for the ground in this cone.
    vec3 d = world-vec3(uDrivenBeam.x,uBeamSource.x,uDrivenBeam.y);
    float forward = dot(d.xz,vec2(uDrivenBeam.w,-uDrivenBeam.z));
    if (forward>0. && forward<39. && abs(dot(d.xz,uDrivenBeam.zw))<2.6+.21*forward) {
      mb.a *= smoothstep(.5,.91,up)*(1.-smoothstep(.22,.72,hb));
    }
    vec3 light = mp.rgb * (mp.a / (1.0 + Lp * uLampShape.x)) + mb.rgb * (mb.a / (1.0 + Lb * uLampShape.w));
    float face = mix(uLampSurf.x, 1.0, smoothstep(0.35, 0.85, up));
    // The ambient this pixel was lit with: all of it in the open, the
    // hemisphere's share alone where the moon (or the last sun) is shadowed.
    vec3 amb = uLampAmb;
    if (uSunShadowK.x > 0.5) {
      float ndl = max(dot(n, uSunDir), 0.0);
      if (ndl > 0.02) {
        vec3 H = mix(uHemiGround, uHemiSky, 0.5 + 0.5 * n.y);
        vec3 M = uSunCol * ndl;
        amb *= (H + M * atcSunLit(world, n)) / (H + M);
      }
    }
    // At a crossing the illuminated face of a trunk already contains the
    // spots. Account for that irradiance in the albedo estimate too. Using
    // moonlight alone here creates a bright ring around the beam cutoff.
    if (forward>0. && forward<55. && mp.a*Lp>.001 && up<.98) {
      float dist = max(1.,length(d));
      float slope = uBeamSource.y;
      float gate = 1.-smoothstep(.14,.29,d.y/forward-slope);
      float cone = smoothstep(.853,.955,(forward+slope*d.y)*inversesqrt(1.+slope*slope)/dist);
      float facing = max(0.,dot(n,-d)/dist)*(1.-smoothstep(.58,.98,up));
      amb += vec3(1.,.89,.71)*(gate*cone*facing*uBeamSource.z/pow(dist,1.4));
    }
    // The surface, recovered from the frame: colour over ambient, per channel,
    // so a red car is lit red. A pixel much brighter than a white wall could be
    // in this ambient is not a surface, it is a lamp, a window or a sign, and
    // gets nothing (lit glass must not be lit twice).
    vec3 alb = min(c / amb, vec3(1.0));
    float x = dot(c, vec3(0.2126, 0.7152, 0.0722)) / dot(amb, vec3(0.2126, 0.7152, 0.0722));
    alb *= 1.0 - smoothstep(uLampShape.y, uLampShape.y * 2.6, x);
    // Leaves. A crown's colour is tuned for the sun, which shades one side of
    // it and shadows the inside; a lamp term has neither, and every leaf in
    // reach came out at its full daylight green, twice as bright as the road
    // under it. Foliage is found by its colour (green well clear of red and
    // blue) and held back to what a mass of leaves under a street lamp is: a
    // dull olive. A lawn, which lies flat in the light, gives up far less.
    float gd = (alb.g - max(alb.r, alb.b)) / max(alb.g, 1e-3);
    float leaf = smoothstep(0.10, 0.32, gd) * uLampSurf.z;
    leaf *= mix(0.3, 1.0, smoothstep(0.4, 2.2, Lp > 0.0 ? hp : hb));
    alb = mix(alb, vec3(dot(alb, vec3(0.30, 0.59, 0.11))) * vec3(0.95, 1.0, 0.70), leaf * 0.65) * (1.0 - 0.52 * leaf);
    // A lamp is tuned on tarmac, which sends back a tenth of what falls on it.
    // A white rendered wall sends back eight times that, and beside a lamp it
    // was a blank sheet. Eyes and film both give way at the top, so the pale
    // end is held back: tarmac keeps all of its light, plaster about half.
    alb /= 1.0 + alb * uLampSurf.y;
    // the haze has already taken its share of the ground; take it from the
    // light on it too, or a distant pool makes the air itself glow
    float clear = atcAirClear(ray, camY);
    // A grazing view along wet asphalt picks up the headlight reflection.
    vec3 shine = vec3(0.);
    if (uStreetWet > .01 && up > .92 && jump < .5) {
      float grazing = pow(1. - clamp(abs(normalize(ray).y), .0, 1.), 4.);
      float film = grazing * uStreetWet * (1. - smoothstep(.22, .62, Lb > .0 ? hb : hp));
      shine = (mb.rgb * mb.a * .14 + mp.rgb * mp.a * .043) * film;
    }
    return (alb * light * face + shine) * (clear * clear);
  }`;

// ---- a material's half (the direct path) ----
// atcLampDirect() is the same two maps read from inside a lit material: what
// a surface at a world point sends back of the lamps' light, in the units of
// albedo x (hemisphere + sun) / pi. `up` is the world y of the surface normal. `cut` is 1 for things
// that stand in the static world: the pool quads are drawn over those and
// already paint everything under their own plane, so the material adds
// nothing down there (a trunk's foot was lit twice).
export const LAMP_DIRECT_GLSL = /* glsl */`
  uniform sampler2D tLampD;
  uniform sampler2D tBeamD;
  uniform vec4 uLampDMap;
  uniform vec4 uBeamDMap;
  uniform vec4 uLampDK;
  vec3 atcLampDirectTap(sampler2D map, vec3 where, vec3 world, float cut, vec2 height) {
    vec2 uv = (world.xz - where.xy) * where.z + 0.5;
    vec2 e = abs(uv - 0.5);
    float em = max(e.x, e.y);
    if (em >= 0.5) return vec3(0.0);
    vec4 m = texture2D(map, uv);
    float h = world.y - (m.a - 32.0 + uLampDMap.w);
    float reach = (1.0 - smoothstep(height.x, height.y, h)) * smoothstep(-2.6, -0.7, h)
      * mix(1.0, step(0.0, h), cut) * (1.0 - smoothstep(0.44, 0.5, em));
    return m.rgb * (reach / (1.0 + max(m.r, max(m.g, m.b)) * uLampDK.y));
  }
  // alb: the surface's own diffuse colour. The result is what the surface
  // SENDS BACK, with the pale end held as the composite holds it (lampmap.js
  // LAMP_GLSL): tarmac keeps all of its light, a white shirt about half.
  vec3 atcLampDirect(vec3 world, float up, float cut, vec3 alb) {
    vec3 sum = atcLampDirectTap(tLampD, uLampDMap.xyz, world, cut, vec2(1.8,uLampDK.z))
             + atcLampDirectTap(tBeamD, uBeamDMap.xyz, world, cut, vec2(.72,2.35));
    return sum * alb / (1.0 + alb * uBeamDMap.w) * mix(uLampDK.w, 1.0, smoothstep(0.35, 0.85, up));
  }`;

// The fragment's world position and its normal's world y, from what every lit
// three material already has (vViewPosition, the view matrix), so no vertex
// shader is touched and skinning, instancing and the trees' wind all hold.
// (World y of a view-space normal is the view matrix's SECOND COLUMN dotted
// with it, viewMatrix[ 1 ].xyz: the inverse of a rotation is its transpose.
// The second ROW, which stood here first, is the camera's up axis instead, and
// a car roof went dim whenever the camera looked down at it.)
export const LAMP_DIRECT_WORLD = /* glsl */`
		vec3 atcLampW = cameraPosition - vViewPosition * mat3( viewMatrix );
		float atcLampUp = dot( viewMatrix[ 1 ].xyz, normal );`;

/**
 * Give a lit three material (Lambert, Standard, Physical) street light on the
 * direct path. Call from its onBeforeCompile; the material must also carry a
 * customProgramCacheKey of its own. Costs one uniform test on the post path
 * and two texture reads per fragment where it is live.
 *   cut  true for static things the pool quads are drawn over (see above)
 */
export function lampDirectPatch(sh, cut = false) {
  Object.assign(sh.uniforms, LAMP_DIRECT_U);
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\n' + LAMP_DIRECT_GLSL)
    .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
#if defined( RE_IndirectDiffuse )
	if ( uLampDK.x > 0.5 ) {${LAMP_DIRECT_WORLD}
		// already times the albedo, so it goes straight to the diffuse sum
		// (irradiance would be multiplied by albedo / pi once more)
		reflectedLight.indirectDiffuse += atcLampDirect( atcLampW, atcLampUp, ${cut ? '1.0' : '0.0'}, material.diffuseColor );
	}
#endif`);
}
