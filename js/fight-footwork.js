import { makeRoute, planRound, hullReach } from './carhull.js';
import { sameLevel } from './levelsep.js';
import { PassingGesture } from './pedestrian-gesture.js';
import { dodgeFeet, gesturePose } from './characters/street-gestures.js';

const route = makeRoute();
const radius = .28;
const step = { x: 0, z: 0 };
const band = { interior: true, yLo: 0, yHi: 0, aboveY: 0 };

// A ray over the bonnet can be clear while the walk is blocked. Use the
// same corners as the walk to the driver's door, replanning as the car moves.
export function roundVehicle(world, p, goal, dist) {
  if (dist < 1.3 || !world?.carHulls) return null;
  const y = p.mesh.position.y;
  let best = Infinity, waypoint = null;
  for (const car of world.carHulls(p)) {
    const x = p.x - car.x, z = p.z - car.z, d2 = x*x + z*z;
    if (d2 >= best || d2 > (dist + hullReach(car) + radius) ** 2 ||
        !sameLevel(y, car.y) || !(car.len > 0 && car.wid > 0)) continue;
    const c = Math.cos(car.heading || 0), s = Math.sin(car.heading || 0);
    const gx = goal.x - car.x, gz = goal.z - car.z;
    planRound(car.wid/2, car.len/2, .44, x*c - z*s, z*c + x*s,
      gx*c - gz*s, gz*c + gx*s, route);
    if (route.direct) continue;
    const i = route.n > 1 && Math.hypot(route.x[0] - (x*c-z*s), route.z[0] - (z*c+x*s)) < .07 ? 1 : 0;
    waypoint = { x: car.x + route.x[i]*c + route.z[i]*s, z: car.z + route.z[i]*c - route.x[i]*s };
    best = d2;
  }
  return waypoint;
}

// Probe an entire step before committing it. A moving car or a closed gate
// may have entered a previously clear gap, even in the middle of a dodge.
export function clearStep(world, p, x, z) {
  if (!world) return true;
  const y = p.mesh.position.y;
  const n = Math.ceil(Math.hypot(x - p.x, z - p.z) / .18);
  band.yLo = y + .24;
  band.yHi = y + 1.7;
  band.aboveY = y + .3;
  for (let i = 1; i <= n; i++) {
    step.x = p.x + (x - p.x) * i/n;
    step.z = p.z + (z - p.z) * i/n;
    if (world.collide?.(step, radius, band)) return false;
    const floor = world.supportY?.(step.x, step.z, y + .32);
    if (floor != null && Math.abs(floor - y) > .42) return false;
  }
  return true;
}

export function startSlip(world, p, player, side, now, contact) {
  const x = player.pos.x - p.x, z = player.pos.z - p.z;
  const d = Math.hypot(x,z);
  if (d < .5) return null;
  for (const hand of [side, -side]) {
    const dx = (-z * hand - x * .26) / d, dz = (x * hand - z * .26) / d;
    const endX = p.x + dx * .43, endZ = p.z + dz * .43;
    if (clearStep(world, p, endX, endZ)) {
      return { t0: now, x: p.x, z: p.z, endX, endZ, dx, dz, phase: 0,
        kind: 'dodge', hand, attack: contact * .8, duration: contact + .17, age: 0 };
    }
  }
  return null;
}

export function slipStep(world, p, slip, now) {
  slip.age = now - slip.t0;
  slip.phase = Math.min(1, slip.age / slip.duration);
  const t = Math.min(1, slip.age / (slip.duration - .11));
  const k = t*t*(3 - 2*t);
  const x = slip.x + (slip.endX - slip.x) * k;
  const z = slip.z + (slip.endZ - slip.z) * k;
  if (!clearStep(world, p, x, z)) return false;
  p.x = x;
  p.z = z;
  return true;
}

export function slipPose(p, slip) {
  const body = p.cit;
  if (!body?.parts) return;
  body.actStop?.();
  if (body.human) body.state.kind = 'proc';
  const edit = slip.edit ??= new PassingGesture();
  gesturePose(edit, p, body, slip);
  dodgeFeet(edit, body, p.heading, slip);
}
