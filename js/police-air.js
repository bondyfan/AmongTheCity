// Five-star air support. Dispatch gets one position on escalation. After that
// the pilots share only sightings and fly past the last fix when contact breaks.
import { makeGunship, makeTransport } from './airframes/gunship.js';
import { rotorSound } from './airframes/patrol-rotor.js';
import { flyTransport } from './police-airlift.js';
import { AirSearch } from './police-air-search.js';
import { validTarget } from './police-orders.js';
import { trace } from './foot-trace.js';
import { CAR_CY, FOOT_CY } from './policetune.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const SEARCH_TIME = 9;
const VISUAL_RANGE = 155;
const FIRE_RANGE = 96;
const BURST = 6;
const ROUND_GAP = 0.155;

export class PoliceAir {
  constructor({ scene, city, groundAt, gunfire, officers, los, search, traffic, rnd = Math.random } = {}) {
    this.scene = scene;
    this.city = city;
    this.groundAt = groundAt;
    this.gunfire = gunfire;
    this.officers = officers;
    this.los = los;
    this.rnd = rnd;
    this.units = [];
    this.lights = new AirSearch(search, traffic);
    this.sees = false;
    this.dispatched = false;
  }

  update(dt, ctx) {
    if (ctx?.tier?.stars !== 5 || ctx.down || !Number.isFinite(ctx.px) || !Number.isFinite(ctx.pz)) {
      if (this.dispatched) this.reset();
      return;
    }
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    dt = Math.min(dt, 0.1);
    if (!this.units.length) {
      // No new wave at the fugitive's actual location after the search expires.
      if (ctx.unidentified || (!ctx.seen && (this.dispatched || ctx.fix === null))) return;
      const fix = !ctx.seen && ctx.fix;
      const heading = fix ? Math.atan2(-fix.fx,-fix.fz) : ctx.heading ?? ctx.pcar?.heading ?? this.rnd() * Math.PI * 2;
      this._fix(fix ? {px:fix.x,pz:fix.z,py:fix.y,pspeed:fix.speed,heading} : ctx);
      const h = heading + (this.rnd() - 0.5) * 0.6;
      this._launch('gunship', 1, h + 0.58, 158);
      this._launch('transport', -1, h - 0.26, 132);
      this.dispatched = true;
      this.cooldown = 0;
    }
    this.cooldown -= dt;
    this.lost += dt;
    if (ctx.seen || ctx.tracked) this._fix(ctx);
    this.sees = false;
    for (const u of this.units) {
      const x=u.x,y=u.y,z=u.z;
      if (u.kind === 'transport') flyTransport(this, u, dt, ctx);
      else this._fly(u, dt);
      u.vx=(u.x-x)/dt; u.vy=(u.y-y)/dt; u.vz=(u.z-z)/dt;
      this._scan(u, ctx, dt);
      if (u.kind === 'gunship') this._engage(u, ctx, dt);
      if (u.sees) this.sees = true;
      u.model.update?.(u, dt, ctx);
      u.audio?.update(u, ctx, dt);
    }
    if (this.lost > SEARCH_TIME) this._standDown();
    else this.lights.update(this, dt, SEARCH_TIME);
  }

  _fix(ctx) {
    this.tx = ctx.px;
    this.tz = ctx.pz;
    this.ty = Number.isFinite(ctx.py) ? ctx.py : 0;
    this.speed = Number.isFinite(ctx.pspeed) ? Math.abs(ctx.pspeed) : 0;
    this.lights.observe(ctx);
    this.lost = 0;
  }

  _launch(kind, side, bearing, range) {
    const x = this.tx - Math.sin(bearing) * range;
    const z = this.tz - Math.cos(bearing) * range;
    const lane = side === 1 ? 0 : 14;
    const u = {
      kind, x, z, y: Math.max(this.ty + (kind === 'transport' ? 49 : 56), this._roof(x, z) + 10),
      heading: wrap(bearing + Math.PI), side, lane, sees: false,
      pitch: -0.08, roll: 0, speed: 37, away: 0, rounds: 0,
      scan: 0, checkHeight: 0, aim: 0, fired: false, gap: 0,
      model: kind === 'transport' ? makeTransport(this.scene) : makeGunship(this.scene),
      retry: 0, drop: null, delivered: false,
    };
    if (u.model.mesh) Object.assign(u,{mesh:u.model.mesh,patrolAir:this,airborne:true,rotorSpeed:62,
      len:8,wid:kind==='transport'?3:2.2});
    if (kind === 'transport') u.clearTarget = (x, z, ctx) => this._clear(x, z, ctx, true);
    if (this.scene?.add) u.audio = rotorSound(side);
    this.units.push(u);
  }

