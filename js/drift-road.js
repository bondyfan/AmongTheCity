// Read the same directed, level-aware street graph as the speed limit sign.
// Find a lane once per slide. After that only its connected exits are eligible.
import { nearestLane, projectEdge } from './roadlaw.js';
import { laneSide } from './regions.js';
import { SITE, WIDTH } from './test-drive/course.js';

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const angle = (ax, az, bx, bz) => Math.atan2(ax * bz - az * bx, ax * bx + az * bz);
const here = {}, next = {}, aim = {};

function exit(e, intent) {
  let best = null, cost = Infinity;
  for (const o of e.b.out) {
    if (o === e.twin || o === e) continue;
    const turn = angle(e.ldx, e.ldz, o.fdx, o.fdz);
    if (Math.abs(turn) > 2.12) continue;
    const same = o.road === e.road || (e.road.n && o.road.n === e.road.n);
    // Favour the through street until there is a deliberate turn input.
    const score = intent * turn > .45 ? Math.abs(turn - intent * 1.4) - 2 :
      Math.abs(turn) - (same ? .25 : 0);
    if (score < cost) { cost = score; best = o; }
  }
  return best;
}

function takesTurn(e, out) {
  return e.b.out.length > (e.twin ? 2 : 1) ||
    Math.abs(angle(e.ldx, e.ldz, out.fdx, out.fdz)) > .45;
}

// The closed circuit has one racing line and no traffic edges. Its normals
// point right in lap order. Lock travel direction on entry, even mid-slide.
function coursePoint(course, s, direction, out) {
  course.point(s, 0, out);
  const scale = direction / Math.hypot(out.nx, out.nz);
  out.dx = out.nz * scale;
  out.dz = -out.nx * scale;
  out.x += SITE.x;
  out.z += SITE.z;
  out.offset = 0;
}

function ahead(r, distance, intent) {
  if (r.course) return coursePoint(r.course, r.s + r.direction * distance, r.direction, aim);
  let e = r.e, s = r.s + distance;
  // Bound the walk even on a roundabout split into very short ways.
  for (let i = 0; i < 6 && s > e.len; i++) {
    const out = exit(e, intent);
    if (!out) break;
    if (takesTurn(e, out)) intent = 0;
    s -= e.len;
    e = out;
  }
  const { pts, cum } = e;
  let i = 0;
  while (i < pts.length - 2 && cum[i + 1] < s) i++;
  const l = cum[i + 1] - cum[i] || 1;
  aim.dx = (pts[i + 1][0] - pts[i][0]) / l;
  aim.dz = (pts[i + 1][1] - pts[i][1]) / l;
  aim.x = pts[i][0] + aim.dx * (s - cum[i]);
  aim.z = pts[i][1] + aim.dz * (s - cum[i]);
  aim.offset = e.oneway ? 0 : laneSide() * clamp(e.road.w * .5 - 1.4, 0, 2.85);
}

export function clearRoadDrift(car) {
  car._driftRoad = null;
  car.driftBoost = 0;
}

