import { driveStep } from './vehicles.js';
import { parkMotion } from './carcontrol.js';
import { smooth } from './ground-contact.js';

function stopped(c) {
  return !c.air && !c._pivot && Math.hypot(c.speed, c._lat ?? 0) < .035 && Math.abs(c.yaw ?? 0) < .025;
}

// The parked list also supplies hulls, map pins and traffic obstacles. Being
// in that list alone must never start physics on an AI car or a peer's copy.
export class DriverlessCars {
  active = new Map();

  release(c) {
    if (c.ai || c.proxy || c.pursuit || c.rocketWreck || c.sinking || c.tram) return;
    c.ctl = null;
    c.driveLoad = 0;
    c._brakeHold = false;
    c._parkKick = null;
    if (stopped(c)) parkMotion(c);
    else this.active.set(c, { age:0, freeBrake:0 });
  }

  step(dt, world, fleet, parked, driven, obstacles, room) {
    let others;
    for (const [c, ctl] of this.active) {
      if (c === driven || c.seats?.[0] || c.ai || c.pursuit || c.sinking || c.rocketWreck ||
          !fleet.has(c) || !parked.includes(c) || room?.taken?.(c)) {
        this.active.delete(c);
        continue;
      }
      if (!others) others = driven ? [...obstacles(), driven] : obstacles();
      // Rolling and engine resistance do most of the work. Ease on the
      // brake at walking pace and progressively on a long descent.
      ctl.age += dt;
      const speed = Math.hypot(c.speed, c._lat ?? 0);
      ctl.freeBrake = Math.max(.18 * (1 - smooth(1, 4, speed)), .52 * smooth(9, 20, ctl.age));
      driveStep(c, ctl, dt, world, others);
      if (!stopped(c)) continue;
      parkMotion(c);
      room?.park(c);
      this.active.delete(c);
    }
  }
}
