// ==========================================================================
// Copfire: police pistol rounds. Real traces that can miss, hit the car you
// are sitting in, or hit you.
//
// A SHOT IS ONE RAY, RESOLVED ON THE FRAME IT IS FIRED. A pistol round covers
// a city block in a tenth of a second, so integrating it as a projectile buys
// nothing but a chance to tunnel through a wall between two frames. What the
// player SEES is still a moving thing: a 6 m tracer streak that travels the
// resolved path at TRACER_V (well under the real 360 m/s, so the eye can
// follow it), and stops where the round stopped.
//
// Test a clear line before firing, then check the scattered ray against
// the same obstacles as the player's gun. The target is a vertical
// cylinder on foot or the oriented box of the occupied vehicle.
//
// The scatter is js/policetune.js's Gaussian angle on yaw and on pitch, the
// same distribution its hitChance() integrates, so the hit rate a test
// measures is the hit rate the game plays.
//
// DAMAGE. A round that hits you on foot costs HIT_FOOT; one that hits the car
// dents the car's damage figure a little and reaches you CABIN_P of the time.
// Everything goes through vitals.damage(), so armour, regeneration, the death
// card and the hospital all work exactly as for any other injury.
//
// Local only, like the whole pursuit (police.js, DETERMINISM): your heat, your
// police, your bullets. Math.random is allowed here; a test injects `rnd`.
// ==========================================================================

import { trace } from './foot-trace.js';
import { coverHit } from './police-cover.js';
import * as THREE from 'three';
import {
  aimSigma, gauss, FOOT_R, FOOT_H, FOOT_CY, CAR_CY, CAR_H,
  HIT_FOOT, HIT_CABIN, CABIN_P,
} from './policetune.js';
import * as VITALS from './vitals.js';
import { WeaponSounds } from './shot-sound.js';
import { ARMS } from './armory.js';
import { bulletHitAt } from './audio.js';

const WALL_STEP = 0.4;          // m between building samples along a shot
const WALL_MAX = 300;            // never more samples than this per shot
const OVERSHOOT = 45;           // m a miss flies on past its target
const TRACER_V = 210;           // m/s the drawn streak travels
const TRACER_L = 6;             // m of streak
const TRACERS = 24;
const FLASHES = 6;
const FLASH_T = 0.05;           // s a muzzle flash is up
const CAUSE = 'postřelení';

const _hit = { t: 0, kind: '' };

// The muzzle can already be inside the hit volume after a cancelled
// arrest. Entry is then at zero distance. Only a negative value is a miss.
function rayCylinder(ox, oy, oz, dx, dy, dz, cx, cz, r, y0, y1, tMax) {
  const fx = ox - cx, fz = oz - cz;
  const c = fx * fx + fz * fz - r * r;
  if (c <= 0 && oy >= y0 && oy <= y1) return 0;
  const a = dx * dx + dz * dz;
  if (a < 1e-9) return -1;
  const b = 2 * (fx * dx + fz * dz);
  const disc = b * b - 4 * a * c;
  if (disc < 0) return -1;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  if (!(t > 0) || t > tMax) return -1;
  const y = oy + dy * t;
  return y >= y0 && y <= y1 ? t : -1;
}

// Ray against a car's oriented box (heading h, forward (−sin h, −cos h)).
function rayCarBox(ox, oy, oz, dx, dy, dz, car, y0, tMax) {
  const h = car.heading ?? 0;
  const fx = -Math.sin(h), fz = -Math.cos(h);     // forward
  const rx = -fz, rz = fx;                        // right (cos h, −sin h)
  const px = ox - car.x, pz = oz - car.z;
  // local coords: a along forward, b along right, y up
  const oa = px * fx + pz * fz, ob = px * rx + pz * rz, oyl = oy - y0;
  const da = dx * fx + dz * fz, db = dx * rx + dz * rz;
  const hl = (car.len ?? 4.4) / 2, hw = (car.wid ?? 1.8) / 2;
  let t0 = 0, t1 = tMax;
  const slab = (o, d, lo, hi) => {
    if (Math.abs(d) < 1e-9) return o >= lo && o <= hi;
    let ta = (lo - o) / d, tb = (hi - o) / d;
    if (ta > tb) { const s = ta; ta = tb; tb = s; }
    if (ta > t0) t0 = ta;
    if (tb < t1) t1 = tb;
    return t0 <= t1;
  };
  if (!slab(oa, da, -hl, hl)) return -1;
  if (!slab(ob, db, -hw, hw)) return -1;
  if (!slab(oyl, dy, 0.25, CAR_H)) return -1;
  return t0;
}

