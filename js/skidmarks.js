// ---- skidmarks.js: the road remembers -------------------------------------
// "Když se dělá smyk … ať to dělá nějaké jako rýhy prostě do toho asfaltu, do
// té země." Rubber laid down by a sliding tyre, and a torn-up gouge when the
// same slide happens on dirt.
//
// Shape: ONE mesh, one preallocated indexed BufferGeometry, a ring of quads.
// Every quad is a short strip of one wheel's track — previous contact point to
// current, widened to the tyre. That is the navline.js idiom (a ribbon cut once
// at maximum size, drawn through setDrawRange, faded through a per-vertex RGBA
// attribute) rather than the pedestrians.js blood idiom (a pool of discs with a
// SHARED material), and the reason is that a shared material's opacity fades
// every decal at once — pedestrians.js hit that exact wall with corpses and had
// to sink them into the ground instead of fading them. Per-vertex alpha fades
// each strip on its own clock.
//
// Four independent tracks, not one: a car in a slide has its front wheels
// pointed somewhere quite different from its rears, and two parallel lines
// where there should be four crossing arcs is most of what makes a skid mark
// read as a skid mark.
//
// The pool cap IS the memory bound. Nothing else reclaims these — city.js
// unloads only the chunks in its own `built` map, so a decal added to the scene
// outlives the street it was painted on (which is what we want; it also means
// an unbounded emitter would leak forever).

import * as THREE from 'three';
import { SLIP_MARK } from './vehicles.js';
import { U as carUniforms } from './carpaint.js';
import { climate } from './climate.js';
import { SnowTyres, tyreHalfWidth } from './snow-tyres.js';
import { GroundContact, wheelPoint, smooth } from './ground-contact.js';
import { looseSoil, earth, rubber, imprintBlend, imprintMap } from './tyre-imprint.js';
import { offroadWheels } from './offroad-contact.js';
import { TyreDebris } from './tyre-debris.js';
import { TyreSmoke, rubberContact } from './tyre-smoke.js';
import { YZ } from './motocross/spec.js';

const QUADS = 2400;           // ring size: 4 wheels × 600 segments each
const SEG = 0.34;             // m of travel per quad — finer than this and a
                              // 90° corner still looks smooth, coarser and the
                              // arc facets visibly
const GAP = 2.2;              // m: further than this since the last point and
                              // the strip is broken rather than bridged (the
                              // car was airborne, teleported, or re-seated)
// Three minutes, not forty seconds. Measured on screen, a mark laid at the old
// life was gone before the player could turn round and look at it — and leaving
// a trace of what you just did is most of the point of leaving one at all.
const LIFE = 180;             // s at full strength…
const FADE = 45;              // …then this long fading out
const SHADE_HZ = 5;           // per-vertex alpha refresh rate — see _fade()

// Accumulate changes through all substeps until Three uploads the attribute.
// One reusable range per attribute, including while WebGL is inactive.
function dirty(attr, first, end) {
  const range = attr.updateRanges[0];
  if (range) {
    end = Math.max(end,range.start+range.count);
    first = Math.min(first,range.start);
  } else attr.updateRanges.push(attr.tyreRange);
  attr.tyreRange.start = first;
  attr.tyreRange.count = end-first;
  attr.needsUpdate = true;
}

