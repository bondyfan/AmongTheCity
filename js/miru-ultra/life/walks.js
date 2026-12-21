// Local metres along Třída Míru (u towards the tower, v towards Sarrasin).
// The two rows of street furniture separate three clear runs. A shop visit
// stays on its own pavement. The cycle turns in gaps between the stands.
const C = 1 / Math.hypot(1, 0.408),
  S = 0.408 * C;
export const xAt = (u, v) => 1204 + C * u + S * v;
export const zAt = (u, v) => -547.45 - S * u + C * v;
export const along = (x, z) => C * (x - 1204) - S * (z + 547.45);
export const across = (x, z) => S * (x - 1204) + C * (z + 547.45);
export const yaw = (du, dv) => Math.atan2(-C * du - S * dv, S * du - C * dv);
export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const toward = (x, goal, step) => x + clamp(goal - x, -step, step);
export const delta = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

const west = 47,
  east = 138,
  inner = 2.85,
  outer = -1.32;
const radius = (inner - outer) / 2;
const way = east - west,
  arc = Math.PI * radius;
const circuit = 2 * (way + arc);

// No resetting positions at an end. The rider slows into two half circles
// and rolls through them. The tangent also gives the steering and lean.
export function cyclePoint(d) {
  const back = d >= way + arc;
  const t = back ? d - way - arc : d;
  const sign = back ? 1 : -1;
  const end = back ? east : west;
  const a = Math.max(0, t - way) / radius;
  return {
    u: end + sign * (Math.min(t - way, 0) + radius * Math.sin(a)),
    v: inner - radius * (1 + sign * Math.cos(a)),
    du: sign * Math.cos(a),
    dv: sign * Math.sin(a),
    curve: t > way ? 1 / radius : 0,
    bend: Math.min(t, way - t),
    remaining: way - t,
  };
}

export function crowdSize(hour, density, winter, wet) {
  if (!density) return 0;
  const day = hour >= 7 && hour < 19;
  const open = day || (hour >= 6 && hour < 22);
  const limit = density <= 12 ? 4 : density <= 34 ? 9 : 12;
  return Math.min(limit, !open ? 2 : !day ? (winter || wet ? 4 : 7) : winter || wet ? 8 : 12);
}

// Each pair shares a pace, but two distinct strides and a slight lead. The
// window stops are beside the post office and west of the café terrace.
export function cast() {
  const people = [];
  function walk(avatar, u, dir, pace, row = 0, side = 0) {
    const id = people.length;
    const a = {
      id,
      avatar,
      u,
      dir,
      row,
      side,
      pace,
      bike: false,
      stride: 0,
      du: dir * pace,
      dv: 0,
      heading: yaw(dir, 0),
      pause: 0,
      length: 0.36,
      width: 0.36,
      lo: row < 0 ? 50 : row > 0 ? 56 : 32 + id * 0.32,
      hi: row < 0 ? 123 : row > 0 ? 124 : 150 - id * 0.41,
    };
    a.v = line(a);
    people.push(a);
    return a;
  }
  function pair(one, two, u, dir, pace) {
    const a = walk(one, u, dir, pace, 0, -1);
    const b = walk(two, u + 0.32 * dir, dir, pace, 0, 1);
    a.partner = b.id;
    b.partner = a.id;
    b.lo = a.lo;
    b.hi = a.hi;
  }
  pair('m01', 'f01', 65.5, 1, 1.22);
  walk('m16', 85, -1, 1.46);
  const rider = walk('m12', 88, -1, 3.54);
  Object.assign(rider, { bike: true, width: 0.42, length: 1.04, arc: east - rider.u, v: inner });
  Object.assign(walk('f09', 94, 1, 1.09, -1), { shop: 97.8, lo: 91, hi: 122, v: -7.33 });
  pair('m05', 'f11', 114, -1, 1.16);
  walk('m07', 76, -1, 1.39, -1).hi = 84;
  Object.assign(walk('f08', 72, 1, 1.14, 1), { shop: 76.25, hi: 76.25 });
  walk('m06', 44, 1, 1.33);
  walk('f15', 143, -1, 1.35);
  walk('m14', 117, -1, 1.03, 1).lo = 97;
  return people;
}

export function line(a) {
  if (a.shop && a.row < 0) return -7.33;
  if (a.row < 0) return a.dir > 0 ? -6.94 : -5.64;
  if (a.row > 0) return 7.96;
  if (!a.side) return a.dir > 0 ? -1.02 : 1.14;
  return (a.dir > 0 ? -0.92 : 1.25) + a.side * 0.52;
}

// A conservative envelope inside each row, including the occupied chairs,
// parked bikes, trolley wire supports and the two postboxes.
export function limits(a) {
  if (a.row < 0) return [a.u > 95 && a.u < 103 ? -8.67 : -7.73, -4.98];
  if (a.row > 0) {
    return [6.62, a.u > 73 && a.u <= 79 ? 8.94 : 8.28];
  }
  return [-1.52, 3.34];
}

// Begin a turn short of a parked car or someone waiting at the end.
// Shorten both straights by the same amount, preserving world position.
export function turnEarly(a, p) {
  a.short = p.remaining * p.du;
  a.arc += p.remaining;
}

export function advanceBike(a, speed, dt) {
  a.paceNow = toward(a.paceNow ?? a.pace, speed, (speed < a.paceNow ? 4.6 : 1.25) * dt);
  a.arc = (a.arc + a.paceNow * dt) % circuit;
  const q = cyclePoint(a.arc);
  if (a.short) {
    q.u -= a.short;
    if (!q.curve && q.remaining > way / 2) {
      a.arc -= q.du * a.short;
      a.short = 0;
    }
  }
  return q;
}

export function destination(a, other, time, dt) {
  if ((a.u >= a.hi && a.dir > 0 && (!a.shop || a.visited)) || (a.u <= a.lo && a.dir < 0)) {
    a.dir *= -1;
    a.visited = a.shop === a.hi && a.dir < 0;
  }
  const [lo, hi] = limits(a);
  const wave = 0.089 * Math.sin(0.63 * time + a.id * 3.1);
  let speed = a.pace + 0.046 * Math.cos(0.42 * time + (a.side ? Math.min(a.id, a.partner) : a.id));
  let v = line(a) + wave;
  if (a.shop && !a.visited) {
    const ahead = (a.shop - a.u) * a.dir;
    const pull = clamp(1 - ahead / 4, 0, 1);
    v += ((a.row < 0 ? -8.17 : 8.8) - v) * pull * pull * (3 - 2 * pull);
    if (ahead < 0.1) {
      if (!a.pause) a.pause = 5.3 + 0.24 * a.id;
      a.pause = Math.max(0, a.pause - dt);
      if (!a.pause) {
        a.visited = true;
        if (a.hi === a.shop) a.dir = -1;
      }
    }
    speed *= clamp(ahead * 1.6, 0, 1);
  }
  if (other?.active && other.dir === a.dir) {
    const gap = (other.u - a.u) * a.dir;
    speed += clamp((gap + a.side * 0.32) * 0.65, -0.84, 0.5);
  }
  return { speed, v: clamp(v, lo, hi), lo, hi };
}