export class Gunfire {
  /**
   * { scene, city, vitals, rnd }. All optional. `scene` null (a test) means no
   * tracers and no flashes, every other line runs. `city` blocks rounds with
   * buildingAt(x, z); `vitals` defaults to the game's module.
   */
  constructor(opts = {}) {
    this.scene = opts.scene ?? null;
    this.city = opts.city ?? null;
    this.sounds = new WeaponSounds(this.city);
    this.vitals = opts.vitals ?? VITALS;
    this.rnd = typeof opts.rnd === 'function' ? opts.rnd : Math.random;
    /** Counters for tests and the dev overlay. */
    this.stats = { shots: 0, hitFoot: 0, hitCar: 0, hitCabin: 0, wall: 0, miss: 0, dmg: 0 };
    this.cars = opts.cars;
    this._tr = [];
    this._fl = [];
    this._built = false;
  }

  /**
   * Fire one round from (sx, sy, sz) at `tgt`:
   *   { foot: true, x, y, z, speed }           a man on foot (y = his feet)
   *   { foot: false, car, speed }              a car (y from car.y)
   * `moving` is whether the shooter is walking; `acc` the tier's accuracy;
   * `dmgK` the tier's damage factor. Returns 'foot' | 'cabin' | 'car' |
   * 'wall' | 'miss' | 'blocked'. A blocked lane costs no round.
   */
  shoot(sx, sy, sz, tgt, moving, acc = 1, dmgK = 1, cannon = false, cover = null, { shooter = cover, shoulder } = {}) {
    if (!tgt) return 'miss';
    const foot = !!tgt.foot;
    const car = foot ? null : tgt.car;
    if (!foot && !car) return 'miss';
    const cx = foot ? tgt.x : car.x, cz = foot ? tgt.z : car.z;
    const by = foot ? tgt.y : (car.y ?? 0);
    const cy = by + (foot ? FOOT_CY : CAR_CY);
    let dx = cx - sx, dy = cy - sy, dz = cz - sz;
    const d = Math.hypot(dx, dy, dz);
    if (!(d > 1e-6)) return 'blocked';
    // Check the intended shot before committing a round. A second trace
    // below stops a scattered round that would clip a different obstacle.
    const cars = this.cars?.().filter(c => c !== shooter && c !== car) ?? [];
    const origin = { x:sx, y:sy, z:sz };
    const aim = { x:dx/d, y:dy/d, z:dz/d };
    // A close wall or door can be between the officer and the muzzle.
    const lane = shoulder ? d + Math.hypot(sx-shoulder.x, sy-shoulder.y, sz-shoulder.z) : d;
    if (this._obstacle(shoulder ?? origin, aim, lane, cars) < lane) return 'blocked';
    // the aim, thrown off by the Gaussian angle on both axes
    const sig = aimSigma(moving, tgt.speed ?? 0, acc);
    const yaw = Math.atan2(dx, dz) + gauss(this.rnd) * sig;
    const pitch = Math.asin(dy / d) + gauss(this.rnd) * sig;
    const cp = Math.cos(pitch);
    dx = Math.sin(yaw) * cp; dz = Math.cos(yaw) * cp; dy = Math.sin(pitch);
    const tMax = d + OVERSHOOT;

    let t = foot
      ? rayCylinder(sx, sy, sz, dx, dy, dz, cx, cz, FOOT_R, by, by + FOOT_H, tMax)
      : rayCarBox(sx, sy, sz, dx, dy, dz, car, by, tMax);
    let kind = t >= 0 ? (foot ? 'foot' : 'car') : 'miss';
    let end = t >= 0 ? t : tMax;
    // a wall in between stops it, whether it would have hit or not
    const w = this._obstacle(origin, { x:dx, y:dy, z:dz }, end, cars);
    if (w < end) { kind = 'wall'; end = w; }
    // A round thrown low by scatter can still clip the patrol car.
    if (cover) {
      const stop = coverHit(cover, { x: sx, y: sy, z: sz }, { x: dx, y: dy, z: dz }, end);
      if (stop < end) { kind = 'wall'; end = stop; }
    }
    // the ground stops a low miss too: a flat plane at the target's feet
    if (kind === 'miss' && dy < 0) {
      const tg = (by - sy) / dy;
      if (tg > 0 && tg < end) end = tg;
    }

    const st = this.stats;
    st.shots++;
    const ex = sx + dx * end, ey = sy + dy * end, ez = sz + dz * end;
    if (cannon) this.sounds.cannon(sx,sy,sz);
    else this.sounds.fire(ARMS[1],{x:sx,y:sy,z:sz},false,true);
    if (kind === 'foot') {
      st.hitFoot++;
      this._hurt(HIT_FOOT, dmgK);
      bulletHitAt(ex, ez, false, 0.8);
    } else if (kind === 'car') {
      st.hitCar++;
      car.damage = Math.min(1.2, (car.damage ?? 0) + (cannon ? 0.28 : 0.012));
      bulletHitAt(ex, ez, true, 1);
      if (this.rnd() < (cannon ? 0.65 : CABIN_P)) { kind = 'cabin'; st.hitCabin++; this._hurt(HIT_CABIN, dmgK); }
    } else if (kind === 'wall') {
      st.wall++;
      bulletHitAt(ex, ez, false, 0.7);
    } else st.miss++;
    this._tracer(sx, sy, sz, ex, ey, ez, end);
    this._flash(sx, sy, sz, cannon ? 3.5 : 0.55);
    if (cannon && kind !== 'miss') this._flash(ex, ey, ez, 2.4);
    return kind;
  }

