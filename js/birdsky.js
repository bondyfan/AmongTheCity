// ---- birdsky.js: the flocks that only pass overhead ---------------------------
// The closed-form flights of js/birdsites.js (skyFlight), given rows in the one
// bird mesh while they are near enough to be seen. Nothing here is simulated:
// a bird is where the shared clock says it is, so every player sees the same
// crows cross the same street at the same moment.

import { CHUNK } from './config.js';
import { SPECIES, SKY_CELL, SKY_T, skyFlight, skyBirdAt, hash32, rnd01, dayK } from './birdsites.js';
import { MODE } from './birdflight.js';
import { updateTynFlock } from './landmarks-tyn-flock.js';
import { urbanOf } from './birdperches.js';

const SEE_R = 300, LOSE_R = 340;       // a passing flock has rows inside SEE_R of the player
const MAX_SKY = 40;                    // rows the sky may hold at once
const TERRITORY = 246, MAX_RAPTORS = 4;
const TAU = Math.PI * 2;
const _o = { x: 0, y: 0, z: 0 };

export class BirdSky {
  constructor(owner, env) {
    this.o = owner; this.env = env;
    this.flights = new Map();          // "ci,cj,slot" -> flight (null: that slot is empty)
    this.raptors = new Map();
    this._t = 0; this._lookT = 0; this.rows = 0;
  }

  _ctx(ci, cj) {
    const x = (ci + 0.5) * SKY_CELL, z = (cj + 0.5) * SKY_CELL;
    const cell = this.env.city?.chunkIndex?.get(Math.floor(x / CHUNK) + ',' + Math.floor(z / CHUNK));
    return { urban: cell ? urbanOf(cell) : 0.3, water: (cell?.water?.length ?? 0) > 0, hour: this.env.hourOf?.() ?? 12 };
  }

  _look(t, fx, fz) {
    const ci = Math.floor(fx / SKY_CELL), cj = Math.floor(fz / SKY_CELL), slot = Math.floor(t / SKY_T);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (let s = slot - 2; s <= slot; s++) {
      const key = i + ',' + j + ',' + s;
      if (this.flights.has(key)) continue;
      const f = skyFlight(i, j, s, this._ctx(i, j));
      if (f) { f.birds = null; f.sp = SPECIES[f.species]; f.gy = this.env.world?.terrain?.heightAt(f.x0 + f.dx * 300, f.z0 + f.dz * 300) ?? 0; }
      this.flights.set(key, f);
    }
    for (const [key, f] of this.flights) {
      const s = +key.slice(key.lastIndexOf(',') + 1);
      if (s < slot - 3 || (f && t > f.t0 + f.dur)) { if (f?.birds) this._drop(f); this.flights.delete(key); continue; }
      if (!f || t < f.t0) continue;
      // rows while the flock is near enough to be more than nothing
      const u = (t - f.t0) * f.speed, d = Math.hypot(f.x0 + f.dx * u - fx, f.z0 + f.dz * u - fz);
      if (!f.birds && d < SEE_R && this.rows + f.n <= MAX_SKY && this.o.live.length + f.n <= this.o.mesh.instanceMatrix.count) {
        f.birds = [];
        for (let i = 0; i < f.n; i++) {
          const b = { id: 's:' + f.seed + ':' + i, sky: true, mode: MODE.FLY, x: 0, y: 0, z: 0, yaw: Math.atan2(-f.dx, -f.dz), pitch: 0, bank: 0,
            phase: rnd01(hash32(f.seed, i, 9)) * TAU, spread: 1, amp: f.sp.amp * 0.8, seed: rnd01(hash32(f.seed, i, 8)) };
          f.birds.push(this.o._add(b, f.sp, f.sp.tints[hash32(f.seed, i, 7) % f.sp.tints.length]));
        }
        this.rows += f.n;
      } else if (f.birds && d > LOSE_R) this._drop(f);
    }
  }

  _drop(f) {
    for (const b of f.birds) this.o._remove(b);
    this.rows -= f.birds.length;
    f.birds = null;
  }

