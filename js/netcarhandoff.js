// A traffic slot stops moving at the first press of E. Its driver's
// vehicle descriptor arrives later, after the walk, door and seat animation.
// Keep the original three.js object in the scene until its replacement is
// actually ready. Only the driver simulates it from then on.
import { unlock } from './carlocks.js';
import { setDriver } from './cardoor.js';
import { parkMotion } from './carcontrol.js';

export function driving(v) {
  return v?.k === 'car' && (v.st ?? v.seat ?? 0) === 0;
}

export class CarHandoff {
  constructor(parked) {
    this.parked = parked;
    this.waiting = new Map();
    this.driven = new Map();
  }

  take(ev, traffic) {
    if (!traffic || typeof ev.key !== 'string' || ev.key.length > 80) return;
    const gen = Number.isFinite(ev.gen) ? ev.gen : undefined;
    if (ev.type === 'steal_g' && gen === undefined) return;
    if (ev.keep === 1 && gen !== undefined && typeof ev.from === 'string') {
      for (const car of traffic.cars) {
        const ref = traffic.stealRef(car);
        if (!ref || ref.key !== ev.key || ref.gen !== gen) continue;
        this.cancel(ev.from);
        car.cid='t:'+ref.key+'#g'+gen;
        car.ignition = 'running';
        traffic.steal(car);
        parkMotion(car);
        unlock(car);
        this.waiting.set(ev.from, { car, age: 0 });
        break;
      }
    }
    // A generation can have a ghost and an empty replacement slot. Retire
    // both as before, including when a peer never loaded this part of town.
    traffic.claimSlot(ev.key, gen);
  }

  cancel(uid) {
    const entry = this.waiting.get(uid);
    if (!entry) return;
    this.waiting.delete(uid);
    this.parked.push(entry.car);
  }

  tick(dt) {
    // Recovery for an interrupted walk or a lost cancellation packet.
    for (const [uid, entry] of this.waiting) if ((entry.age += dt) > 12) this.cancel(uid);
  }

  // The host's mesh is already in the scene. Drop the local copy out of
  // both the rendered scene and the list E and the collision checks use.
  swap(uid, veh, host) {
    if (!host || this.driven.has(uid)) return;
    let car = this.waiting.get(uid)?.car;
    if (!car && typeof veh.cid==='string') {
      const i=this.parked.findIndex(c=>!c.owned && !Number.isInteger(c.parkIdx) && c.cid===veh.cid && c.kind===host.kind);
      if (i>=0) car=this.parked.splice(i,1)[0];
    }
    if (car && car.kind === host.kind && ((veh.cid && veh.cid===car.cid) || Math.hypot(car.x - veh.x, car.z - veh.z) < 12)) {
      this.waiting.delete(uid);
      setDriver(car, null);
    } else {
      this.cancel(uid);
      // A kerb or lot car, or an earlier steal now parked on the street.
      // Fleet cars are handled separately by their stable parkIdx.
      const p = veh.pickup;
      if (Number.isInteger(veh.pk) || !Array.isArray(p) || p.length !== 2 ||
          !p.every(Number.isFinite) || Math.hypot(p[0]-veh.x, p[1]-veh.z) > 5) return;
      const i = this.parked.findIndex(c => !Number.isInteger(c.parkIdx) && !c.owned &&
        c.kind === host.kind && c.color === host.color && Math.hypot(c.x-p[0],c.z-p[1]) < 0.6);
      if (i < 0) return;
      car = this.parked.splice(i, 1)[0];
    }
    car.mesh.visible = false;
    this.driven.set(uid, car);
  }

  release(uid, pose) {
    this.cancel(uid);
    const car = this.driven.get(uid);
    if (!car) return;
    this.driven.delete(uid);
    if (pose && !pose.riding && Number.isFinite(pose.x) && Number.isFinite(pose.z)) {
      car.x = pose.x;
      car.z = pose.z;
      if (Number.isFinite(pose.y)) car.y = pose.y;
      if (Number.isFinite(pose.heading)) car.heading = pose.heading;
      car.mesh.position.set(car.x, car.y, car.z);
      car.mesh.rotation.y = car.heading;
    }
    parkMotion(car);
    car.mesh.visible = true;
    unlock(car);
    this.parked.push(car);
  }

  reset(ghosts) {
    for (const uid of this.waiting.keys()) this.cancel(uid);
    for (const uid of this.driven.keys()) this.release(uid, ghosts?.pose(uid));
  }
}
