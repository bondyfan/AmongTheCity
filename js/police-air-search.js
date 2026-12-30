import { MathUtils, Vector3 } from 'three';
import { indoorNight } from './indoor-light/core.js';
import { laneAt } from './ailane.js';
import { projectEdge } from './roadlaw.js';
import { bridgeDeckHeight, roadGradeY } from './geo.js';
import { CAR_CY, FOOT_CY } from './policetune.js';

const usable = e => e?.cum && e.len > 0 && !e.road?.tunnel && !e.road?._serviceLoop;
const point = (road, arc) => laneAt(road.path, 0, 0, arc, 0, {});

// Sample actual centre lines. On foot and at low speeds PatrolSearch has
// no driving prediction, so include nearby streets in either direction.
function streets(fix, plan, traffic) {
  const choices = [];
  function offer(path, start, end, bonus = 0) {
    if (Math.abs(end - start) < 14) return;
    const road = {path, start, end};
    const a = point(road, start), b = point(road, end);
    const dx = b.x - a.x, dz = b.z - a.z;
    const along = (dx * fix.fx + dz * fix.fz) / Math.max(1, Math.hypot(dx, dz));
    const d = Math.hypot(a.x - fix.x, a.z - fix.z);
    const middle = point(road, (start + end) / 2);
    choices.push({ ...road, middle, b, score: d - 24 * along - bonus - .25 * Math.abs(end - start) });
  }
  const span = MathUtils.clamp(48 + fix.speed * 1.65, 50, 93);
  if (plan) {
    for (const job of [plan.main, ...plan.arms]) {
      if (job.from > 66) continue;
      const start = job.from;
      let end = Math.min(job.goal, start + span);
      for (const {e, base} of job.path) {
        if (base + e.len > start && !usable(e)) { end = Math.min(end, base); break; }
      }
      if (end > start) offer(job.path, start, end, 38);
    }
  }
  const visited = new Set();
  traffic?.edgesNear?.(fix.x, fix.z, e => {
    if (!usable(e) || visited.has(e)) return;
    visited.add(e);
    const {d, s} = projectEdge(e, fix.x, fix.z, {});
    if (d > 62) return;
    const path = [{e, base: 0}];
    offer(path, s, Math.min(e.len, s + span));
    // An aerial sweep can follow a one-way street backwards.
    if (!e.twin) offer(path, s, Math.max(0, s - span));
  });
  choices.sort((a,b) => a.score - b.score);
  const result = [];
  for (const road of choices) {
    if (result.some(r => Math.hypot(r.middle.x-road.middle.x, r.middle.z-road.middle.z) < 14 ||
        Math.hypot(r.b.x-road.b.x, r.b.z-road.b.z) < 16)) continue;
    result.push(road);
    if (result.length === 6) break;
  }
  return result;
}

export class AirSearch {
  constructor(search, traffic) {
    this.search = search;
    this.traffic = traffic;
    this.fix = {};
    this.target = new Vector3();
  }

  reset() {
    this.routes = null;
    this.age = 0;
  }

  // Only called alongside a dispatch fix or a confirmed observation.
  // A cached sees flag, the camera and the player's live route are not fixes.
  observe(ctx) {
    if (ctx.unidentified) return;
    const h = ctx.heading ?? ctx.pcar?.heading ?? 0;
    const sign = ctx.pcar?.speed < 0 ? -1 : 1;
    const f = this.fix;
    f.x = ctx.px;
    f.z = ctx.pz;
    f.y = (ctx.pcar?.y ?? ctx.py ?? 0) + (ctx.pcar ? CAR_CY : FOOT_CY);
    f.fx = -Math.sin(h) * sign;
    f.fz = -Math.cos(h) * sign;
    f.speed = Math.min(60, Math.abs(ctx.pspeed || 0));
    this.reset();
  }

  sweep(air, slot) {
    const f = this.fix, t = this.age - .16;
    if (!this.routes) {
      const report = this.search?.fix;
      const same = report && Math.hypot(report.x-f.x, report.z-f.z) < 3;
      this.routes = streets(f, same && this.search.plan, this.traffic);
    }
    const pass = Math.floor(t / 3);
    const k = .5 - .5 * Math.cos(Math.PI * (t / 3 - pass));
    const count = this.routes.length;
    const road = slot < count && this.routes[(slot + pass * (count > 2 ? 2 : 1)) % count];
    const terrain = air.city?.terrain;
    let x, z, y;
    if (road) {
      const arc = road.start + k * (road.end - road.start);
      const p = point(road, arc);
      x = p.x;
      z = p.z;
      const {e, base} = road.path[p.i];
      // Keep the aim on the selected deck at a grade-separated crossing.
      if (terrain && e.road?.p) {
        const s = e.off0 + e.offSign * (arc - base);
        y = e.road.br ? bridgeDeckHeight(e.road, s, terrain) : roadGradeY(e.road, s, terrain);
      }
    } else {
      // Fields, missing tiles and single approach roads still get distinct
      // sectors based on the last heading, never the hidden player's heading.
      const angle = pass * 1.9 + (slot ? -1.35 : .32);
      const along = 6 + (40 + .5 * f.speed) * k;
      x = f.x + along * (f.fx * Math.cos(angle) - f.fz * Math.sin(angle));
      z = f.z + along * (f.fz * Math.cos(angle) + f.fx * Math.sin(angle));
    }
    y ??= terrain?.heightAt?.(x, z);
    return this.target.set(x, Number.isFinite(y) ? y + .5 : f.y, z);
  }

  update(air, dt, duration) {
    const night = MathUtils.smoothstep(indoorNight.value, .33, .92);
    const f = this.fix;
    if (air.lost > 0) this.age += dt;
    const searching = night > 0 && this.age > .16;
    const lead = Math.min(.13, this.age + .04) * f.speed;
    const fade = 1 - MathUtils.smoothstep(air.lost, duration - .8, duration);
    for (const u of air.units) {
      const light = u.model.light;
      if (!light) continue;
      const landing = u.drop?.hover && !searching;
      if (landing) this.target.set(u.x, (u.drop.lines[0].ground + u.drop.lines[1].ground) * .5, u.z);
      else if (searching) this.sweep(air, u.side < 0 ? 1 : 0);
      else this.target.set(f.x + lead * f.fx, f.y, f.z + lead * f.fz);
      const power = night * fade * (searching ? .88 : u.aim > 0 ? 1.08 : 1);
      light.point(this.target, dt, power, !searching);
    }
  }
}
