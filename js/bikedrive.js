// Distances in metres, headings and phases in radians. A crank revolution
// travels 2π times the development below. Hysteresis keeps a climb in gear.
import { BIKES } from './bikemodel.js';
import { MX, YZ } from './motocross/spec.js';
import { bikeSurface } from './roadsurface.js';
import { hullContains } from './carhull.js';
import { sameLevel } from './levelsep.js';

const gears = [0.39, 0.54, 0.73, 0.93, 1.16, 1.42];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const ease = (x, y, rate, dt) => x + (y - x) * (1 - Math.exp(-rate * dt));
const probe = { x: 0, z: 0 }, band = { interior: true };

export function blocked(world, x, z, y, radius) {
  probe.x = x; probe.z = z;
  band.yLo = y + 0.19; band.yHi = y + 1.82; band.aboveY = y + 0.3;
  return world.rideDeck?.boarding(x, z) || world.collide(probe, radius, band);
}

function crowd(list, x, z, y, radius) {
  if (!list) return false;
  for (const q of list) {
    if (q.state === 'rag' || q.state === 'board' || Math.abs(q.y - y) > 1.65) continue;
    const dx = q.x - x, dz = q.z - z;
    if (dx * dx + dz * dz < radius * radius) return true;
  }
  return false;
}

export function occupied(env, x, z, y) {
  if (crowd(env.peds?.peds, x, z, y, 0.58) || crowd(env.cyclists?.riders, x, z, y, 0.7)) return true;
  if (env.peers) for (const q of env.peers.values()) {
    if (q.near && !q.seated && Math.abs(q.y - y) < 1.65 && Math.hypot(q.x - x, q.z - z) < 0.58) return true;
  }
  return false;
}

// Sweep the fork, frame and rear hub. A failed trial leaves the entire bike
// at its last valid pose, including its heading. Check terrain at both hubs.
export function clearance(env, b, x, z, h, people = true) {
  const mx = b.type === MX, B = mx ? YZ : BIKES[b.type], dx = -Math.sin(h), dz = -Math.cos(h);
  const a = B.frontF * b.scale, c = B.rearF * b.scale;
  const fx = x + a * dx, fz = z + a * dz, rx = x + c * dx, rz = z + c * dz;
  const w = env.world, y = b.y;
  if (blocked(w, fx, fz, y, 0.32) || blocked(w, x, z, y, 0.34) || blocked(w, rx, rz, y, 0.31)) return false;
  if (people && (occupied(env, fx, fz, y) || occupied(env, x, z, y))) return false;
  const near = mx ? b.floor ?? y : y;
  const ceiling = near + (mx ? .78 : .49);
  const front = w.supportY(fx, fz, ceiling), rear = w.supportY(rx, rz, ceiling);
  if (mx) {
    if (!Number.isFinite(front + rear) || Math.abs(front - rear) > (a - c) * .94
      || Math.max(front, rear) > near + .83 || Math.min(front, rear) < near - 1.15) return false;
  } else if (!(Math.abs(front - rear) < 0.46 && Math.abs(front - y) < 0.55 && Math.abs(rear - y) < 0.55)) return false;
  b.floor = rear + (front - rear) * -c / (a - c);
  b.grade = (front - rear) / (a - c);
  return true;
}

export function exitSpot(env, b) {
  const s = Math.sin(b.heading), c = Math.cos(b.heading), w = env.world;
  for (const [side, along] of [[-0.87, 0], [0.87, 0], [-0.8, -0.65], [0.8, -0.65], [0, -1.32], [0, 1.42]]) {
    const x = b.x + side * c - along * s, z = b.z - side * s - along * c;
    const y = w.supportY(x, z, b.y + 0.31);
    if (Math.abs(y - b.y) <= 0.34 && !blocked(w, x, z, y, 0.39)
      && !blocked(w, (x + b.x) / 2, (z + b.z) / 2, y, 0.32) && !occupied(env, x, z, y)) return { x, y, z };
  }
  return null;
}

export function struckByCar(b, world) {
  b.hit = 0;
  b.struck = null;
  // A car can hit a stationary rider between two probes. Mirror the
  // pedestrian hull test, including the height of a bridge or underpass.
  const cars = world.carHulls?.();
  if (cars) for (const car of cars) {
    if (Math.abs(car.speed) > 2.8 && sameLevel(b.y, car.y) && hullContains(car, b.x, b.z, .29)) {
      b.struck = car;
      b.hit = Math.abs(car.speed);
      b.v = 0;
      break;
    }
  }
}

