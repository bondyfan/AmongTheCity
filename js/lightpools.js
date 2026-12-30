// ---- lightpools.js: what a street lamp does to the street -----------------
// A lamp head in this city is an emissive box. It glows, the bloom pass makes
// it glare, and it lights nothing: after dark the road between two glowing
// heads was exactly as black as a field. Real lights per lamp are out of the
// question (two thousand of them in view, each a term in every fragment of
// every material, and a recompile whenever the count changes).
//
// What a lamp contributes to a picture is three things, and all are cheap:
//
//   1. THE POOL. A warm ellipse of light under every lamp. One InstancedMesh of
//      flat quads holds them all; HOW they reach the frame depends on the path
//      (see below).
//   2. THE GLOW. A small soft sprite at each head, a second InstancedMesh. It
//      is what air does around a light, and it is what keeps a lamp three
//      hundred metres away a point of light after the box itself has shrunk
//      under a pixel. A lit street reads as a chain to the horizon.
//   3. THE BEAM. The same trick for headlights: one more InstancedMesh, a
//      long fan of light on the road in front of every car near the camera,
//      the player's included. It is the ONLY headlight on the road: Vehicles
//      used to lay a second additive quad under every AI car, and the two
//      together burnt a cream streak thirty metres long in front of each one.
//      (The two SpotLights on the player's car light walls and the
//      backs of other cars. They cannot light the road: a lamp 75 cm up meets
//      tarmac 15 m ahead at three degrees.) Cars move, so these few dozen
//      instances ARE rewritten every frame.
//
// TWO WAYS ONTO THE SCREEN.
//   * With the post stack (medium, high) the pools and fans are never drawn
//     into the scene at all. bake() draws them from above into a light map
//     (js/lampmap.js, which has the whole argument) and the composite lights
//     every pixel from it: the road keeps its texture, nothing is painted, and
//     whatever stands in the light is lit.
//   * Straight to the canvas (post off, the low preset) there is no composite,
//     so the quads are drawn as before: light added over the ground, floating
//     LIFT above it to clear kerbs and paint. What used to be wrong with that
//     was the ORDER. As transparents they were drawn after everything, so every
//     tyre and shoe under LIFT was painted orange. They are opaque-pass objects
//     now, sorted after the static world and before anything that walks or
//     drives (cars and people carry renderOrder 1): an actor drawn later simply
//     covers them. The quads light the GROUND and nothing else, so on this
//     path the light maps are baked as well (from inside the frame, the moment
//     the pools are about to be drawn: _bakeDirect) and people, cars and trees
//     read them in their own materials (lampmap.js lampDirectPatch). A walker
//     under a lamp is lit on the low preset too, and so is his car.
//
// Zero draw calls by day (the meshes are hidden and nothing is uploaded), and
// the lamp instance buffers are rewritten only when the SET of lamps changes:
// a chunk streamed in or out, a mast knocked down.
//
// WHERE THE LAMPS COME FROM. Not from the mesher. city.js already hands every
// chunk's masts to poles.js so that cars can hit them, and that registry
// (world.poles.grid) is the truth about which lamps are standing right now. A
// felled mast leaves the registry, so its pool goes out within half a second.

import * as THREE from 'three';
import { headlightShadows, HEADLIGHT_U, LAMP_OFFSET } from './headlight-shadow.js';
import { COVER } from './street-cover.js';
import { updateCabinLight } from './cabin-light.js';
import { LampMap, SHAPES_GLSL, BEND_GLSL, LAMP_DIRECT_U, SOURCE_VERTEX, OCCLUSION_GLSL } from './lampmap.js';
import { glowMaterial } from './lampglow.js';
import { FarLights } from './farlights.js';
import { addLandmarkLamps } from './landmarklamps.js';
import { poolSpot, beamLie, LIFT, PARK_POOL, BEAM_LEN, BEAM_WIDE, BEAM_NOSE } from './poolspot.js';
// (where a pool and a fan LIE is js/poolspot.js: numbers only, and tested there)
export { beamSlope } from './poolspot.js';

const MAX = 2048;                 // instances; a full ring of the city holds ~1500
const RANGE = 430;                // m: pools and glows fade out by here
const REACH = RANGE + 70;         // m: how far out a rebuild collects
const MOVE_REBUILD = 55;          // m of camera travel that forces a rebuild
const CHECK_T = 0.5;              // s between looks at the registry