  // The wreck manager now owns the model. A patrol recall must not
  // delete it mid-descent, nor remove officers already on the ground.
  loseAircraft(u) {
    const index=this.units.indexOf(u);
    if (index<0) return;
    this.units.splice(index,1);
    u.model.light?.off();
    u.sees=false;
    for (const line of u.drop?.lines??[]) {
      if (line.officer?.state==='rappel') this.officers?.cancelRappel?.(line.officer);
    }
    u.drop=null;
    u.rounds=0;
    u.audio?.dispose();
    u.audio=null;
  }

  _roof(x, z) {
    const city = this.city;
    try {
      const g = city?.terrain?.heightAt?.(x, z) ?? this.groundAt?.(x, z);
      const roof = city?.roofY?.(x, z, Infinity);
      return Math.max(Number.isFinite(g) ? g : this.ty, Number.isFinite(roof) ? roof : -Infinity);
    } catch {
      return this.ty; // The next chunk may not yet have its building index.
    }
  }

  _fly(u, dt) {
    const dx = this.tx - u.x, dz = this.tz - u.z;
    const d = Math.hypot(dx, dz);
    const error = wrap(Math.atan2(-dx, -dz) - u.heading);
    // Keep forward momentum through the overflight. Climb, peel to opposite
    // sides, then bank into the next run. Do not swivel to fire backwards.
    if (!u.away && d < 24) {
      u.away = 2.5;
      u.rounds = 0;
    }
    const turn = u.away > 0 ? u.side * 0.23 : clamp(error * 1.8, -1.02, 1.02);
    const diving = !u.away && Math.abs(error) < 0.85 && d < 146;
    const cruise = clamp(35 + this.speed * 0.63, 35, 60);
    u.speed += (cruise * (1 - 0.35 * Math.abs(turn)) - u.speed) * dt;
    u.heading = wrap(u.heading + turn * dt);
    const vx = -Math.sin(u.heading) * u.speed, vz = -Math.cos(u.heading) * u.speed;
    u.x += vx * dt;
    u.z += vz * dt;

    // Absolute heights in the Czech terrain model. Look ahead while banking
    // so the run pulls up for a tower, even when the street drops away.
    u.checkHeight -= dt;
    if (u.checkHeight <= 0) {
      u.checkHeight = 0.16;
      u.floor = this._roof(u.x, u.z) + 8;
      u.clearance = Math.max(u.floor, this._roof(u.x + vx, u.z + vz) + 10);
    }
    const altitude = this.ty + (diving ? 35 : 57);
    const goal = Math.max(altitude, u.clearance) + u.lane;
    u.y = Math.max(u.floor, u.y + clamp(goal - u.y, -9, 12) * dt);
    u.roll += (turn * 0.48 - u.roll) * 3 * dt;
    u.pitch += ((u.away ? 0.15 : diving ? -0.19 : -0.055) - u.pitch) * 3 * dt;
    if (u.away > 0) {
      u.away = Math.max(0, u.away - dt);
      if (!u.away) u.fired = false;
    }
  }

  _clear(x, z, ctx, firing, altitude) {
    try {
      return this._trace(x, z, ctx, firing, altitude);
    } catch {
      // Unlike road navigation, a missing city index cannot authorize fire.
      return false;
    }
  }