export function driveBike(b, dt, input, env) {
  const B = BIKES[b.type], keys = input.keys;
  const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const brake = b.stopping || keys.has('Space') ? 1 : Math.max(0, input.moveZ) * 0.72;
  const gas = brake ? 0 : Math.max(0, -input.moveZ);
  const steer = b.stopping ? 0 : input.moveX;
  if ((b.sampleIn -= dt) <= 0) {
    b.sampleIn = 0.14;
    b.surface = bikeSurface(env.world, b.x, b.z, b.y);
  }
  const loose = b.surface === 'dirt';
  const power = sprint ? 4.1 : 2.85, top = (sprint ? 14.8 : 10.8) * (b.type === 2 ? 1.12 : 1);
  const drive = gas * power * Math.max(0, 1 - (b.v / top) ** 2);
  const drag = (loose ? 0.91 : b.surface === 'sett' ? 0.39 : 0.23) + (loose ? 0.022 : 0.009) * b.v ** 2;
  const gravity = b.v || gas ? -9.81 * Math.sin(b.pitch) : 0;
  b.v = clamp(b.v + (drive + gravity - drag - brake * (loose ? 5.9 : 8.4)) * dt, 0, 21);
  const wb = (B.frontF - B.rearF) * b.scale;
  // Limit lateral acceleration at speed. At rest the rider can shuffle
  // around on the planted foot, e.g. after riding nose first up to a wall.
  const limit = Math.min(0.52, Math.atan(wb * (loose ? 4.1 : 6.2) / Math.max(1, b.v * b.v)));
  b.steer = clamp(ease(b.steer, steer * limit, 10, dt), -limit, limit);
  const yawRate = Math.tan(b.steer) * Math.max(2.1, b.v) / wb;
  const steps = Math.max(1, Math.ceil(b.v * dt / 0.2));
  let moved = 0;
  struckByCar(b, env.world);
  for (let i = 0; i < steps; i++) {
    const dh = yawRate * dt / steps, h = b.heading - dh;
    const ds = b.v * dt / steps, dist = ds * Math.cos(b.pitch);
    const x = b.x - Math.sin(h) * dist, z = b.z - Math.cos(h) * dist;
    if (!dist && !dh) break;
    if (!clearance(env, b, x, z, h)) {
      b.hit = b.v;
      b.v = 0;
      // Take the load off the fork. Otherwise even turning in place can
      // fail the same contact test that just stopped forward motion.
      const back = Math.min(0.19, b.hit * 0.06);
      const bx = b.x + back * Math.sin(b.heading), bz = b.z + back * Math.cos(b.heading);
      if (back > .04 && clearance(env, b, bx, bz, b.heading, false) && !occupied(env, bx, bz, b.y)) {
        b.x = bx; b.z = bz;
        b.spin -= back / (B.wheelR * b.scale);
      }
      break;
    }
    b.x = x; b.z = z; b.heading = Math.atan2(Math.sin(h), Math.cos(h));
    moved += ds;
  }
  b.pitch = ease(b.pitch, Math.atan(b.grade), 14, dt);
  b.y = ease(b.y, b.floor, 32, dt);
  b.spin += moved / (B.wheelR * b.scale);
  b.stand = ease(b.stand, b.v < 0.34 ? 1 : 0, 10, dt);
  b.roll = ease(b.roll, clamp(Math.atan(b.v * yawRate / 9.81), -0.52, 0.52) - 0.12 * b.stand, 8, dt);
  b.pedal = drive > 0.04 && b.v > 0;
  b.brake = brake;
  const prev = b.gear;
  while (b.gear > 0 && b.v < gears[b.gear] * 6.3) b.gear--;
  if (b.pedal && b.gear < gears.length - 1 && b.v > gears[b.gear] * (sprint ? 11.6 : 9.8)) b.gear++;
  b.shift = prev !== b.gear && b.pedal;
  b.cadence = b.pedal ? b.v / gears[b.gear] : 0;
  if (b.pedal) b.crank += moved / gears[b.gear];
}
