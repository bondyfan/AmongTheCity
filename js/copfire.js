// ==========================================================================
// Copfire: police pistol rounds. Real traces that can miss, hit the car you
// are sitting in, or hit you.
//
// A SHOT IS ONE RAY, RESOLVED ON THE FRAME IT IS FIRED. A pistol round covers
// a city block in a tenth of a second, so integrating it as a projectile buys
// nothing but a chance to tunnel through a wall between two frames. What the
// player sees follows the same finite ray. A close pass and a surface
// impact each sound once when the moving tip reaches that point.
//
// Test a clear line before firing, then check the scattered ray against
// the same obstacles as the player's gun. The target is a vertical
// cylinder on foot or the occupied vehicle's actual shell where available.
//
// Use the tuned Gaussian scatter with a small minimum at close range.
// A steady officer can still narrowly miss a stationary player.
//
// DAMAGE. A round that hits you on foot costs HIT_FOOT; one that hits the car
// dents the car's damage figure a little and reaches you CABIN_P of the time.
// Everything goes through vitals.damage(), so armour, regeneration, the death
// card and the hospital all work exactly as for any other injury.
//
// Local only, like the whole pursuit (police.js, DETERMINISM): your heat, your
// police, your bullets. Math.random is allowed here; a test injects `rnd`.
// ==========================================================================

import { trace, pointAt } from './foot-trace.js';
import { fenceHit } from './fence-ray.js';
import { coverHit } from './police-cover.js';
import { openCover } from './cover-pose.js';
import * as THREE from 'three';
import {
  aimSigma, gauss, FOOT_R, FOOT_H, FOOT_CY, CAR_CY, CAR_H,
  HIT_FOOT, HIT_CABIN, CABIN_P,
} from './policetune.js';
import * as VITALS from './vitals.js';
import { WeaponSounds } from './shot-sound.js';
import { PoliceShotAudio } from './police-shot-audio.js';
import { nearPass, PoliceShotFx } from './police-shot-fx.js';
import { takeShot } from './player-hit/feedback.js';

const WALL_STEP = 0.4;          // m between building samples along a shot
const WALL_MAX = 300;            // never more samples than this per shot
const OVERSHOOT = 45;           // m a miss flies on past its target

