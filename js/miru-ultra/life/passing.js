import { hullParts } from '../../carhull.js';
import {
  along,
  across,
  xAt,
  zAt,
  clamp,
  toward,
  yaw,
  delta,
  destination,
  limits,
  cyclePoint,
  advanceBike,
  turnEarly,
} from './walks.js';

// Read the displayed bodies once. No subscriptions, traffic blockers, new
// schedules, or calls to world.collide (which can change the world).
export function observe(frame) {
  const { player, peds, traffic, game, scene } = frame;
  const host = scene && globalThis.__atc?.scene === scene ? globalThis.__atc : null;
  const out = [];
  function add(x, z, h, speed, r, l = r, vehicle = false) {
    if (!(x > 1150 && x < 1435 && z > -678 && z < -515)) return;
    const u = along(x, z),
      v = across(x, z);
    if (Math.abs(v) > 22 || u < -38 || u > 221) return;
    const angle = yaw(1, 0) - (h || 0);
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const du = (speed || 0) * c,
      dv = (speed || 0) * s;
    out.push({
      u,
      v,
      du,
      dv,
      vehicle,
      width: vehicle ? r * Math.abs(c) + l * Math.abs(s) : r + (l - r) * Math.abs(s),
      length: vehicle ? l * Math.abs(c) + r * Math.abs(s) : r + (l - r) * Math.abs(c),
    });
  }
  if (player && !game?.car) {
    const p = player.pos;
    const h = player.bike?.heading ?? Math.atan2(-player._dirX, -player._dirZ);
    add(
      p.x,
      p.z,
      Number.isFinite(h) ? h : player.heading,
      player.bike?.speed ?? player.speed,
      0.46,
      player.bike ? 1.1 : 0.46,
    );
  }
  for (const p of peds?.peds ?? []) {
    add(p.x, p.z, p.heading, p.state === 'walk' && !p.pose ? p.speed : 0, 0.39);
    if (p.prop === 'pram') add(p.pramX, p.pramZ, p.pramH, p.speed, 0.4, 0.61);
    if (p.dog) add(p.dog.x, p.dog.z, 0, 0, 0.5);
  }
  for (const r of host?.cyclists?.riders ?? []) add(r.x, r.z, r.heading, r.v, 0.42, 1);
  for (const r of host?.net?.remotes?.values() ?? []) {
    if (r.near) add(r.x, r.z, r.h, r.speed, 0.45, r.cycle ? 1 : 0.45);
  }
  for (const b of host?.bikes?.shown ?? []) add(b.x, b.z, b.heading, 0, 0.31, 0.89);
  const seen = new Set(),
    parts = [];
  function car(c) {
    if (!c || seen.has(c) || !(c.len && c.wid) || Math.abs(c.x - 1290) > 117 || Math.abs(c.z + 581) > 80)
      return;
    seen.add(c);
    const n = hullParts(c, parts);
    for (let i = 0; i < n; i++) {
      const o = parts[i],
        h = Math.atan2(o.sh, o.ch);
      // Enclose the rectangular corners as well as the centre line.
      add(o.x, o.z, h, c.speed, o.hw, o.hl, true);
    }
  }
  car(game?.car);
  for (const c of traffic?.cars ?? []) car(c);
  for (const c of peds?.hulls ?? []) car(c);
  for (const c of host?.parked ?? []) car(c);
  return out;
}

function gap(a, b) {
  const du = Math.abs(b.u - a.u) - Math.max(0, b.length - b.width);
  return Math.hypot(Math.max(0, du), b.v - a.v) - b.width;
}

export function clear(a, objects) {
  return objects.every((b) => gap(a, b) > (a.bike ? 1.24 : 0.54));
}

// Choose room on one side of the projected meeting point. A long vehicle
// gets an early, sustained yield until its tail passes. On this one-way
// segment the trolley runs towards decreasing u, beside the northern row.
function yieldToCars(a, course, objects) {
  for (const b of objects) {
    if (!b.vehicle) continue;
    const reach = b.length + 2.3;
    const t = clamp((b.u - a.u) / (a.dir * course.speed - b.du || 0.01), 0, 3.8);
    if (Math.abs(b.u - a.u) > reach && Math.abs(b.u - a.u + (b.du - a.dir * course.speed) * t) > reach)
      continue;
    const v = b.v + b.dv * t,
      room = b.width + 0.62;
    if (v + room < course.lo || v - room > course.hi) continue;
    const right = v + room <= course.hi && (v - room < course.lo || a.v >= v);
    if (right) course.lo = Math.max(course.lo, v + room);
    else if (v - room >= course.lo) course.hi = Math.min(course.hi, v - room);
    else {
      course.speed = Math.min(course.speed, clamp(Math.abs(a.u - b.u) - reach, 0, 1.3));
      continue;
    }
    // Leave room for the returning pedestrians. Companions fall into file
    // in the pinch point instead of both aiming for the same spot.
    course.v = clamp(course.v, course.lo, course.hi);
    if (right && !a.row) {
      course.v = clamp(course.lo + (a.dir < 0 ? 0.91 : 0.04), course.lo, course.hi);
      if (a.side < 0) course.speed *= 0.68;
    }
  }
}