  _trace(x, z, ctx, firing, altitude) {
    const { px, py, pz } = ctx;
    const d = Math.hypot(px - x, pz - z);
    const city = this.city;
    // Check overpasses and interiors and trace again at the gun.
    if (city?.supportY?.(px, pz, py + 100) > py + 1.6) return false;
    // Foot patrol sight tests use a 2D footprint. A high approach can
    // see past low roofs, while a taller facade still masks the player.
    if (city?.buildingHitAt && Number.isFinite(altitude)) {
      const dy = (ctx.pcar?.y ?? py) + (ctx.pcar ? CAR_CY : FOOT_CY) - altitude;
      const length = Math.hypot(d,dy);
      if (!(length > 0) || !Number.isFinite(length)) return false;
      return !trace(city,{x,y:altitude,z},{x:(px-x)/length,y:dy/length,z:(pz-z)/length},length);
    }
    if (this.los && !this.los(x, z, px, pz, d)) return false;
    if (!city?.buildingAt) return true;
    if (city.buildingAt(px, pz)) return false;
    if (firing || !this.los) {
      const n = Math.ceil(d / (firing ? 1.6 : 5));
      for (let i = 1; i <= n; i++) {
        const f = i / n;
        if (city.buildingAt(px + (x - px) * f, pz + (z - pz) * f)) return false;
      }
    }
    return true;
  }

  _scan(u, ctx, dt) {
    const dx = ctx.px - u.x, dz = ctx.pz - u.z;
    const d = Math.hypot(dx, dz);
    const ahead = -dx * Math.sin(u.heading) - dz * Math.cos(u.heading);
    u.scan -= dt;
    if (ctx.unidentified || u.away || d > VISUAL_RANGE || (u.kind === 'gunship' && ahead < d * 0.2) || !(ctx.onFoot || ctx.pcar)) {
      u.sees = false;
      u.scan = 0;
    } else if (u.scan <= 0) {
      u.scan = 0.12;
      u.sees = this._clear(u.x, u.z, ctx, false, u.kind === 'gunship' ? u.y : undefined);
      if (u.sees) {
        this._fix(ctx);
        this.observedAt = ctx.t;
      }
    }
  }

  _engage(u, ctx, dt) {
    const dx = ctx.px - u.x, dz = ctx.pz - u.z;
    const d = Math.hypot(dx, dz);
    const ahead = -dx * Math.sin(u.heading) - dz * Math.cos(u.heading);
    u.gap -= dt;
    const tracking = u.sees && ctx.canFire === true && validTarget(ctx) && this.gunfire &&
      !this.gunfire.vitals?.down?.() && Number.isFinite(ctx.py) && ahead >= d * 0.87 && d >= 24 && d <= 132;
    const aligned = u.model.aim(u, dt, tracking ? ctx : null);
    if (!tracking) {
      u.aim = u.rounds = 0;
      return;
    }
    u.aim += dt;
    if (!aligned || u.aim < 0.42 || d > FIRE_RANGE || u.gap > 0) return;
    if (!u.rounds) {
      if (u.fired || this.cooldown > 0) return;
      u.fired = true;
      u.rounds = BURST;
      this.cooldown = 2.8;
    }
    // A cached sighting never authorizes a shot after the player ducks away.
    const { x: sx, y: sy, z: sz } = u.model.muzzle();
    if (!this._clear(sx, sz, ctx, true, sy)) {
      u.sees = false;
      u.aim = u.rounds = 0;
      return;
    }
    const target = ctx.pcar
      ? { foot: false, car: ctx.pcar, speed: ctx.pspeed }
      : { foot: true, x: ctx.px, y: ctx.py, z: ctx.pz, speed: ctx.pspeed };
    // Stabilised mount, short burst. Use the same scatter, impacts, armour
    // and vehicle damage path as ground officers.
    const source = { gunship:true, muzzle:u.model.muzzle };
    if (this.gunfire.shoot(sx, sy, sz, target, true, 3.2, 1, false, null, source) === 'blocked') {
      u.aim = u.rounds = 0;
      return;
    }
    u.model.recoil();
    u.rounds--;
    u.gap = ROUND_GAP;
  }

  _standDown() {
    for (const u of this.units) {
      if (u.kind === 'transport') this.officers?.dropUnit(u);
      u.model.dispose?.();
      u.audio?.dispose();
    }
    this.units.length = 0;
    this.lights.reset();
    this.sees = false;
  }

  reset() {
    this._standDown();
    this.dispatched = false;
  }

  dispose() {
    this.reset();
  }
}