// ShotFx scatters loose pieces across a vertical rectangle. Use a narrow
// strip on the actual pane, even on a raked screen. Keep it relative to
// the moving strike point until the tracer arrives, not at the firing pose.
function shardStrip(hit) {
  const {anchor,pane,point,object:car}=hit;
  const panel=anchor?.geometry?.userData.panes?.[pane.i];
  if (!panel?.poly?.length) return;
  const side=panel.view==='side';
  const u=hit.localHit.p[side ? 2 : 0];
  const bounds=panel.poly.map(v=>v[0]);
  const left=Math.min(...bounds), right=Math.max(...bounds);
  const hx=Math.min(.48,(right-left)*.36);
  const offset=Math.max(left+hx,Math.min(right-hx,u))-u;
  return {
    hx, hy:panel.view==='top' ? .065 : .105,
    get yaw(){return (car.heading??0)-(side ? Math.PI/2 : 0);},
    get x(){return point.x+offset*Math.cos(this.yaw);},
    get y(){return point.y;},
    get z(){return point.z-offset*Math.sin(this.yaw);},
  };
}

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
    this.feedback = opts.feedback;
    this.rnd = typeof opts.rnd === 'function' ? opts.rnd : Math.random;
    /** Counters for tests and the dev overlay. */
    this.stats = { shots: 0, hitFoot: 0, hitCar: 0, hitCabin: 0, wall: 0, miss: 0, dmg: 0 };
    this.cars = opts.cars;
    this.audio = opts.audio ?? new PoliceShotAudio(this.city);
    this.fx = this.scene ? new PoliceShotFx(this.scene,this.city?.interiors?.dust,this.audio) : null;
  }

  /**
   * Fire one round from (sx, sy, sz) at `tgt`:
   *   { foot: true, x, y, z, speed }           a man on foot (y = his feet)
   *   { foot: false, car, speed }              a car (y from car.y)
   * `moving` is whether the shooter is walking; `acc` the tier's accuracy;
   * `dmgK` the tier's damage factor. Returns 'foot' | 'cabin' | 'car' |
   * 'wall' | 'miss' | 'blocked'. A blocked lane costs no round.
   */
  shoot(sx, sy, sz, tgt, moving, acc = 1, dmgK = 1, cannon = false, cover = null,
    { shooter = cover, shoulder, gunship = false, muzzle } = {}) {
    if (!tgt) return 'miss';
    const foot = !!tgt.foot;
    const car = foot ? null : tgt.car;
    if (!foot && !car) return 'miss';
    let cx = foot ? tgt.x : car.x, cz = foot ? tgt.z : car.z;
    const by = foot ? tgt.y : (car.y ?? 0);
    let cy = by + (foot ? FOOT_CY : CAR_CY);
    let top = FOOT_H, lean = 0;
    // Keep pursuit and arrest at the feet. Only the shot follows the
    // crouch or exposed shoulder, with real geometry still deciding cover.
    const pose = foot && this.player?.cover;
    if (pose) {
      const k = openCover(pose), w = pose.blend;
      const h = (this.player._cit?.headTop ?? 1.76) * (this.player.mesh?.scale.y ?? 1);
      lean = pose.side * .5 * k * w;
      cx += pose.nz * lean;
      cz -= pose.nx * lean;
      const raised = pose.low ? h - .1 : h * .69;
      cy += w * (.65 + (raised - .65)*k - FOOT_CY);
      top += w * (h - (pose.low ? .5 : .41)*(1-k) - (pose.low ? 0 : .21*k) - FOOT_H);
    }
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
    if (this._obstacle(shoulder ?? origin, aim, lane, cars, pose && lane)?.distance < lane) return 'blocked';
    // the aim, thrown off by the Gaussian angle on both axes
    const spread = aimSigma(moving, tgt.speed ?? 0, acc);
    const sig = cannon || gunship ? spread : Math.max(spread,Math.min(.13,(foot ? .21 : .7)/d));
    const yaw = Math.atan2(dx, dz) + gauss(this.rnd) * sig;
    const pitch = Math.asin(dy / d) + gauss(this.rnd) * sig;
    const cp = Math.cos(pitch);
    dx = Math.sin(yaw) * cp; dz = Math.cos(yaw) * cp; dy = Math.sin(pitch);
    const tMax = d + OVERSHOOT;

    const direction = {x:dx,y:dy,z:dz};
    const traceCar = car?.mesh?.userData?.traceCar;
    const part = traceCar?.(car,origin,direction,tMax,origin);
    // A ray through two open windows must not hit an invisible metal box.
    let t = foot
      ? rayCylinder(sx, sy, sz, dx, dy, dz, cx, cz, FOOT_R, by + (lean ? .65 : 0), by + top, tMax)
      : traceCar ? part?.distance ?? -1 : rayCarBox(sx, sy, sz, dx, dy, dz, car, by, tMax);
    if (lean) {
      const legs = rayCylinder(sx, sy, sz, dx, dy, dz, tgt.x, tgt.z, FOOT_R, by, by + .82, tMax);
      if (legs >= 0 && (t < 0 || legs < t)) t = legs;
    }
    let kind = t >= 0 ? (foot ? 'foot' : 'car') : 'miss';
    let end = t >= 0 ? t : tMax;
    let hit = kind === 'car' ? {kind:'car',object:car,material:'metal',anchor:car.mesh,...part} : null;
    const w = this._obstacle(origin,direction,end,cars,pose && d);
    if (w?.distance < end) { kind = 'wall'; end = w.distance; hit = w; }
    if (cover) {
      const stop = coverHit(cover,origin,direction,end);
      if (stop < end) {
        kind = 'wall';
        end = stop;
        hit = {kind:'car',material:'metal',anchor:cover.mesh};
      }
    }

    const st = this.stats;
    st.shots++;
    const ex = sx + dx * end, ey = sy + dy * end, ez = sz + dz * end;
    this.onReport?.(sx,sy,sz,ex,ey,ez);
    if (cannon) this.sounds.cannon(sx,sy,sz);
    else this.audio.report(origin,gunship);
    // Decide penetration once, before queuing a delayed surface sound.
    // The local cabin cue already includes the door's resonance.
    const cabin = kind === 'car' && this.rnd() < (cannon ? 0.65 : CABIN_P);
    if (kind === 'car') {
      // Only mutate the winning pane, after cover and scatter. Reuse the
      // weapon path's per-car geometry and repair state. Its generic damage
      // increment is replaced by the one police round, even on penetration.
      const damage = Math.min(1.2, (car.damage ?? 0) + (cannon ? 0.28 : 0.012));
      if (hit.pane && hit.localHit && hit.apply) {
        const response = hit.apply(hit);
        if (response?.pane) {
          hit.paneStage = response.stage;
          hit.glass = response.glass;
        }
      }
      car.damage = damage;
      if (hit.paneStage) this.city?.carRepairs?.hit(car);
    }
    if (this.fx) {
      // Player injury feedback is handled separately, never as masonry.
      if (hit?.kind === 'head' || hit?.kind === 'body') hit = null;
      if (hit) {
        hit.point = new THREE.Vector3(ex,ey,ez);
        hit.direction = direction;
        if (!hit.anchor?.isObject3D) hit.anchor = null;
        if (hit.paneStage===3) hit.glass ??= shardStrip(hit);
      }
      const pass = kind === 'wall' || kind === 'miss'
        ? nearPass(origin,direction,end,cx,by+(foot ? top - .32 : 1.13),cz) : null;
      // Glass has its own fracture or shatter, including when the same
      // round reaches the driver. Keep suppressing duplicate panel sounds.
      this.fx.fire(origin,direction,end,cabin && !hit?.paneStage ? null : hit,pass,gunship,cannon,muzzle);
    }
    if (kind === 'foot') {
      st.hitFoot++;
      this._hurt(HIT_FOOT, dmgK, origin, { x:ex, y:ey, z:ez });
    } else if (kind === 'car') {
      st.hitCar++;
      if (cabin) {
        kind = 'cabin';
        st.hitCabin++;
        // The tracer stops at the shell. Snapshot the seated body before
        // a fatal hit can detach it from the car in the down callback.
        const rider = car.seats?.[0];
        const chest = rider?._cit?.joints?.()?.chest ??
          rider?.mesh?.localToWorld?.(new THREE.Vector3(0,1.22,0));
        const point = chest ? { x:chest.x, y:chest.y, z:chest.z } : { x:cx, y:cy, z:cz };
        this._hurt(HIT_CABIN, dmgK, origin, point, car);
      }
    } else if (kind === 'wall') st.wall++;
    else st.miss++;
    return kind;
  }

  _hurt(range, k, source, point, car) {
    const v = this.vitals;
    if (!v || typeof v.damage !== 'function') return;
    if (typeof v.down === 'function' && v.down()) return;
    const n = (range[0] + (range[1] - range[0]) * this.rnd()) * (k > 0 ? k : 1);
    this.stats.dmg += n;
    takeShot(v, n, this.feedback, 'police', source, point, car);
  }

  _obstacle(origin, dir, limit, cars, coverAt) {
    const city = this.city;
    if (!city && !cars.length) return null;
    try {
      // The same query used by player weapons, including doors, barriers,
      // glass, passing cars, terrain and bridge decks. Never apply damage.
      const hit = trace(city ?? {}, origin, dir, limit, cars);
      // Check the actual fence near the crouching player. An open gate
      // leaves the grid immediately, even during an existing peek.
      if (coverAt) {
        const start = Math.max(0,coverAt-2);
        const stop = Math.min(hit?.distance ?? limit,coverAt);
        if (start < stop) {
          const t = fenceHit(city,pointAt(origin,dir,start),dir,stop-start);
          if (t != null) return {distance:start+t,kind:'wall',material:'wood'};
        }
      }
      if (hit) return hit;
      if (city?.buildingAt && !city.buildingHitAt) {
        const n = Math.min(WALL_MAX, Math.ceil(limit/WALL_STEP));
        for (let i=1; i<=n; i++) {
          const t = limit*(i-.5)/n;
          if (city.buildingAt(origin.x+dir.x*t, origin.z+dir.z*t)) {
            return {distance:t,kind:'wall',material:'concrete'};
          }
        }
      }
      return null;
    } catch { return {distance:0,kind:'wall',material:'concrete'}; }
  }

  update(dt) {
    if (!this.fx || !(dt > 0)) return;
    this.audio.prepare();
    this.fx.update(dt);
  }

  dispose() {
    this.fx?.dispose();
  }
}

export default Gunfire;