  // A solitary bird circles a stand of trees. Probe the measured canopy
  // rather than labelling every field outside a city as woodland.
  _woods(fx, fz) {
    const world = this.env.world;
    if (!world?.canopy?.heightAt) return;
    const light = dayK(this.env.hourOf?.() ?? 12) * this.o.density;
    for (const [seed, b] of this.raptors) {
      if (Math.hypot(fx - b.cx, fz - b.cz) > LOSE_R || rnd01(seed) >= .64 * light) {
        this.raptors.delete(seed);
        this.o._remove(b);
        this.rows--;
      }
    }
    if (light <= 0) return;
    const ci = Math.floor(fx / TERRITORY), cj = Math.floor(fz / TERRITORY);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
      if (this.raptors.size >= MAX_RAPTORS || this.o.live.length >= this.o.mesh.instanceMatrix.count) return;
      const seed = hash32(i, j, 0x7a64);
      if (this.raptors.has(seed) || rnd01(seed) >= .64 * light) continue;
      const rand = k => rnd01(hash32(seed, k));
      const cx = (i + .32 + .36 * rand(1)) * TERRITORY, cz = (j + .32 + .36 * rand(2)) * TERRITORY;
      if (Math.hypot(fx - cx, fz - cz) > SEE_R) continue;
      const key = Math.floor(cx / CHUNK) + ',' + Math.floor(cz / CHUNK);
      const cell = this.env.city?.chunkIndex?.get(key);
      if ((cell?.buildings?.length ?? 0) > 4) continue;
      let trees = 0, top = -Infinity;
      for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) {
        const x = cx + 36 * u, z = cz + 36 * v, h = world.canopy.heightAt(x, z);
        if (h >= 5 && h <= 36) trees++;
        top = Math.max(top, (world.terrain?.heightAt(x, z) ?? 0) + h);
      }
      if (trees < 4) continue;
      const sp = rand(3) < (cell?.water?.length ? .28 : .09) ? SPECIES.eagle : SPECIES.hawk;
      const b = {
        id: 'r:' + seed + ':0', sky: true, mode: MODE.FLY, seed: rand(4), cx, cz, top,
        radius: 34 + 19 * rand(5), sign: rand(6) > .5 ? 1 : -1,
        phase: rand(7) * TAU, amp: .1, spread: 1, alert: 0, lift: 0,
      };
      this.raptors.set(seed, this.o._add(b, sp, sp.tints[seed % sp.tints.length]));
      this.rows++;
    }
  }

  scare(x, z, r) {
    for (const b of this.raptors.values()) {
      if (!b.down && Math.hypot(x - b.x, z - b.z) < r * 1.8) b.alert = 3;
    }
  }

  _circle(b, t, dt) {
    // Bank into the turn, pull up on strong wingbeats over the near
    // edge of the wood and sail down over the far edge.
    const speed = b.sp.cruise, omega = b.sign * speed / b.radius;
    const a = omega * t + b.seed * TAU, beat = a * 2 * b.sign;
    b.x = b.cx + b.radius * Math.cos(a);
    b.z = b.cz + b.radius * Math.sin(a) * .79;
    b.vx = -b.sign * speed * Math.sin(a);
    b.vz = b.sign * speed * Math.cos(a) * .79;
    b.alert = Math.max(0, b.alert - dt);
    const climb = b.alert > 0 ? (10 - b.lift) * .65 : -.32 * b.lift;
    b.lift += climb * dt;
    b.y = b.top + 9 + b.lift + (b.sp.key === 'eagle' ? 13 : 0) + 3.8 * Math.sin(beat);
    b.vy = 7.6 * Math.abs(omega) * Math.cos(beat) + climb;
    b.yaw = Math.atan2(-b.vx, -b.vz);
    b.pitch = Math.atan2(b.vy, speed) * .77;
    b.bank = -b.sign * (Math.atan2(speed * speed, 9.81 * b.radius) + .11 * Math.sin(beat));
    const work = b.alert > 0 || Math.cos(beat) > b.sp.glide;
    b.amp += ((work ? b.sp.amp : .028) - b.amp) * Math.min(1, dt * 5);
    b.phase = (b.phase + dt * b.sp.hz * TAU) % TAU;
  }

  update(dt, focus) {
    const t = this.env.clock?.() ?? (this._t += dt);
    updateTynFlock(this, t, focus, MAX_SKY);
    if ((this._lookT -= dt) <= 0) { this._lookT = 1; this._woods(focus.x, focus.z); this._look(t, focus.x, focus.z); }
    for (const b of this.raptors.values()) if (!b.down) this._circle(b, t, dt);
    for (const f of this.flights.values()) {
      if (!f?.birds) continue;
      const sp = f.sp;
      for (let i = 0; i < f.birds.length; i++) {
        const b = f.birds[i];
        if (b.down) continue;
        if (!skyBirdAt(f, i, t, _o)) { b.mode = MODE.GONE; continue; }
        b.mode = MODE.FLY;
        b.x = _o.x; b.z = _o.z; b.y = _o.y + f.gy;
        const side = .56 * Math.cos((t - f.t0) * .7 + i * 1.9);
        b.vx = f.dx * f.speed - f.dz * side;
        b.vz = f.dz * f.speed + f.dx * side;
        b.vy = .405 * Math.cos((t - f.t0) * .45 + i);
        // sparrows in bursts, the long-winged ones with a glide now and then
        const w = Math.sin(t * 0.8 + b.seed * 30);
        b.spread = sp.bound && Math.sin(t * 7.5 + b.seed * 20) < -0.35 ? 0.14 : 1;
        b.amp = sp.glide > 0 && w > 1 - sp.glide ? 0.08 : sp.amp * 0.8;
        b.phase += dt * sp.hz * TAU * 0.9;
        b.bank = 0.12 * Math.sin(t * 0.7 + i * 1.9);
      }
    }
  }
}
