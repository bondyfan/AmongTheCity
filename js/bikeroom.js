// The relay already broadcasts opaque player state. Bicycles travel outside
// veh, which would otherwise claim a car seat and spawn a network car.
// One version per machine. A mount and a park each advance it. The smaller
// uid breaks a simultaneous claim. Re-advertise one parked change per packet
// for late arrivals, never the city's entire stock of parked bikes.
import { BIKES } from './bikemodel.js';
import { makeRidePose } from './poses.js';
import { makePedal } from './gait.js';

export function poseBike(c, b) {
  if (b.rider !== c) {
    b.rider = c;
    c.actStop?.();
    c.sitPose(1); // use the procedural joint driver on modelled characters
    b.ridePose = makeRidePose(c.parts);
    b.pedalPose = makePedal(c.parts);
    b.scale = c.group.scale.y * -c.parts.kneeL.position.y / 0.415;
  }
  const fit = BIKES[b.type].fit;
  c.group.position.set(b.x, b.y, b.z);
  c.group.rotation.set(b.pitch, b.heading, -b.roll, 'YXZ');
  b.ridePose(fit, b.steer, b.stand);
  b.pedalPose(fit, b.crank, b.stand, b.roll);
  c.fist?.(0.76);
}

export function standUp(c, h) {
  c.group.rotation.set(0, h, 0, 'XYZ');
  c.actStop?.();
  c.standPose();
}

const round = x => Math.round(x * 1000) / 1000;
const key = b => [b.id, b.rev, b.type, b.paint];
function valid(a) {
  return Array.isArray(a) && a.length === 10 && typeof a[0] === 'string'
    && /^(start:[a-z-]+:[01]|rack:-?\d+:-?\d+)$/.test(a[0]) && a[0].length <= 50
    && Number.isSafeInteger(a[1]) && a[1] > 0 && a[1] < 1e9
    && [0, 1, 2].includes(a[2]) && Number.isInteger(a[3]) && a[3] >= 0 && a[3] <= 0xffffff
    && a.slice(4).every(v => Number.isFinite(v) && Math.abs(v) < 1e6);
}

export class BikeRoom {
  constructor() {
    this.parked = new Map();
    this.taken = new Map();
    this.own = [];
    this.next = 0;
  }

  park(b) {
    if (!this.own.includes(b.id)) this.own.push(b.id);
    this.next = this.own.indexOf(b.id);
    this.parked.set(b.id, b);
  }

  packet(b) {
    const data = {};
    if (b) data.bike = [...key(b), round(b.pitch), round(b.roll), round(b.steer),
      round(b.crank % (2 * Math.PI)), round(b.stand), round(b.cadence)];
    if (this.own.length) {
      const o = this.parked.get(this.own[this.next++ % this.own.length]);
      if (o && o !== b && !this.taken.has(o.id))
        data.bikePark = [...key(o), round(o.x), round(o.y), round(o.z), round(o.heading), round(o.crank), round(o.pitch)];
    }
    return data;
  }

  sync(peers, active, uid) {
    this.taken.clear();
    if (!peers) return false;
    for (const r of peers.values()) {
      if (r.bikePacket === r.state) continue;
      r.bikePacket = r.state;
      const a = r.state?.bikePark;
      if (valid(a)) {
        const [id, rev, type, paint, x, y, z, heading, crank, pitch] = a;
        if ((this.parked.get(id)?.rev ?? 0) < rev && this.parked.size < 4096) {
          this.parked.set(id, { id, rev, type, paint, x, y, z, heading, crank, pitch,
            steer: 0, roll: -0.08, spin: 0, scale: 0.9, lit: false });
        }
      }
      const m = r.state?.bike;
      r.mount = !r.state?.veh && valid(m) && m.slice(4, 7).every(v => Math.abs(v) < 1)
        && Math.abs(m[7]) < 7 && m[8] >= 0 && m[8] <= 1 && m[9] >= 0 && m[9] <= 40 ? m : null;
    }
    for (const [peer, r] of peers) {
      const m = r.mount;
      if (!m || m[1] <= (this.parked.get(m[0])?.rev ?? 0)) continue;
      const old = this.taken.get(m[0]);
      if (old && (old.mount[1] > m[1] || (old.mount[1] === m[1] && old.uid < peer))) continue;
      if (active?.id === m[0] && (active.rev > m[1] || (active.rev === m[1] && uid < peer))) continue;
      this.taken.set(m[0], r);
    }
    return !!active && (this.taken.has(active.id) || (this.parked.get(active.id)?.rev ?? 0) > active.rev);
  }

  pose(r, dt) {
    const m = r.mount;
    if (!m || this.taken.get(m[0]) !== r) {
      if (r.cycle) { standUp(r.cit, r.h); r.cycle = null; }
      return false;
    }
    const [id, , type, paint, pitch, roll, steer, crank, stand, cadence] = m;
    const b = r.cycle ??= { spin: 0, crank, x: r.x, z: r.z };
    const ds = Math.hypot(b.x - r.x, b.z - r.z);
    b.id = id; b.type = type; b.paint = paint;
    b.x = r.x; b.y = r.y; b.z = r.z; b.heading = r.h;
    b.stand = stand; b.pitch = pitch; b.roll = roll; b.steer = steer;
    const delta = crank - b.crank;
    b.crank += cadence * dt + Math.atan2(Math.sin(delta), Math.cos(delta)) * Math.min(1, dt * 9);
    poseBike(r.cit, b);
    b.spin += ds / (BIKES[type].wheelR * b.scale);
    r.seated = false;
    return true;
  }
}