  _hurt(range, k) {
    const v = this.vitals;
    if (!v || typeof v.damage !== 'function') return;
    if (typeof v.down === 'function' && v.down()) return;
    const n = (range[0] + (range[1] - range[0]) * this.rnd()) * (k > 0 ? k : 1);
    this.stats.dmg += n;
    v.damage(n, CAUSE);
  }

  _obstacle(origin, dir, limit, cars) {
    const city = this.city;
    if (!city && !cars.length) return Infinity;
    try {
      // The same query used by player weapons, including doors, barriers,
      // glass, passing cars, terrain and bridge decks. Never apply damage.
      const hit = trace(city ?? {}, origin, dir, limit, cars);
      if (hit) return hit.distance;
      if (city?.buildingAt && !city.buildingHitAt) {
        const n = Math.min(WALL_MAX, Math.ceil(limit/WALL_STEP));
        for (let i=1; i<=n; i++) {
          const t = limit*(i-.5)/n;
          if (city.buildingAt(origin.x+dir.x*t, origin.z+dir.z*t)) return t;
        }
      }
      return Infinity;
    } catch { return 0; }
  }

  // ---------------------------------------------------------------- look --

  _build() {
    if (this._built || !this.scene || typeof this.scene.add !== 'function') return false;
    this._built = true;
    // Tracers: ONE LineSegments for all of them, so a firefight is one draw
    // call. Additive, so fading a streak is just darkening its colour.
    const pos = new Float32Array(TRACERS * 6);
    const col = new Float32Array(TRACERS * 6);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this._lines = new THREE.LineSegments(g, m);
    this._lines.frustumCulled = false;
    this._lines.renderOrder = 3;
    this.scene.add(this._lines);
    for (let i = 0; i < TRACERS; i++) {
      this._tr.push({ life: 0, t: 0, L: 0, x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0 });
    }
    // Muzzle flashes: a radial DataTexture (no canvas, no asset) on sprites.
    const N = 32, px = new Uint8Array(N * N * 4);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const u = (i + 0.5) / N * 2 - 1, v = (j + 0.5) / N * 2 - 1;
      const r = Math.sqrt(u * u + v * v);
      const star = Math.max(0, 1 - Math.min(Math.abs(u), Math.abs(v)) * 6) * Math.max(0, 1 - r);
      const a = Math.min(1, Math.max(0, 1 - r) ** 2.2 * 1.4 + star * 0.8);
      const k = (j * N + i) * 4;
      px[k] = 255; px[k + 1] = 214; px[k + 2] = 140; px[k + 3] = (a * 255) | 0;
    }
    const tex = new THREE.DataTexture(px, N, N);
    tex.needsUpdate = true;
    for (let i = 0; i < FLASHES; i++) {
      const sm = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0 });
      const s = new THREE.Sprite(sm);
      s.visible = false;
      s.scale.setScalar(0.55);
      this.scene.add(s);
      this._fl.push({ s, sm, t: 0 });
    }
    return true;
  }

  _tracer(sx, sy, sz, ex, ey, ez, L) {
    if (!this._build() && !this._built) return;
    let r = null;
    for (let i = 0; i < this._tr.length && !r; i++) if (this._tr[i].life <= 0) r = this._tr[i];
    if (!r) r = this._tr[0];
    const inv = L > 1e-6 ? 1 / L : 0;
    r.x = sx; r.y = sy; r.z = sz;
    r.dx = (ex - sx) * inv; r.dy = (ey - sy) * inv; r.dz = (ez - sz) * inv;
    r.L = L; r.t = 0; r.life = L / TRACER_V + 0.06;
  }

  _flash(x, y, z, size) {
    if (!this._built) return;
    let f = null;
    for (let i = 0; i < this._fl.length && !f; i++) if (this._fl[i].t <= 0) f = this._fl[i];
    if (!f) f = this._fl[0];
    f.t = f.duration = size > 1 ? 0.15 : FLASH_T;
    f.s.scale.setScalar(size);
    f.s.position.set(x, y, z);
    f.s.material.rotation = this.rnd() * Math.PI;
    f.sm.opacity = 1;
    f.s.visible = true;
  }

  /** Advance the drawn streaks and flashes. Cheap and allocation free. */
  update(dt) {
    if (!this._built || !(dt > 0)) return;
    const pos = this._lines.geometry.attributes.position;
    const col = this._lines.geometry.attributes.color;
    const P = pos.array, C = col.array;
    for (let i = 0; i < this._tr.length; i++) {
      const r = this._tr[i], k = i * 6;
      if (r.life <= 0) {
        if (C[k] !== 0 || C[k + 3] !== 0) for (let j = 0; j < 6; j++) C[k + j] = 0;
        continue;
      }
      r.t += dt; r.life -= dt;
      let head = r.t * TRACER_V;
      if (head > r.L) head = r.L;
      let tail = head - TRACER_L;
      if (tail < 0) tail = 0;
      P[k] = r.x + r.dx * tail; P[k + 1] = r.y + r.dy * tail; P[k + 2] = r.z + r.dz * tail;
      P[k + 3] = r.x + r.dx * head; P[k + 4] = r.y + r.dy * head; P[k + 5] = r.z + r.dz * head;
      const fade = r.life > 0 ? Math.min(1, r.life * 12) : 0;
      // tail dim, head bright: the streak reads as moving even when paused
      C[k] = 0.35 * fade; C[k + 1] = 0.22 * fade; C[k + 2] = 0.08 * fade;
      C[k + 3] = 1.6 * fade; C[k + 4] = 1.25 * fade; C[k + 5] = 0.6 * fade;
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
    for (let i = 0; i < this._fl.length; i++) {
      const f = this._fl[i];
      if (f.t <= 0) continue;
      f.t -= dt;
      if (f.t <= 0) { f.s.visible = false; f.sm.opacity = 0; } else f.sm.opacity = f.t / f.duration;
    }
  }

  dispose() {
    if (this._lines) {
      this._lines.parent?.remove(this._lines);
      this._lines.geometry.dispose();
      this._lines.material.dispose();
    }
    this._fl[0]?.sm.map.dispose();
    for (const f of this._fl) { f.s.parent?.remove(f.s); f.sm.dispose(); }
    this._fl.length = 0; this._tr.length = 0; this._built = false;
  }
}

export default Gunfire;