// Once per control frame. Track the direction of travel, even when the
// bonnet already points into an entirely different street.
export function roadDrift(car, traffic, world, steer, gas, brake, dt) {
  const d = car._drift;
  let r = car._driftRoad;
  if (brake || car.impactV > 0 || car.air || car.sinking ||
      car.flats?.count || car.offroad > .25 || car.speed <= 0 || gas < .22 ||
      (!d?.side && !r?.unwind)) return clearRoadDrift(car);

  const { x, z, speed, heading } = car, lat = car._lat ?? 0;
  const v = Math.hypot(speed, lat);
  const beta = -Math.atan2(lat, speed);
  const fx = -Math.sin(heading + beta), fz = -Math.cos(heading + beta);
  const course = world.circuit?.covers(x, z) ? world.circuit.course : null;
  if (r && r.course !== course || !course && !traffic?.edgesNear) return clearRoadDrift(car);
  const entering = !r || (d?.side && d.side !== r.side);
  if (entering) {
    if (d.roadTried === d.side) return clearRoadDrift(car);
    d.roadTried = d.side;
  }
  let e = r?.e, direction = r?.direction;
  if (course) {
    course.project(x - SITE.x, z - SITE.z, here);
    if (here.distance > WIDTH) return clearRoadDrift(car);
    coursePoint(course, here.s, 1, here);
    if (entering) {
      const dot = fx * here.dx + fz * here.dz;
      if (Math.abs(dot) < .35) return clearRoadDrift(car);
      direction = Math.sign(dot);
    }
    here.dx *= direction;
    here.dz *= direction;
  } else {
    if (entering) {
      const lane = nearestLane(traffic.edgesNear.bind(traffic), x, z, fx, fz, {}, car.y, world.terrain);
      if (!lane?.aligned || lane.d > lane.e.road.w * .5) return clearRoadDrift(car);
      e = lane.e;
    }
    if (!e.a.out.includes(e)) return clearRoadDrift(car);
    projectEdge(e, x, z, here);
  }
  if (entering) {
    r = car._driftRoad = { e, course, direction, s: here.s, side: d.side, x, z,
      dx: here.dx, dz: here.dz, fx, fz, intent: .65, counter: 0, turn: 0,
      travel: 0, slide: 0, weight: 0, boost: 0, carry: 0, straight: 0, unwind: false };
  }
  const step = Math.hypot(x - r.x, z - r.z);
  if (step > 4) return clearRoadDrift(car);
  r.x = x; r.z = z;
  r.counter = steer * r.side < -.4 ? r.counter + dt : 0;
  if (r.counter > .32) return clearRoadDrift(car);
  if (r.unwind && Math.abs(steer) > .35) r.manual = true;
  r.intent = !r.unwind && steer * r.side > .45 ? .65 : Math.max(0, r.intent - dt);
  let intent = r.intent > 0 ? r.side : 0;
  let progress = here.s - r.s;
  if (course) {
    // Signed metres across the start line in either direction.
    progress = direction * (progress - course.length * Math.round(progress / course.length));
  } else if (r.e.len - here.s < 8) {
    const out = exit(r.e, intent);
    if (out && projectEdge(out, x, z, next).d < here.d && next.s > 0 &&
        next.d <= out.road.w * .5 && fx * next.dx + fz * next.dz > .15) {
      progress = r.e.len - r.s + next.s;
      if (takesTurn(r.e, out)) intent = r.intent = 0;
      r.e = out;
      Object.assign(here, next);
    }
  }
  const along = fx * here.dx + fz * here.dz;
  if ((!course && here.d > r.e.road.w * .5) || along < .15 || progress < -.5) return clearRoadDrift(car);
  r.s = here.s;
  const look = clamp(v * .56 + 1, 7, 15);
  ahead(r, look + 4, intent);
  const bend = r.side * angle(here.dx, here.dz, aim.dx, aim.dz);
  if (bend > .11) r.active = true;
  if (!course && intent && bend > .45 && r.e.len - r.s < look + 4) r.intent = .65;
  if (!r.active) {
    r.dx = here.dx; r.dz = here.dz; r.fx = fx; r.fz = fz;
    return;
  }
  if (!r.unwind) {
    // Let a driver holding lock keep a free slide after the curve.
    r.straight = Math.abs(bend) < .1 && along > .95 ? r.straight + step : 0;
    if (r.straight > 15 || bend < -.4) return clearRoadDrift(car);
    r.turn += r.side * angle(r.dx, r.dz, here.dx, here.dz);
    r.travel += r.side * angle(r.fx, r.fz, fx, fz);
    if (beta * r.side > .23 && gas > .45) r.slide += clamp(progress, 0, step);
    // Both the street and our ground track must have turned. Just rotating
    // the car or spinning its wheels on a straight cannot earn an exit.
    if (r.turn > .28 && r.travel > .23 && r.slide > 3) {
      if (!r.earned) { r.earned = true; r.carry = .85; }
      if (Math.abs(bend) < .1 && along > .97 && Math.abs(steer) < .35) {
        r.boost = 1.25;
        r.unwind = true;
      }
    }
  }
  r.dx = here.dx; r.dz = here.dz; r.fx = fx; r.fz = fz;
  // On wet asphalt the rear may still be sliding when the boost runs out.
  // Finish damping that rotation without extending the acceleration.
  if (r.unwind) {
    r.boost -= dt;
    r.settled = d?.side ? 0 : (r.settled || 0) + dt;
    if (r.boost <= 0 && (r.manual || r.settled > .3 || r.boost < -.6)) return clearRoadDrift(car);
  }
  r.carry = Math.max(0, r.carry - dt);
  car.driftBoost = r.unwind ? clamp(r.boost * 3, 0, 1) :
    Math.min(.64, r.carry * 3, clamp((24 - v) * .5, 0, 1));

  // Pure pursuit supplies a lateral acceleration request. The tyre step
  // limits that extra grip and preserves the driver's own slip angle.
  const inside = laneSide() === r.side;
  const sharp = clamp((bend - .85) * 2, 0, 1);
  if (sharp && inside) r.tight = true;
  const reach = r.tight && !sharp ? Math.max(4.5, look * .42) : look + (inside ? 3.6 * sharp : 0);
  ahead(r, reach, intent);
  // Ease toward the traffic lane as the exit comes into line. Aiming for
  // the centreline through the exit would put the tyres on refuge islands.
  const across = clamp(fx * aim.dx + fz * aim.dz, 0, 1);
  // In a broadside slide the nose needs more clearance from the kerb.
  const lane = aim.offset * (1 - clamp(Math.abs(beta) - .5, 0, .45));
  const offset = r.tight ? lane : lane * (inside ? across : .55 * across ** 3);
  const ax = aim.x - x - aim.dz * offset, az = aim.z - z + aim.dx * offset;
  r.accel = 2 * v * v * (fx * az - fz * ax) / Math.max(16, ax * ax + az * az);
  if (r.unwind) {
    const align = angle(fx, fz, aim.dx, aim.dz);
    const mix = clamp(1.7 - 2 * r.boost, 0, 1);
    r.accel += (v * align * 6 - r.accel) * mix;
  }
  r.weight = Math.min(1, r.weight + 5 * dt);
  r.help = r.manual ? 0 : r.weight * (steer * r.side < -.35 ? .62 : .9);
  r.slow = r.unwind ? 0 : r.weight * sharp * clamp((v - 12) * 4, 0, 11);
}

// Extra cornering grip redirects both body and velocity together. This
// changes neither speed nor slip. Bleed speed into tight turns and limit
// the earned acceleration to the powered car's normal top speed.
export function roadTurn(car, vMax, dt, gas, longitudinal, lateral, surface) {
  const r = car._driftRoad;
  if (gas <= 0 || car.impactV > 0 || !r.weight) return 0;
  const v = Math.hypot(car.speed, car._lat);
  if (v < 5) return 0;
  const normal = (lateral * car.speed - longitudinal * car._lat) / v;
  const cap = r.tight ? Math.min(28 * surface, 1.95 * v) : Math.min(24 * surface, 1.6 * v);
  const extra = clamp(r.accel - normal, -cap, cap) * r.help;
  const dv = Math.min(Math.max(0, vMax - v), dt * gas * car.driftBoost * 11) - dt * r.slow;
  car.speed *= 1 + dv / v;
  car._lat *= 1 + dv / v;
  return -extra / v;
}