function pass(a, course, objects) {
  let nearest = Infinity;
  for (const b of objects) {
    if (b === a || b.vehicle || (a.bike && b.active && !b.row)) continue;
    const dist = (b.u - a.u) * a.dir;
    const closing = course.speed - (b.bike && !b.curve ? b.dir * b.pace : b.du) * a.dir;
    const extent = b.length + (a.bike ? 1.28 : 0.68);
    // A faster person behind us can catch up too.
    if (Math.abs(dist) > extent && (dist * closing < 0 || Math.abs(dist) > extent + Math.abs(closing) * 1.62))
      continue;
    const t = clamp(dist / (closing || 0.01), 0, 1.62);
    const v = b.v + b.dv * t;
    const room = b.width + (a.bike ? 0.68 : 0.55);
    if (Math.abs(v - course.v) >= room && (b.active || Math.abs(v - a.v) >= room)) continue;
    const priority = Math.abs(dist) + (!b.active ? 0 : b.bike ? 20 : 32);
    if (priority >= nearest) continue;
    const offset = a.v - v;
    const side = Math.abs(offset) > 0.15 ? Math.sign(offset) : a.side || -a.dir;
    let goal = v + side * room;
    if (goal > course.hi || goal < course.lo) goal = v - side * room;
    if (goal < course.lo || goal > course.hi) {
      // A narrow passage may only fit a smaller clearance.
      goal = v < (course.hi + course.lo) / 2 ? course.hi : course.lo;
      if (dist > 0 && Math.abs(goal - v) < b.width + 0.35)
        course.speed = Math.min(course.speed, Math.max(0, dist - extent));
    }
    if (!b.active) {
      // Hold the chosen side until the player has completely passed.
      if (goal > v) course.lo = goal;
      else course.hi = goal;
    }
    course.v = goal;
    nearest = priority;
  }
}

function step(a, others, objects, time, dt) {
  const course = destination(a, others[a.partner], time, dt);
  yieldToCars(a, course, objects);
  pass(a, course, objects);

  let side = clamp((course.v - a.v) * 2.65, -1.62, 1.62);
  let speed = a.dir * course.speed;
  for (const b of objects) {
    if (a === b) continue;
    const gapU = Math.abs(a.u - b.u) - b.length;
    if (gapU > 2 || Math.abs(a.v - b.v) > b.width + 1.6) continue;
    const normal = a.v - b.v;
    const radius = b.width + 0.39;
    if (Math.abs(normal) < radius && (b.u - a.u) * a.dir > 0) {
      const stop = radius * Math.sqrt(1 - (normal / radius) ** 2);
      const free = gapU + b.width - stop;
      speed = a.dir * Math.min(Math.abs(speed), Math.max(0, free * 2.7 + a.dir * b.du));
    }
    if (
      gapU < 0.42 &&
      Math.abs(normal) < radius + 0.06 &&
      !(b.active && (course.lo > a.v || course.hi < a.v))
    ) {
      // The shortest way out may point straight into the curb. In that case
      // keep following the chosen passing side instead of pinning both bodies.
      const sign = b.v - radius < course.lo ? 1 : b.v + radius > course.hi ? -1 : Math.sign(normal) || -a.dir;
      const push = clamp((radius + 0.06 - Math.abs(normal)) * 6, 0, 1.85);
      if (sign * side < push) side = sign * push;
    }
  }
  a.du = toward(a.du, speed, dt * 4.2);
  a.dv = toward(a.dv, side, dt * 5);
  a.u += a.du * dt;
  a.v = clamp(a.v + a.dv * dt, Math.min(course.lo, a.v), Math.max(course.hi, a.v));
}

