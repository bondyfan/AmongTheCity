import { wheelPoint } from './ground-contact.js';
import { SnowContact, snowCover } from './snow-contact.js';
import { SnowRuts } from './snow-ruts.js';
import { SnowSpray } from './snow-spray.js';
import { YZ } from './motocross/spec.js';

const MIN_COVER = .065;
const STEP = .24;

export function tyreHalfWidth(car) {
  const geo = car.wheels?.[0]?.geometry;
  if (geo && !geo.boundingBox) geo.computeBoundingBox();
  const box = geo?.boundingBox;
  return box ? Math.min(.21, Math.max(.085, (box.max.x - box.min.x) * .5)) : .115;
}

export class SnowTyres {
  constructor(scene) {
    this.surface = new SnowContact();
    this.ruts = new SnowRuts(scene);
    this.spray = new SnowSpray(scene);
    this.wheels = Array.from({ length: 4 }, () => ({
      prev: {}, next: {}, anchor: {}, chain: {}, dust: 0,
    }));
    this.mask = 0;
  }

  update(dt, car, world, depth, bike = null, contacts = null) {
    if (depth <= .05) {
      if (this.ruts.count) this.ruts.clear();
      if (this.spray.n) this.spray.clear();
      this.mask = 0;
      this.vehicle = null;
      return 0;
    }
    this.ruts.age(dt);
    this.spray.step(dt, car);
    const vehicle = car ?? bike;
    if (!vehicle || vehicle.air > 0 || !(dt > 0)) {
      this.mask = 0;
      this.vehicle = null;
      return 0;
    }

    const dx = vehicle.x - this.x, dz = vehicle.z - this.z;
    const distance = Math.hypot(dx, dz);
    const speed = bike ? bike.v : Math.abs(car.vGround ?? car.speed ?? distance / dt);
    const reset = this.vehicle !== vehicle || bike?.impact > 0 || this.world !== world || dt > .21 ||
      distance > Math.min(7, .55 + speed * dt * 1.65) ||
      Math.abs(vehicle.y - this.y) > .6 + .6 * distance ||
      Math.cos(vehicle.heading - this.heading) < .82;
    if (!reset && !distance && vehicle.heading === this.heading && vehicle.y === this.y) return 0;
    this.mask = 0;
    if (reset) {
      if (car) this.halfWidth = tyreHalfWidth(car);
      this.reverse = car?.speed < 0;
      this.surface.time = 0;
      this.spray.clear();
    }
    this.vehicle = vehicle; this.world = world;
    this.x = vehicle.x; this.y = vehicle.y; this.z = vehicle.z;
    this.heading = vehicle.heading;

    // Project the wheel centres to the contact plane, in the vehicle's
    // YXZ rotation order. Body sway and suspension shake do not move a tyre.
    const rx = Math.cos(vehicle.heading), rz = -Math.sin(vehicle.heading);
    const forward = rz * dx - rx * dz;
    if (Math.abs(forward) > distance * .25) this.reverse = forward < 0;
    // The motorcycle has already gathered the ground triangles for grip.
    // Read fresh points along the path between the slower grip samples.
    const surface = bike?.patch ?? this.surface;
    let prepared = false;
    let sum = 0;
    for (let i = 0; i < (bike ? 2 : 4); i++) {
      const w = this.wheels[i], side = i & 1 ? 1 : -1;
      const front = bike ? i === 0 : i < 2;
      const tyre = contacts?.[i];
      if (tyre ? !tyre.grounded : bike && front && bike.lift > .065) {
        w.chain.end = null;
        w.lifted = true;
        continue;
      }
      let slip, halfWidth = this.halfWidth, pitch = 0;
      if (bike) {
        if (!tyre) {
          const f = (front ? YZ.frontF : YZ.rearF) * bike.scale * Math.cos(Math.atan(bike.grade));
          w.next.x = bike.x + f * rz;
          w.next.z = bike.z - f * rx;
        }
        halfWidth = (front ? YZ.frontHalf : YZ.rearHalf) * bike.scale;
        // Eight rows per repeat, forty knobs around the tyre.
        pitch = 2 * Math.PI * (front ? YZ.wheelR : YZ.rearR) * bike.scale / 5;
        slip = front ? 0 : bike.slip;
        w.chain.front = front;
        w.chain.rotation = front ? 1 : (1-(bike.rearLock ?? 0))*(1+(bike.wheelSlip ?? 0));
      } else {
        if (!tyre) wheelPoint(w.next, car, i, rx, rz);
        const scrub = front ? car.slipF : car.slipR;
        slip = Math.min(1, scrub == null ? car.slip01 ?? 0 : scrub / 9);
      }
      const start = reset || w.lifted;
      w.lifted = false;
      const { x, z } = tyre ?? w.next;
      const x0 = w.prev.x, z0 = w.prev.z;
      const travel = start ? 0 : Math.hypot(x - x0, z - z0);
      const steps = Math.max(1, Math.ceil(travel / .41));
      const moved = travel > .04 * dt && speed > .04;
      // The trailing axle leaves the final pair of ruts. On reversing the
      // fronts become the trailing wheels. All four throw powder.
      // On the bike the two paths coincide on a straight, then diverge
      // in a turn or a slide. Roost already handles its rear spray.
      const trail = !!bike || front === this.reverse;
      if (start || !trail || !this.ruts.count || !moved && travel > 0) w.chain.end = null;
      if (start) w.dust = 0;
      for (let j = 1; j <= steps; j++) {
        const p = w.next;
        if (j === steps && tyre?.id != null && tyre.up != null) {
          p.x = x; p.z = z; p.y = tyre.y;
          p.sx = tyre.sx; p.sz = tyre.sz;
          p.depth = snowCover(depth, x, z, tyre);
        } else {
          if (car && !prepared) {
            surface.prepare(world, car.x, car.z, dt);
            prepared = true;
          }
          surface.sample(p, world, vehicle, j === steps ? x : x0 + (x-x0)*j/steps,
            j === steps ? z : z0 + (z-z0)*j/steps, depth);
        }
        const before = w.prev;
        const gap = start || Math.abs(p.y - before.y) > .15 + .7 * travel/steps;
        if (gap || p.depth < MIN_COVER || before.depth < MIN_COVER) {
          w.chain.end = null;
          Object.assign(w.anchor, p);
          w.dust = 0;
        } else if (moved) {
          if (car) this.spray.scatter(w, p, p.x - before.x, p.z - before.z, travel/steps,
            side*rx, side*rz, speed, slip);
          const ax = p.x - w.anchor.x, az = p.z - w.anchor.z;
          const d = Math.hypot(ax, az);
          if (trail && d >= STEP) {
            this.ruts.add(w.chain, w.anchor, p, ax, az, d, halfWidth * (1 + slip * .36), slip, pitch);
            Object.assign(w.anchor, p);
          }
        }
        if (!trail || !moved && travel > 0) Object.assign(w.anchor, p);
        w.prev = p; w.next = before;
      }
      if (w.prev.depth >= MIN_COVER) {
        this.mask |= 1 << i;
        if (moved) sum += w.prev.depth;
      }
    }
    return car ? sum * .25 : 0;
  }

  dispose() {
    this.ruts.dispose();
    this.spray.dispose();
  }
}
