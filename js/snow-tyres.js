import { SnowContact } from './snow-contact.js';
import { SnowRuts } from './snow-ruts.js';
import { SnowSpray } from './snow-spray.js';

const MIN_COVER = .065;
const STEP = .24;

function tyreHalfWidth(car) {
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

  update(dt, car, world, depth) {
    if (depth <= .05) {
      if (this.ruts.count) this.ruts.clear();
      if (this.spray.n) this.spray.clear();
      this.mask = 0;
      this.car = null;
      return 0;
    }
    this.ruts.age(dt);
    this.spray.step(dt);
    if (!car || car.air > 0 || !(dt > 0)) {
      this.mask = 0;
      this.car = null;
      return 0;
    }

    const dx = car.x - this.x, dz = car.z - this.z;
    const distance = Math.hypot(dx, dz);
    const speed = Math.abs(car.vGround ?? car.speed ?? distance / dt);
    const reset = this.car !== car || this.world !== world || dt > .21 ||
      distance > Math.min(7, .55 + speed * dt * 1.65) ||
      Math.abs(car.y - this.y) > .6 + .6 * distance ||
      Math.cos(car.heading - this.heading) < .82;
    if (!reset && !distance && car.heading === this.heading && car.y === this.y) return 0;
    this.mask = 0;
    if (reset) {
      this.halfWidth = tyreHalfWidth(car);
      this.reverse = car.speed < 0;
      this.surface.time = 0;
      this.spray.clear();
    }
    this.car = car; this.world = world;
    this.x = car.x; this.y = car.y; this.z = car.z;
    this.heading = car.heading;

    // Project the wheel centres to the contact plane, in the vehicle's
    // YXZ rotation order. Body sway and suspension shake do not move a tyre.
    const rx = Math.cos(car.heading), rz = -Math.sin(car.heading);
    const pitch = car._gp || 0, roll = car._gr || 0;
    const forward = rz * dx - rx * dz;
    if (Math.abs(forward) > distance * .25) this.reverse = forward < 0;
    this.surface.prepare(world, car.x, car.z, dt);
    let sum = 0;
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i], side = i & 1 ? 1 : -1;
      const front = i < 2;
      const wheel = car.wheels?.[i]?.position;
      const ox = wheel?.x ?? side * car.wid * .42;
      const oz = wheel?.z ?? (front ? -1 : 1) * car.len * .3;
      const right = ox * Math.cos(roll);
      const back = oz * Math.cos(pitch) + ox * Math.sin(roll) * Math.sin(pitch);
      const x = car.x + rx * right - rz * back;
      const z = car.z + rz * right + rx * back;
      const x0 = w.prev.x, z0 = w.prev.z;
      const travel = reset ? 0 : Math.hypot(x - x0, z - z0);
      const steps = Math.max(1, Math.ceil(travel / .41));
      const scrub = front ? car.slipF : car.slipR;
      const slip = Math.min(1, scrub == null ? car.slip01 ?? 0 : scrub / 9);
      const moved = travel > .04 * dt && speed > .04;
      // The trailing axle leaves the final pair of ruts. On reversing the
      // fronts become the trailing wheels. All four throw powder.
      const trail = front === this.reverse;
      if (reset || !trail || !this.ruts.count || !moved && travel > 0) w.chain.end = null;
      if (reset) w.dust = 0;
      for (let j = 1; j <= steps; j++) {
        const p = w.next;
        this.surface.sample(p, world, car, j === steps ? x : x0 + (x-x0)*j/steps,
          j === steps ? z : z0 + (z-z0)*j/steps, depth);
        const before = w.prev;
        const gap = reset || Math.abs(p.y - before.y) > .15 + .7 * travel/steps;
        if (gap || p.depth < MIN_COVER || before.depth < MIN_COVER) {
          w.chain.end = null;
          Object.assign(w.anchor, p);
          w.dust = 0;
        } else if (moved) {
          this.spray.scatter(w, p, p.x - before.x, p.z - before.z, travel/steps,
            side*rx, side*rz, speed, slip);
          const ax = p.x - w.anchor.x, az = p.z - w.anchor.z;
          const d = Math.hypot(ax, az);
          if (trail && d >= STEP) {
            this.ruts.add(w.chain, w.anchor, p, ax, az, d, this.halfWidth * (1 + slip * .36), slip);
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
    return sum * .25;
  }

  dispose() {
    this.ruts.dispose();
    this.spray.dispose();
  }
}
