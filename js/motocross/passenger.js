import { MX } from './spec.js';
import { helmet } from './helmet.js';
import { blocked } from '../bikedrive.js';

// NetGame.lastSeen is measured on this client's monotonic clock.
const nowMs = () => performance.now();
const fresh = (r, now) => r?.near && r.state && !r.state.down && now-r.lastSeen<1800;
const speed = r => Number.isFinite(r.state.s) ? Math.abs(r.state.s) : 0;
const matches = (a, host, b) => Array.isArray(a) && a.length === 3 &&
  a[0] === host && a[1] === b.id && a[2] === b.rev;
const near = (x, y, z, b) => Math.abs(y - b.y) < .75 && Math.hypot(x-b.x,z-b.z) <= 2.2;

// Keep a single owner of the bike. A rider asks for the back seat on a
// specific mount revision. Only the driver's echo seats them on any client.
export class RearSeat {
  constructor(room) { this.room = room; }

  packet(data, b) {
    if (b?.pillion) data.back = [b.pillion, b.id, b.rev];
    else if (!b && this.request) data.askBack = this.request.key;
    else if (b?.type === MX && this.guest) data.guest = this.guest;
  }

  sync(net, b) {
    this.uid = net?.uid;
    this.driver = b?.type === MX && !b.pillion ? b : null;
    if (!net || !this.driver) { this.guest = null; return; }
    const now = nowMs();
    const prev = this.guest;
    this.guest = null;
    for (const [id, r] of net.remotes) {
      const s = r.state;
      if (!fresh(r,now) || s.bike || s.veh || s.water || id === net.uid) continue;
      if (id === prev && matches(s.back,net.uid,b)) { this.guest = id; return; }
      if (b.air || Math.abs(b.v) > 1.5 || b.stopping ||
          !matches(s.askBack,net.uid,b) || !near(r.x,r.y,r.z,b)) continue;
      if (id === prev) { this.guest = id; return; }
      if (!this.guest || id < this.guest) this.guest = id;
    }
  }

  nearby(p, world) {
    if (!this.uid || p.bike || p.held != null || !p.canReskin()) return;
    let best, dist = Infinity;
    const now = nowMs();
    for (const r of this.room.taken.values()) {
      const b = r.cycle;
      if (!fresh(r,now) || b?.type !== MX || b.id !== r.mount[0] || b.rev!==r.mount[1] || speed(r)>1.5 ||
          (r.state.guest && r.state.guest !== this.uid) || !near(p.pos.x,p.y,p.pos.z,b)) continue;
      const d = Math.hypot(p.pos.x-b.x,p.pos.z-b.z);
      if (d>=dist || blocked(world,(p.pos.x+b.x)/2,(p.pos.z+b.z)/2,p.y,.29)) continue;
      best = r;
      dist = d;
    }
    return best;
  }

  ask(r) {
    this.request = {key:[r.uid,r.mount[0],r.mount[1]], until:nowMs()+2500};
  }

  accept(p, world) {
    if (!this.request) return;
    const {key,until} = this.request;
    const r = this.nearby(p,world);
    if (nowMs() > until || !r || !matches(key,r.uid,r.cycle)) {
      this.request = null;
      return false;
    }
    if (r.state.guest !== this.uid) return;
    this.request = null;
    return {pillion:r.uid, id:key[1], rev:key[2], type:MX, gear:0};
  }

  host(b) {
    const r = this.room.taken.get(b.id);
    return fresh(r,nowMs()) && r.uid === b.pillion && r.mount[1] === b.rev &&
      r.state.guest === this.uid && r.cycle?.id === b.id && r.cycle.rev===b.rev ? r : null;
  }

  // Resolve after the network interpolation pass, even if the passenger
  // joined the room before the driver.
  resolve(r) {
    const a = r.state?.back;
    if (!Array.isArray(a) || r.state.veh || r.mount || r.state.water || !fresh(r,nowMs())) return;
    if (a[0] === this.uid) {
      if (this.driver && this.guest === r.uid && matches(a,this.uid,this.driver)) return this.driver;
      return;
    }
    const host = this.room.taken.get(a[1]);
    if (fresh(host,nowMs()) && host.state.guest === r.uid && host.cycle?.type === MX &&
        host.mount?.[1]===host.cycle.rev &&
        matches(a,host.uid,host.cycle)) return host.cycle;
  }
}

export function sitBehind(c, b) {
  const j = c.parts;
  helmet(c,true);
  c.sitPose(1,.24,true);
  const scale = -j.kneeL.position.y / .415;
  const hip = c.avatar ? c.avatar.rig.dims.pelvisY * j.cluster.scale.y : j.legL.position.y;
  const rise = .045 * b.crank;
  j.body.position.set(0, (1.09+rise)*scale-hip, .535*scale);
  j.torso.rotation.set(-.22-rise,0,-.12*b.roll);
  j.head.rotation.set(.16,.08,.08*b.roll);
  for (const [side,sign] of [['L',1],['R',-1]]) {
    j['leg'+side].rotation.set(1.02,0,-sign*.29);
    j['knee'+side].rotation.x=-1.52;
    j['arm'+side].rotation.set(.64,0,-sign*.14);
    j['elbow'+side].rotation.x=.64;
  }
  c.group.position.set(b.x,b.y,b.z);
  c.group.rotation.set(b.pitch,b.heading,-b.roll,'YXZ');
}