// Everything a look at the screen might want to move, in one object so that a
// harness can retune a live page (window.__atc.lightPools.tune).
//   level   how bright the middle of a pool is, as light per unit albedo in
//           the units of (hemisphere + sun) / pi, where full noon sun is about
//           0.8. The composite multiplies it by the surface it finds, holds
//           pale surfaces back (soft) and bends the sum (knee), so 0.85 puts
//           tarmac under a lamp where a dull afternoon would and paving well
//           short of white. The old 1.25 was added over a constant grey: on
//           real paving and paint it burnt.
//   beam    the same for the hottest part of a headlight fan
//   knee    the shoulder on SUMMED light (lampmap.js): at 0.55 one lamp keeps
//           three quarters of itself and six lamps come to about two
//   beamKnee  the fans' own shoulder: two cars facing each other do not burn
//           the road between them, and a fan on a lit street keeps its light
//   leaf    how far foliage in lamp light is held back (lampmap.js), 0..1
//   mapDirect  side of the pool map on the direct path, texels (the post path
//           has 1024): the things that read it there are a few metres across
//   lit     how bright a pixel may be, against a white surface in the ambient,
//           before it is taken for a light source and left alone
//   top     how high above the road the light still reaches, m
//   sun     the share of the moon (or the last sun) counted into the ambient
//           the albedo is recovered with
//   wall    the share of the ground's light a vertical surface takes
//   soft    how hard pale surfaces are held back (lampmap.js): 1 halves white
//   direct  the grey the quads assume on the path that cannot see the surface:
//           tarmac's. At 0.26 (paving) every pool was a cream wash on that path
//   glow    brightness of the sprite at a lamp head
//   far     brightness of the far field's points (farlights.js)
export const TUNE = { level: 0.85, beam: 0.91, knee: 0.6, lit: 1.3, top: 8.5, sun: 0.45,
  wall: 0.55, soft: 1.0, direct: 0.11, glow: 0.42, far: 0.78,
  beamKnee: 0.5, leaf: 1.0, mapDirect: 512 };
// Two kinds of lighting, by district rather than by lamp (a street does not
// alternate): high-pressure sodium, the orange of every Czech housing estate,
// and the warm-white LED that has been replacing it.
const SODIUM = [1.0, 0.56, 0.21], LED = [1.0, 0.80, 0.56];
// Headlight fans (their footprint: js/poolspot.js).
const BEAM_MAX = 96, BEAM_RANGE = 190;
const BEAM_COL = [1.0, 0.94, 0.83];
// One look at the road ahead per car every BEAM_EVERY frames, not every frame.
const BEAM_EVERY = 6;
// A fan is a strip, not a quad: BEAM_SEGS spans along its length, so that it
// can follow a road whose grade changes under it (aBend, below).
const BEAM_SEGS = 12;
const BEAM_EASE = 0.25;           // share of the way to the new pitch taken each frame