export class SkidMarks {
  constructor(scene) {
    const g = new THREE.BufferGeometry();
    this._pos = new Float32Array(QUADS * 4 * 3);
    this._col = new Float32Array(QUADS * 4 * 4);       // RGBA; A is the fade
    this._uv = new Float32Array(QUADS * 8);
    g.setAttribute('uv', new THREE.BufferAttribute(this._uv, 2));
    const idx = new Uint16Array(QUADS * 6);
    for (let q = 0; q < QUADS; q++) {
      const o = q * 6, v = q * 4;
      idx[o] = v; idx[o + 1] = v + 1; idx[o + 2] = v + 2;
      idx[o + 3] = v; idx[o + 4] = v + 2; idx[o + 5] = v + 3;
    }
    g.setAttribute('position', new THREE.BufferAttribute(this._pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this._col, 4));
    for (const attr of Object.values(g.attributes)) {
      attr.setUsage(THREE.DynamicDrawUsage);
      attr.tyreRange = {start:0,count:0};
    }
    g.userData.tyreRing = {written:0, revision:0};
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.setDrawRange(0, 0);
    this._geo = g;
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
      ...imprintBlend, map: imprintMap(), vertexColors: true, transparent: true,
      depthWrite: false,        // a decal must never occlude anything…
      toneMapped: false, fog: false,
      side: THREE.DoubleSide,   // seen from a flyover it is still a skid mark
    }));
    this.mesh.material.forceSinglePass = true;
    this.mesh.material.onBeforeCompile = shader => {
      shader.uniforms.uCarNight = carUniforms.uCarNight;
      shader.fragmentShader = 'uniform float uCarNight;\n' + shader.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          diffuseColor.a *= 1. - .35 * uCarNight;`);
    };
    this.mesh.name = 'skidmarks';   // findable from the console; the scene is
                                    // full of vertex-coloured meshes and
                                    // fishing for one by vertex count picks a
                                    // building chunk about as often as this
    // The ring wanders with the player and the bound would be recomputed on
    // every emit for nothing.
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;      // over the road, under the nav line (3)
    scene.add(this.mesh);

    this._n = 0;                    // quads written, until the ring wraps
    this._head = 0;                 // next quad to overwrite
    this._born = new Float32Array(QUADS);   // age clock per quad
    this._a0 = new Float32Array(2*QUADS);
    this._alpha = new Float32Array(4);
    this._length = new Float64Array(4);
    this._erosion = new Float32Array(QUADS);
    this._rain = 0;
    this._loose = new Uint8Array(4);
    this._patch = new GroundContact();
    this.debris = new TyreDebris(scene);
    this.smoke = new TyreSmoke(scene);
    this._point = {};
    this._t = 0;                    // our own seconds, so a paused tab does
                                    // not age forty seconds of rubber at once
    this._fadeT = 0;
    // Per-wheel last contact point: x, z, y, and whether it is live at all.
    this._wx = new Float64Array(4);
    this._wz = new Float64Array(4);
    this._wy = new Float32Array(4);
    this._live = [false, false, false, false];
    // …and the two EDGE vertices the last quad ended on. Emitting each quad
    // with its own freshly-computed perpendicular looked right in a straight
    // line and fell apart in a spin: the travel direction swings several
    // degrees per quad, so consecutive quads splay and leave wedge-shaped holes
    // between them — on screen, a dotted line of slabs instead of a track.
    // Carrying the previous edge forward makes the seam exact by construction,
    // which is the same reason navline.js builds its ribbon from a shared spine.
    this._el = new Float64Array(12);   // left  edge: x,y,z per wheel
    this._er = new Float64Array(12);   // right edge: x,y,z per wheel
    this._edge = [false, false, false, false];
  }

  /**
   * Called once per frame with the player's car (or null on foot / in the air).
   * Emission is gated on DISTANCE, never on frames: stepGame sub-steps up to
   * twenty times per rendered frame after a hidden tab, and a per-frame emitter
   * would lay twenty quads on the same square metre.
   */
  update(dt, car, world, bike = null) {
    this._t += dt;
    this._rain += dt*(climate.rain || 0);
    if (dt > 0) this._fade(dt);
    const vehicle = car ?? bike;
    const contacts = offroadWheels(vehicle);
    if (this._vehicle !== vehicle || this._world !== world || this._contacts !== contacts.length) {
      this._lift();
      this._vehicle = vehicle;
      this._contacts = contacts.length;
      this._world = world;
      this._patch.time = 0;
      if (car) this._width = tyreHalfWidth(car);
    }
    if (!this.snow && climate.snow > .05 && (car || bike)) this.snow = new SnowTyres(this.mesh.parent);
    const cover = this.snow?.update(dt, car, world, climate.snow, car ? null : bike, contacts) ?? 0;
    this.debris.step(dt,vehicle,world,contacts,this.snow?.mask ?? 0);
    this.smoke.step(dt,car,contacts,this.debris.paths,climate,world);
    this._rubber(contacts.length ? vehicle : car, world, dt, contacts);
    return cover;
  }

  _rubber(car, world, dt, contacts) {
    if (!car || car.air > 0 || dt > .21) { this._lift(); return; }
    if (!(dt > 0)) return;
    const wet = smooth(.25, .92, climate.wet - .43*climate.snow);
    const bike = contacts.length === 2;
    const speed = Math.abs(car.vGround ?? car.speed ?? car.v ?? 0);
    const loose = car._roadContact?.loose ?? car.offroad ?? 0;
    const roll = wet > 0 && speed > .1 && (loose > .1 || car._ride?.active);
    const slipF = car.slipF ?? 0, slipR = car.slipR ?? 0;
    if (!contacts.length && !roll && slipF < SLIP_MARK && slipR < SLIP_MARK) { this._lift(); return; }
    const rx = Math.cos(car.heading), rz = -Math.sin(car.heading);
    // Passengers and older traffic proxies have no physics cache.
    if (!contacts.length) this._patch.prepare(world, car.x, car.z, dt);
    for (let i=0; i<(contacts.length || 4); i++) {
      const path = contacts.length ? this.debris.paths[i] : null;
      const slip = bike ? 0 : i < 2 ? slipF : slipR;
      // Free rolling cuts blades but doesn't carve a continuous rut into dry soil.
      const disturbed = path && path.soil && (wet || contacts[i].mud>.11 ||
        contacts[i].slip>.10 || car._serviceBrake>.18);
      if (path ? !path.live || !path.load || (!disturbed && slip < SLIP_MARK)
        : (!roll && slip < SLIP_MARK) || (this.snow?.mask & (1 << i))) {
        this._live[i] = false;
        continue;
      }
      if (path?.start) this._live[i] = false;
      const p = contacts[i] ?? this._point;
      if (!path) wheelPoint(p,car,i,rx,rz);
      const {x,z} = p;
      // Stamp one tyre-sized patch per spinning rear wheel. With no
      // displacement there is no ribbon direction, and no new strip to add.
      if (i>=2 && car._drift?.burn && path && rubberContact(p) && !path.soil) {
        if (!this._live[i] && car._drift.spin > 5) {
          const dx = rz * .18, dz = -rx * .18;
          this._wx[i] = x-dx; this._wz[i] = z-dz;
          this._wy[i] = p.y + (p.id == null ? .035 : .014);
          this._live[i] = true; this._edge[i] = false; this._loose[i] = 0;
          this._length[i] = 0; this._alpha[i] = .75;
          const e = i * 3, ax = rx*this._width, az = rz*this._width;
          this._el[e] = x-dx-ax; this._el[e+1] = this._wy[i]; this._el[e+2] = z-dz-az;
          this._er[e] = x-dx+ax; this._er[e+1] = this._wy[i]; this._er[e+2] = z-dz+az;
          this._quad(e,x+dx-ax,this._wy[i],z+dz-az,x+dx+ax,this._wy[i],z+dz+az,.75,false,.36);
          this._wx[i] = x; this._wz[i] = z;
        }
        continue;
      }
      const dx = x - this._wx[i], dz = z - this._wz[i];
      const d2 = dx*dx + dz*dz;
      if (this._live[i] && d2 < SEG*SEG) continue;
      if (!path && !this._patch.read(p,world,car,x,z)) { this._live[i] = false; continue; }

      const soil = path ? path.soil : looseSoil(p,loose);
      const soft = soil > 0;
      if (!soft && slip < SLIP_MARK) { this._live[i] = false; continue; }
      const y = p.y + (p.id == null ? .035 : .014);
      const d = Math.sqrt(d2);
      if (!this._live[i] || d > GAP || Math.abs(y-this._wy[i]) > .15+.7*d || this._loose[i] !== +soft) {
        this._wx[i] = x; this._wz[i] = z; this._wy[i] = y;
        this._live[i] = true; this._edge[i] = false;
        this._loose[i] = +soft;
        this._alpha[i] = 0;
        this._length[i] = (x*.317+z*.619+i*.23)%1;
        continue;
      }
      const scrub = Math.max(p.slip ?? 0, Math.min(1,slip/4));
      const braking = (car._serviceBrake || 0)*smooth(.12,7,speed);
      const load = Math.max(scrub,braking*.77);
      const half = bike ? (i ? YZ.rearHalf : YZ.frontHalf)*(car.scale ?? 1) : this._width;
      const width = half * (soft ? 1.39 + .25*load : 1.19);
      const px = (-dz / d) * width, pz = (dx / d) * width;
      const tilt = px*(p.sx ?? 0) + pz*(p.sz ?? 0);
      const e = i * 3;
      if (!this._edge[i]) {
        this._el[e] = this._wx[i] - px; this._el[e+1] = this._wy[i]-tilt; this._el[e+2] = this._wz[i] - pz;
        this._er[e] = this._wx[i] + px; this._er[e+1] = this._wy[i]+tilt; this._er[e+2] = this._wz[i] + pz;
        this._edge[i] = true;
      }
      // Gentle compression when rolling, then more pore water and soil
      // displaced as a wheel locks. Let the track ease out with speed.
      const damp = path ? .26*wet+.74*p.mud : wet;
      const weight = path ? Math.min(1.2,path.load)*(bike && !i ? .52 : 1) : 1;
      const a = soft ? Math.min(.76,weight*soil*((path ? .13 : 0) + .25*damp*smooth(.1,2,speed) + (.39+.28*damp)*load))
        : .85 * (.42 + .58 * Math.min(1,slip/8));
      this._quad(e,x-px,y-tilt,z-pz,x+px,y+tilt,z+pz,a,soft,d);
      this._wx[i] = x; this._wz[i] = z; this._wy[i] = y;
    }
  }

  _lift() {
    this._live.fill(false);
    this._patch.time = 0;
  }

  /** One ribbon segment: the previous quad's two edge vertices (kept in
   *  _el/_er at offset e) plus the two new ones, wound round the perimeter. The
   *  new pair becomes the next segment's start, so the seam is shared rather
   *  than merely coincident and no rounding can open a gap in it. */
  _quad(e, lx, ly, lz, rx, ry, rz, a, soft, distance) {
    const q = this._head;
    this._head = (q + 1) % QUADS;
    if (this._n < QUADS) this._n = Math.max(this._n, q + 1);
    this._born[q] = this._t;
    const i = e/3;
    this._a0[2*q] = this._alpha[i];
    this._a0[2*q+1] = this._alpha[i] = a;
    this._erosion[q] = soft ? this._rain : -1;
    const uv = this._uv;
    const u = soft ? .5 : 0;
    const start = this._length[i];
    const end = this._length[i] = start + distance/2.4;
    const t = q*8;
    uv[t] = uv[t+6] = u;
    uv[t+2] = uv[t+4] = u+.5;
    uv[t+1] = uv[t+3] = start;
    uv[t+5] = uv[t+7] = end;
    const p = this._pos, c = this._col, el = this._el, er = this._er;
    // At Pindula, storing absolute X as a float moves an edge in 16 mm
    // steps. Keep the active ribbon local, including after a long drive.
    const origin=this.mesh.position;
    if (Math.abs(lx-origin.x)>1024 || Math.abs(lz-origin.z)>1024) {
      const ox=Math.round(lx/1024)*1024, oz=Math.round(lz/1024)*1024;
      for (let j=0; j<this._n*12; j+=3) {
        p[j]+=origin.x-ox;
        p[j+2]+=origin.z-oz;
      }
      origin.set(ox,0,oz);
      dirty(this._geo.attributes.position,0,this._n*12);
      this._geo.userData.tyreRing.revision++;
    }
    let o = q * 12;
    p[o] = el[e]-origin.x; p[o + 1] = el[e + 1]; p[o + 2] = el[e + 2]-origin.z;
    p[o + 3] = er[e]-origin.x; p[o + 4] = er[e + 1]; p[o + 5] = er[e + 2]-origin.z;
    p[o + 6] = rx-origin.x; p[o + 7] = ry; p[o + 8] = rz-origin.z;
    p[o + 9] = lx-origin.x; p[o + 10] = ly; p[o + 11] = lz-origin.z;
    el[e] = lx; el[e + 1] = ly; el[e + 2] = lz;
    er[e] = rx; er[e + 1] = ry; er[e + 2] = rz;
    const col = soft ? earth : rubber;
    o = q * 16;
    for (let v = 0; v < 4; v++) {
      c[o + v * 4] = col[0]; c[o + v * 4 + 1] = col[1];
      c[o + v * 4 + 2] = col[2]; c[o + v * 4 + 3] = this._a0[2*q+(v>>1)];
    }
    dirty(this._geo.attributes.uv,q*8,q*8+8);
    dirty(this._geo.attributes.position,q*12,q*12+12);
    dirty(this._geo.attributes.color,q*16,q*16+16);
    this._geo.userData.tyreRing.written+=4;
    this._geo.setDrawRange(0, this._n * 6);
  }

  // Age every live quad's alpha. Throttled to SHADE_HZ because the whole point
  // of a long life is that nothing visibly changes inside one frame, and
  // re-uploading 150 kB of vertex colour sixty times a second to move an alpha
  // by 0.0004 is the kind of thing that shows up in a profile and nowhere else.
  _fade(dt) {
    this._fadeT += dt;
    if (this._fadeT < 1 / SHADE_HZ || !this._n) return;
    this._fadeT = 0;
    const c = this._col;
    let any = false;
    for (let q = 0; q < this._n; q++) {
      // Rain erodes loose edges faster. Keep dry asphalt's original life.
      const rain = this._erosion[q] < 0 ? 0 : this._rain - this._erosion[q];
      const age = this._t - this._born[q] + rain*5;
      if (age <= LIFE) continue;
      const k = 1 - smooth(LIFE, LIFE+FADE, age);
      const o = q*16;
      const a = Math.fround(this._a0[2*q]*k), b = Math.fround(this._a0[2*q+1]*k);
      if (c[o+3] === a && c[o+11] === b) continue;
      c[o+3] = c[o+7] = a;
      c[o+11] = c[o+15] = b;
      any = true;
    }
    if (any) {
      dirty(this._geo.attributes.color,0,this._n*16);
      this._geo.userData.tyreRing.revision++;
    }
  }

  dispose() {
    this.debris.dispose();
    this.smoke.dispose();
    this.snow?.dispose();
    this.mesh.parent?.remove(this.mesh);
    this._geo.dispose();
    this.mesh.material.map.dispose();
    this.mesh.material.dispose();
  }
}