// A bicycle can coast and brake, and cannot sidestep at a standstill.
// Keep the swept wheels on the rounded path at both ends.
function roll(a, objects, dt) {
  const p = cyclePoint(a.arc);
  if (a.short) p.u -= a.short;
  const course = {
    v: p.v,
    lo: -1.5,
    hi: 3.34,
    speed: Math.min(p.du >= 0 ? 3.17 : a.pace, 2.1 + Math.max(0, p.bend) * 0.6),
  };
  a.dir = p.du > 0 ? 1 : -1;
  for (const b of objects) {
    if (!b.vehicle) continue;
    const dx = b.u - a.u;
    const t = clamp(dx / (course.speed * p.du - b.du || 0.01), 0, 4.2);
    if (Math.abs(dx) > b.length + 4 && Math.abs(dx + (b.du - course.speed * p.du) * t) > b.length + 4)
      continue;
    const v = b.v + b.dv * t;
    const limit = b.width + 0.82;
    if (v + limit < course.lo || v - limit > course.hi) continue;
    if (v + limit <= course.hi && (v - limit < course.lo || a.v >= v)) course.lo = v + limit;
    else if (v - limit >= course.lo) course.hi = v - limit;
    course.v = clamp(course.v, course.lo, course.hi);
    if (course.lo > 0) course.v = course.hi - 0.24;
  }
  pass(a, course, objects);
  for (const b of objects) {
    if (b === a || (b.active && p.curve)) continue;
    const du = b.u - a.u,
      dv = b.v - a.v;
    const ahead = du * p.du + dv * p.dv;
    if (ahead < 0 || ahead > b.length + 6) continue;
    const side = Math.abs(dv * p.du - du * p.dv);
    if (side < b.width + 0.56 && Math.abs(course.v - b.v) < b.width + 0.58)
      course.speed = Math.min(course.speed, Math.max(0, (ahead - b.length - 1.25) * 1.3));
  }
  // Only start a turn when the far side is clear for the full bend.
  if (p.remaining >= 0 && p.remaining < 9) {
    for (const b of objects) {
      if (b.active || Math.abs(b.v) > b.width + 3.45) continue;
      const end = p.u + p.du * (p.remaining + 1);
      const t = clamp((end - b.u) / (b.du || 0.01), 0, 4.7);
      if (Math.abs(b.u + b.du * t - end) >= b.length + 3.65) continue;
      if (Math.abs(b.du) < 0.1 && Math.abs(b.dv) < 0.1 && (b.u - a.u) * p.du > b.length + 4.4) {
        course.speed = Math.min(course.speed, 2.1);
        if (a.paceNow < 2.22 && !a.short) {
          turnEarly(a, p);
          break;
        }
      } else {
        course.speed = Math.min(course.speed, clamp((p.bend - 1.6) * 1.8, 0, 2.1));
      }
    }
  }
  const q = advanceBike(a, course.speed, dt);
  const target = course.v === p.v ? q.v : course.v;
  // At walking speed put a foot down and walk the bicycle out of a
  // closing lane. Braking to a standstill must not pin it in traffic.
  const rate = Math.min(1.36, Math.max(a.paceNow * 0.66, course.lo > p.v || course.hi < p.v ? 0.98 : 0));
  a.offset = toward(a.offset || 0, target - q.v, rate * dt);
  a.u = q.u;
  a.v = clamp(q.v + a.offset, -1.5, 3.34);
  a.offset = a.v - q.v;
  a.curve = q.curve;
}

// Resolve residual shoulder contacts after steering. Only the local walkers
// give ground. A long body occupies the continuous space between its ends.
function separate(a, all) {
  for (const b of all) {
    const x = a.u - b.u,
      y = a.v - b.v;
    if (a === b || Math.abs(x) > b.length + 0.42 || Math.abs(y) > (b.bike ? b.length : b.width) + 0.42)
      continue;
    // The front wheel swings across the stream of walkers in a U-turn.
    // Use the rendered axis, even at a standstill with a foot down.
    const segment = Math.max(0, b.length - b.width);
    const c = b.bike ? b.forwardU : 1,
      s = b.bike ? b.forwardV : 0;
    const along = clamp(x * c + y * s, -segment, segment);
    const dx = x - c * along,
      dy = y - s * along;
    const d = Math.hypot(dx, dy);
    const overlap = b.width + 0.34 - d;
    if (overlap <= 0) continue;
    const [lo, hi] = limits(a);
    const weight = b.active && !b.bike ? 0.6 : 1;
    const scale = (weight * overlap) / (d || 1);
    a.u += dx * scale;
    a.v = clamp(a.v + dy * scale, lo, hi);
  }
}

// Integrate only the visual cast. Gait phase, spokes and pedals are driven
// from the actual ground covered, including a sidestep or a stop.
export function move(people, objects, time, dt) {
  const all = objects.concat(people.filter((a) => a.active));
  for (const a of people) {
    if (!a.active) continue;
    a.startU = a.u;
    a.startV = a.v;
    if (a.bike) {
      roll(a, all, dt);
      heading(a, dt);
      const angle = yaw(1, 0) - a.heading;
      a.forwardU = Math.cos(angle);
      a.forwardV = Math.sin(angle);
    } else step(a, people, all, time, dt);
  }
  for (let k = 0; k < 3; k++) {
    for (const a of people) if (a.active && !a.bike) separate(a, all);
  }
  for (const a of people) {
    if (!a.active) continue;
    const u = a.startU,
      v = a.startV;
    a.du = (a.u - u) / dt;
    a.dv = (a.v - v) / dt;
    const distance = Math.hypot(a.u - u, a.v - v);
    a.speed = distance / dt;
    a.stride += distance;
    if (!a.bike) heading(a, dt);
    a.x = xAt(a.u, a.v);
    a.z = zAt(a.u, a.v);
  }
}

function heading(a, dt) {
  const u = a.u - a.startU,
    v = a.v - a.startV;
  let angle = a.heading;
  if (Math.hypot(u, v) > 0.13 * dt) angle = yaw(u, v);
  else if (a.pause) angle = yaw(0, a.row);
  a.heading += clamp(delta(a.heading, angle), -dt * 3.4, dt * 3.4);
}