const POOL_VERT = /* glsl */`
  uniform float uRange;
  varying vec2 vP;
  varying vec3 vCol;
  varying float vFade;
  #ifdef ATC_BEAM
    attribute vec2 aBend;    // m: the road over the fan's chord at its two inner nodes (js/poolspot.js)
    ${BEND_GLSL}
  #endif
  ${SOURCE_VERTEX}
  #include <fog_pars_vertex>
  void main() {
    vP = position.xz;
    vCol = instanceColor;
    vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
    #ifdef ATC_BEAM
      world.y += beamBend(aBend, position.z);
    #endif
    lightRay(world.xyz);
    vec3 centre = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vFade = 1.0 - smoothstep(uRange * 0.76, uRange, distance(centre.xz, cameraPosition.xz));
    vec4 mvPosition = viewMatrix * world;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;
const POOL_FRAG = /* glsl */`
  uniform float uOn;        // 0 by day, 1 once the lamps are fully up
  uniform float uLevel;     // light per unit albedo x the grey this path assumes
  varying vec2 vP;
  varying vec3 vCol;
  varying float vFade;
  #include <fog_pars_fragment>
  ${SHAPES_GLSL}
  #define ATC_LIFTED_STRIP
  ${OCCLUSION_GLSL}
  void main() {
    #ifdef ATC_BEAM
    float e = beamShape(vP);
    #else
    float e = poolShape(vP);
    #endif
    if (e < .0001 || vFade < .0001) discard;
    e *= visibilityAtGround();
    // what the fog has already taken from the ground it must take from the
    // light on it too, or a distant pool makes the haze itself glow
    float clear = 1.0;
    #ifdef USE_FOG
      // clamped: past the wall the amount can read a hair over 1, and the
      // square root of a negative is a NaN that paints the whole quad black
      clear = clamp(1.0 - atcFogAmount(), 0.0, 1.0);
      clear *= sqrt(clear);
    #endif
    // Only ever drawn straight to the canvas (see the header), where the frame
    // already holds tone-mapped sRGB, not light: the lamp's light on a
    // mid-grey street, through the same curve and encode as everything else.
    vec3 a = vCol * (uLevel * e * uOn * vFade * clear);
    #ifdef TONE_MAPPING
      a = toneMapping(a);
    #endif
    gl_FragColor = vec4(linearToOutputTexel(vec4(a, 1.0)).rgb, 1.0);
  }`;

const _m = new THREE.Matrix4(), _c = new THREE.Color();
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
const _lie = { ahead: 0, slope: 0, y0: 0, b1: 0, b2: 0 };

export class LightPools {
  constructor(scene) {
    const fogU = () => THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]);
    const direct = (mat) => (renderer) => {
      mat.uniforms.uDirect.value = renderer.getRenderTarget() === null ? 1 : 0;
    };

    // ---- pools: unit quads lying flat, x = along the road, z = across it
    const pg = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.poolMat = new THREE.ShaderMaterial({
      vertexShader: POOL_VERT, fragmentShader: POOL_FRAG,
      uniforms: { ...fogU(),
        uOn: { value: 0 }, uLevel: { value: 0 }, uRange: { value: RANGE } },
      // NOT transparent, although it blends: that is what puts it in the opaque
      // pass, where renderOrder can slot it between the world and the actors
      fog: true, transparent: false, depthWrite: false, depthTest: true,
      side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    });
    this.heads = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    pg.setAttribute('aHead', this.heads);
    this.pools = new THREE.InstancedMesh(pg, this.poolMat, MAX);

    // ---- beams: the pool shader with a different footprint, own uniforms
    this.beamMat = this.poolMat.clone();
    Object.assign(this.poolMat.uniforms, COVER);
    Object.assign(this.beamMat.uniforms, COVER, HEADLIGHT_U);
    this.beamMat.defines = { ATC_BEAM: '' };
    this.beamMat.uniforms.uRange.value = BEAM_RANGE;
    // (a strip along its length, with two more numbers per fan: how far the
    // road stands off the fan's chord at its inner nodes. The light map's
    // twin shares both.)
    const bg = new THREE.PlaneGeometry(2, 2, 1, BEAM_SEGS).rotateX(-Math.PI / 2);
    this.bend = new THREE.InstancedBufferAttribute(new Float32Array(BEAM_MAX * 2), 2);
    this.bend.setUsage(THREE.DynamicDrawUsage);
    bg.setAttribute('aBend', this.bend);
    this.drive = new THREE.InstancedBufferAttribute(new Float32Array(BEAM_MAX * 2), 2);
    bg.setAttribute('aDrive', this.drive);
    this.beams = new THREE.InstancedMesh(bg, this.beamMat, BEAM_MAX);

    // ---- glows: camera-facing quads at the lamp heads
    const gg = new THREE.PlaneGeometry(2, 2);
    this.glowMat = glowMaterial({ range: RANGE, size: 0.55, defines: { STREET_LENS: 1 } });
    this.glows = new THREE.InstancedMesh(gg, this.glowMat, MAX);
    this.glows.onBeforeRender = direct(this.glowMat);

    for (const m of [this.pools, this.glows, this.beams]) {
      m.count = 0;
      m.visible = false;
      m.frustumCulled = false;          // the instances span the whole city
      m.matrixAutoUpdate = false;
      m.castShadow = m.receiveShadow = false;
      m.setColorAt(0, _c.setRGB(0, 0, 0));   // creates the instanceColor buffer
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
    // Pools and fans: after the static world (renderOrder 0), before cars and
    // people (renderOrder 1), see the header. The glow is a real transparent,
    // first among them (after the clouds at −900): car glass, name tags and
    // smoke draw OVER it.
    this.pools.renderOrder = 0.5;
    this.beams.renderOrder = 0.6;
    this.glows.renderOrder = -790;
    // The direct path's bake: when the pools come up in the opaque pass (they
    // are hidden on the post path, so this never fires there) the static world
    // is drawn and nothing that walks or drives is yet. The fans alone carry
    // it where no lamp stands.
    this.pools.onBeforeRender = (renderer, scene, camera) => this._bakeDirect(renderer, camera);
    this.beams.onBeforeRender = (renderer, scene, camera) => {
      if (!this.pools.visible) this._bakeDirect(renderer, camera);
    };
    scene.add(this.pools, this.beams, this.glows);
    _c.setRGB(BEAM_COL[0], BEAM_COL[1], BEAM_COL[2]);
    for (let i = 0; i < BEAM_MAX; i++) this.beams.setColorAt(i, _c);   // one colour, set once

    // the same lamps, as points only, where the world is built below full
    // detail (js/farlights.js): what a helicopter sees of the town at night
    this.far = new FarLights(scene, this.glowMat, RANGE);
    this.scene = scene;
    this.tune = TUNE;
    this.map = null;                  // LampMap, made the first night the post path asks
    this.amb = new THREE.Color(0.02, 0.03, 0.04);
    this._sky = null;                 // the rig update() was last handed (bake reads its lights)
    this._baking = false;
    this._on = 0; this._baseY = 0; this._frame = 0;
    this.count = 0;
    this._t = 0; this._sum = NaN; this._n = -1;
    this._bx = Infinity; this._bz = Infinity;
  }

  /**
   * Every frame, after the camera has moved and after updateSky.
   *   world  the CityWorld (for world.poles and world.surfaceY)
   *   sky    the sky.js rig (nightK is all that is read)
   *   viewH  drawing-buffer height in pixels (renderer.domElement.height)
   *   cars   anything iterable of cars with their lamps on ({ x, z, heading,
   *          mesh }): the traffic set. `own` is the car being driven, which
   *          has usually left that set.
   */
  update(dt, camera, world, sky, viewH, cars = null, own = null, flare = true, cabin = own, blockers = cars, peers = null) {
    const nightK = sky?.nightK ?? 0;
    // the lamps come up through dusk: nothing at 20 % of the way to night,
    // everything by 60 %
    let on = (nightK - 0.20) / 0.40;
    on = on < 0 ? 0 : on > 1 ? 1 : on;
    on = on * on * (3 - 2 * on);
    const poles = world?.poles;
    this._on = on;
    this._sky = sky;
    // Keep the driver's fan first. WebGPU reads these matrices even at noon.
    // Only the manually enabled range bypasses the dusk curve.
    this._frame = (this._frame + 1) | 0;
    const night = on > .002 && !!poles;
    const eye = camera.position;
    let k = 0;
    if (own && own.headlights !== false && (night || own.headlights))
      k = this._beam(k, own, eye.x, eye.z, world);
    const driver = k && nightK > .3 ? own : null;
    this.manualFrom = own?.headlights ? 0 : k;
    if (peers) for (const c of peers) {
      if (c.headlights && c !== own && !c.gone && c.quiet <= 2 && c.mesh.visible && k < BEAM_MAX)
        k = this._beam(k, c, eye.x, eye.z, world);
    }
    this.manualEnd = k;
    if (on <= 0.002 || !poles) {
      updateCabinLight(cabin, world, nightK);
      headlightShadows(world, null);
      this.pools.visible = this.glows.visible = false;
      this.beams.count = k;
      this.beams.visible = k > 0;
      this.far.update(dt, camera, world, 0, 0, 0);
      this._on = 0;
      LAMP_DIRECT_U.uLampDK.value.x = 0;
      LAMP_DIRECT_U.uLampDMap.value.z = 0;    // by day no material reads the maps
      return;
    }
    // The ambient the frame is lit with: what a white, level surface sends
    // back with no lamp near it. lampmap.js divides the frame by this to get
    // the surface back. The hemisphere in full; the moon (or the last of the
    // sun) in part, since half of everything is turned away from it.
    const h = sky.hemi, sn = sky.sun;
    const down = Math.max(0, sky.lightDir.y) * sn.intensity * TUNE.sun;
    this.amb.setRGB(
      (h.color.r * h.intensity + sn.color.r * down) / Math.PI,
      (h.color.g * h.intensity + sn.color.g * down) / Math.PI,
      (h.color.b * h.intensity + sn.color.b * down) / Math.PI);
    this._baseY = world.terrain?.heightAt?.(camera.position.x, camera.position.z) ?? camera.position.y;

    // ---- has the set of lamps changed? ----
    this._t -= dt;
    const cx = camera.position.x, cz = camera.position.z;
    const moved = Math.hypot(cx - this._bx, cz - this._bz) > MOVE_REBUILD;
    if (moved || this._t <= 0) {
      this._t = CHECK_T;
      // one pass over the registry, no allocation: a count and a position
      // checksum are enough to notice a chunk arriving or a mast going down
      let n = 0, sum = 0;
      for (const arr of poles.grid.values()) {
        for (let i = 0; i < arr.length; i++) {
          const p = arr[i];
          if (!p.posts) continue;         // a traffic signal, not a lamp
          n++; sum += p.x * 0.731 + p.z * 1.377;
        }
      }
      const shops = world.interiors?.models?.size ?? 0;
      if (moved || n !== this._n || sum !== this._sum || shops !== this._shops) {
        this._shops = shops;
        this._n = n; this._sum = sum;
        this._rebuild(poles, world, cx, cz);
      }
    }

    updateCabinLight(cabin, world, nightK, this.pools, this.glows);

    // ---- per-frame: a uniform or two each, nothing else ----
    this.poolMat.uniforms.uOn.value = on;
    this.poolMat.uniforms.uLevel.value = TUNE.level * TUNE.direct;
    this.glowMat.uniforms.uOn.value = on;
    this.glowMat.uniforms.uLevel.value = TUNE.glow;
    this.glowMat.uniforms.uFlare.value = flare ? 1 : 0;
    this.glowMat.uniforms.uPx.value =
      2 * Math.tan((camera.fov * Math.PI) / 360) / Math.max(1, viewH);
    const show = this.count > 0;
    this.pools.visible = this.glows.visible = show;
    this.far.update(dt, camera, world, on, TUNE.far, this.glowMat.uniforms.uPx.value);

    // ---- headlight fans: rewritten every frame, there are only a few dozen
    this.beamMat.uniforms.uOn.value = on;
    this.beamMat.uniforms.uLevel.value = TUNE.beam * TUNE.direct;
    headlightShadows(world, driver, blockers);
    const left = driver && !(driver.brokenLamps & 1) ? 1 : 0;
    const right = driver && !driver.singleLamp && !(driver.brokenLamps & 2) ? 1 : 0;
    if (left !== this.drive.getX(0) || right !== this.drive.getY(0)) {
      this.drive.setXY(0, left, right);
      this.drive.needsUpdate = true;
    }
    if (cars) for (const c of cars) { if (c !== own && c.headlights !== false && k < BEAM_MAX) k = this._beam(k, c, cx, cz, world); }
    this.beams.count = k;
    this.beams.visible = k > 0;
    if (k > 0) this.beams.instanceMatrix.needsUpdate = this.bend.needsUpdate = true;
    // nothing to bake from: the maps on the GPU are a place left behind
    if (!show && k === 0) {
      LAMP_DIRECT_U.uLampDK.value.x = 0;
      LAMP_DIRECT_U.uLampDMap.value.z = 0;
    }
  }

  /**
   * The post path's half, called by PostFX.render just before it draws the
   * scene: draw this frame's light map and take the quads OUT of the scene
   * (update() puts them back every frame, so a frame drawn straight to the
   * canvas still gets them). Returns what the composite needs, or null by day.
   */
  bake(renderer, camera) {
    if (this._on <= 0.002) return null;
    this.pools.visible = this.beams.visible = false;
    const o = this._bakeMaps(renderer, camera, 1024);
    this._shareMaps(o, false);
    o.amb.copy(this.amb);
    o.knee = TUNE.knee; o.lit = TUNE.lit; o.top = TUNE.top;
    o.wall = TUNE.wall; o.soft = TUNE.soft;
    o.beamKnee = TUNE.beamKnee; o.leaf = TUNE.leaf;
    // the frame's own lights, for the composite's shadow fill (it reads the
    // shadow map and matrix off `sun` AFTER the scene is drawn, when both are
    // this frame's)
    o.sun = this._sky?.sun ?? null;
    o.hemi = this._sky?.hemi ?? null;
    return o;
  }

  // both paths: make sure the maps exist at the wanted size, and draw them
  _bakeMaps(renderer, camera, size) {
    if (this.map && this.map.size !== size) { this.map.dispose(); this.map = null; }
    if (!this.map) this.map = new LampMap(this.pools, this.beams, RANGE, BEAM_RANGE, size);
    // as much ground as can be seen through the night's haze, and no more:
    // the fewer metres the map spans, the finer a pool's edge is drawn
    const far = this.scene.fog?.far ?? RANGE;
    const cover = 2 * Math.max(150, Math.min(RANGE, far * 1.04));
    return this.map.bake(renderer, camera, cover, this._baseY, this._on, TUNE.level, TUNE.beam);
  }

  /**
   * The direct path's half (post off, the low preset), called from inside the
   * frame by the pool quads' onBeforeRender: bake the same maps and switch the
   * patched materials on. A render from inside a render is what three's own
   * Reflector does; the render target is put back and three re-binds its state
   * for the object it was about to draw. Whatever was drawn BEFORE the pools
   * this frame (the static world: tree trunks) read last frame's maps through
   * last frame's uniforms, which agree with each other.
   */
  _bakeDirect(renderer, camera) {
    if (this._baking || this._on <= 0.002 || renderer.getRenderTarget() !== null) return;
    this._baking = true;
    this._shareMaps(this._bakeMaps(renderer, camera, TUNE.mapDirect), true);
    this._baking = false;
  }

  // Keep the normal direct-path switch off during post. Materials that
  // explicitly handle both paths can test the map scale and mark their
  // own pixels as already lit in the HDR target.
  _shareMaps(o, direct) {
    const u = LAMP_DIRECT_U;
    u.tLampD.value = o.tex; u.tBeamD.value = o.beamTex;
    u.uLampDMap.value.set(o.cx, o.cz, 1 / o.size, o.baseY);
    u.uBeamDMap.value.set(o.bx, o.bz, 1 / o.beamSize, TUNE.soft);
    u.uLampDK.value.set(+direct, TUNE.knee, TUNE.top, TUNE.wall);
  }

  // one car's fan: a strip from its bumper out along its nose, lying on the
  // ROAD ahead. It used to take one slope from the bare terrain, which a
  // graded road follows and a bridge does not: over a valley the fan dived
  // under the deck (and was cut off at the bumper) or climbed metres above it.
  // Then one slope from the road 13 m ahead, which is a plane, and a road is
  // not one where its grade changes: over the top of the ramp into the Jana
  // Palacha underpass the far end of every fan stood a metre in the air. Now
  // the chord from its near end to its far end, and between them the road
  // itself at two more places (js/poolspot.js beamLie).
  _beam(k, c, cx, cz, world) {
    const broken = c.brokenLamps & 3;
    if (broken === 3) return k;
    const dx = c.x - cx, dz = c.z - cz;
    if (dx * dx + dz * dz > BEAM_RANGE * BEAM_RANGE) return k;
    const fx = -Math.sin(c.heading), fz = -Math.cos(c.heading);
    const terr = world?.terrain;
    const carY = c.mesh?.position.y ?? (c.singleLamp ? c.y : null) ?? terr?.heightAt?.(c.x, c.z) ?? 0;
    const y = carY + LIFT - 0.03;
    // kept on the car between looks (what the look found, then where the fan
    // is: slope, near end, the two nodes); k staggers the cars over the frames
    let f = c._fan;
    const first = f === undefined;
    if (first) f = c._fan = new Float32Array(8);
    if (first || (this._frame + k) % BEAM_EVERY === 0) {
      const lie = beamLie(world, c.x, c.z, fx, fz, carY, _lie);
      f[0] = lie.slope; f[1] = lie.y0; f[2] = lie.b1; f[3] = lie.b2;
    }
    // ...and the fan EASES to what the look found. Set outright, the pitch
    // changed on one frame in six, and at the foot of a ramp the far end of
    // the fan went up the road in steps of a quarter of a metre and more.
    for (let i = 0; i < 4; i++) f[4 + i] = first ? f[i] : f[4 + i] + (f[i] - f[4 + i]) * BEAM_EASE;
    const slope = f[4];
    // +0.004: a fan that floats a hand above the far tarmac is invisible, one
    // that dips under it is cut off in a line
    _z.set(-fx, -(slope + 0.004), -fz).normalize();   // local +z points BACK at the car
    _x.set(-fz, 0, fx);                                // the car's right
    _y.crossVectors(_z, _x);
    const half = BEAM_LEN / 2, mid = BEAM_NOSE + half;
    // The intact pair shares a single projected fan. Narrow and offset the
    // surviving cone in both the direct pass and the wet-road light map.
    const side = broken === 1 ? 1 : broken === 2 ? -1 : 0;
    const span = BEAM_WIDE * (c.singleLamp ? .72 : side ? .59 : 1);
    const offset = side*LAMP_OFFSET;
    _m.set(
      _x.x * span, _y.x, _z.x * half, c.x + fx * mid + _x.x * offset,
      _x.y * span, _y.y, _z.y * half, y + f[5] + 0.004 * BEAM_NOSE + (slope + 0.004) * half,
      _x.z * span, _y.z, _z.z * half, c.z + fz * mid + _x.z * offset,
      0, 0, 0, 1);
    this.beams.setMatrixAt(k, _m);
    this.bend.array[k * 2] = f[6]; this.bend.array[k * 2 + 1] = f[7];
    return k + 1;
  }

  _rebuild(poles, world, cx, cz) {
    this._bx = cx; this._bz = cz;
    const R2 = REACH * REACH;
    let k = 0;
    for (const arr of poles.grid.values()) {
      for (let i = 0; i < arr.length && k < MAX; i++) {
        const p = arr[i];
        if (!p.posts) continue;
        const dx = p.x - cx, dz = p.z - cz;
        if (dx * dx + dz * dz > R2) continue;
        // Where the pool lies is worked out once per mast and kept ON the
        // registry's own record, so a rebuild after the first is a copy.
        let s = p._pool;
        if (!s) s = p._pool = poolSpot(p, world);
        for (let a = s; a && k < MAX; a = a.twin) k = this._put(k, a);
      }
    }
    // the lanterns of the landmark models (Charles Bridge), which are no masts
    k = addLandmarkLamps(this.pools, this.glows, world, cx, cz, k, MAX, REACH, LIFT);
    // Shop entrances cast broad, low pools. Their light has no floating
    // lamp head, so only the pool buffer gains instances.
    const heads = k;
    for (const m of world.interiors?.models?.values() ?? []) {
      if (k >= MAX) break;
      const p = m.plan, e = p?.entrance;
      if (!e || m.damaged || !(p.sign || p.brand || p.use === 'retail' || p.use === 'restaurant')) continue;
      const x = e.x + e.nx * 1.05, z = e.z + e.nz * 1.05;
      if (Math.abs(x - cx) > 105 || Math.abs(z - cz) > 105) continue;
      _m.set(e.nz * 5, 0, e.nx * 3.2, x, 0, 1, 0, p.ground + LIFT,
        -e.nx * 5, 0, e.nz * 3.2, z, 0, 0, 0, 1);
      this.pools.setMatrixAt(k, _m);
      this.pools.setColorAt(k++, _c.setRGB(.62, .39, .21));
    }
    for (let i=0; i<k; i++) {
      const m = (i<heads ? this.glows : this.pools).instanceMatrix.array, j = 16*i+12;
      this.heads.setXYZ(i, m[j], m[j+1]+(i<heads ? 0 : 2.4), m[j+2]);
    }
    this.heads.needsUpdate = true;
    this.count = k;
    for (const m of [this.pools, this.glows]) {
      m.count = m === this.pools ? k : heads;
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor.needsUpdate = true;
    }
  }

  // one pool and its glow into instance k; returns k + 1
  _put(k, s) {
    // pool: columns are (along the road) × length, the plane's normal,
    // (across the road) × width; translation is the pool's centre
    const old = Math.hypot(s.x + 95620, s.z + 6180) < 144 && s.pl === PARK_POOL;
    const spread = old ? 2.45 : 1;
    _x.set(s.ax, s.slope, s.az).normalize();
    _z.set(-s.az, 0, s.ax);                  // along × +Y, flat
    _y.crossVectors(_z, _x);
    _m.set(
      _x.x * s.pl * spread, _y.x, _z.x * s.pw * spread, s.x,
      _x.y * s.pl * spread, _y.y, _z.y * s.pw * spread, s.y,
      _x.z * s.pl * spread, _y.z, _z.z * s.pw * spread, s.z,
      0, 0, 0, 1);
    this.pools.setMatrixAt(k, _m);
    _m.makeTranslation(s.hx, s.hy, s.hz);
    this.glows.setMatrixAt(k, _m);
    const t = old ? [1,.455,.12] : s.tint ?? (s.led ? LED : SODIUM);
    // a park lantern is a smaller lamp on a lower post: at a street
    // column's output the ground at its foot was a white spot
    const v = old ? .086 : s.var * (s.pl === PARK_POOL ? 0.7 : 1);
    this.pools.setColorAt(k, _c.setRGB(t[0] * v, t[1] * v, t[2] * v));
    this.glows.setColorAt(k, _c.setRGB(t[0], t[1], t[2]).multiplyScalar(old ? 6 : 1));
    return k + 1;
  }
}

// The road is lit by the fans above. These two cones light walls, cars
// and people ahead of the driver. Three includes the number of visible
// spotlights in its program cache keys. Keep both in the scene from the
// first render, even in daylight, and switch them by intensity only.
const BEAM_BASE = 22;
export function playerHeadlights(scene) {
  const target = new THREE.Object3D();
  target.position.z = -1;
  function lamp() {
    const light = new THREE.SpotLight(0xfff2db, 0, 55, 0.55, 0.45, 1.4);
    light.target = target;
    return light;
  }
  const left = lamp(), right = lamp();
  scene.add(left, right, target);

  return (car, nightK, exposure, dayExposure) => {
    const broken = car?.brokenLamps & 3;
    if (!car || nightK <= 0.3 || broken === 3) {
      left.intensity = right.intensity = 0;
      COVER.uBeamSource.value.z = 0;
      return false;
    }
    // Compensate for the sky's higher night exposure. The starter briefly
    // draws down the battery, without permanently dimming the next frame.
    const level = BEAM_BASE * Math.pow(dayExposure / Math.max(0.1, exposure), 0.8)
      * (car.ignition === 'cranking' ? 0.57 : 1);
    const offset = car.singleLamp ? 0 : LAMP_OFFSET;
    left.intensity = broken & 1 ? 0 : level;
    right.intensity = car.singleLamp || broken & 2 ? 0 : level;

    const sin = Math.sin(car.heading), cos = Math.cos(car.heading);
    const x = car.x - sin * BEAM_NOSE, z = car.z - cos * BEAM_NOSE;
    const y = car.lensY ?? (car.mesh?.position.y ?? 0) + 0.75;
    left.position.set(x - cos * offset, y, z + sin * offset);
    right.position.set(x + cos * offset, y, z - sin * offset);
    target.position.set(car.x - sin * 26, y - 2.2 + 24 * Math.sin(car._gp ?? 0), car.z - cos * 26);
    COVER.uBeamSource.value.set(y, (target.position.y-y)/(26-BEAM_NOSE), (left.intensity+right.intensity)/Math.PI);
    target.updateMatrixWorld();
    return true;
  };
}

// ---- everything that glows, under a night exposure ----
// The same problem as the beams, for every emissive main.js drives by hand.
// Their night values were chosen when the exposure never moved: a lamp head at
// 4.5, a tail lamp at 5.4, a shop sign at full white. Through the night
// exposure (three times the day's) each of them is a white hole with a halo,
// and a red tail lamp is pink. Called once a frame from updateNightLights,
// AFTER the lines that set the old values, this holds each one at a level
// where it is plainly the light source and still has its colour. Lamp heads
// and headlamps stay over linear 1.0, where the bloom finds them.
//   LAMP_HEAD  the luminaire: the brightest thing on the street, a white core
//   HEAD/TAIL  car lamps at midnight; by day main.js's own 1.4 stands
//   SIGN       a backlit fascia holds its DAY brightness to the eye (a little
//              over: it is lit, and the street round it is not)
const LAMP_HEAD = 1.5, CAR_HEAD = 1.3, CAR_TAIL = 0.62, CAR_DAY = 1.4, SIGN_POW = 0.82;
export function nightLevels(mats, lampMats, nightK, exposure, dayExposure) {
  const k = nightK < 0 ? 0 : nightK > 1 ? 1 : nightK;
  if (mats?.lampHead) mats.lampHead.emissiveIntensity = LAMP_HEAD * k;
  if (lampMats?.head) {
    lampMats.head.emissiveIntensity = CAR_DAY + (CAR_HEAD - CAR_DAY) * k;
    lampMats.tail.emissiveIntensity = CAR_DAY + (CAR_TAIL - CAR_DAY) * k;
  }
  // Unlit materials. toneMapped: false does not exempt them from the
  // composite's curve, so they are dimmed in step with the exposure instead: a
  // brake light stays the red it is by day.
  const hold = dayExposure / Math.max(0.1, exposure);
  if (lampMats?.brake) {
    const b = lampMats.brake;
    if (!b.userData.day) b.userData.day = b.color.clone();
    b.color.copy(b.userData.day).multiplyScalar(0.25 + 0.75 * hold);
  }
  if (mats?.doorSign) mats.doorSign.color.setScalar(Math.pow(dayExposure / Math.max(0.1, exposure), SIGN_POW));
}
