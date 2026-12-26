import { KIND } from './birdsites.js';
import { MODE } from './birdflight.js';

// Seconds to clear the roof, a short ripple through the flock, one late
// frame and the sampling interval. A faster car sees the same time budget.
const LEAD = 1.18, LATE = .22;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

// Sweep a box along the velocity in its own frame. Unlike a point-to-ray
// distance this also catches the side of a sliding car and the rear in reverse.
function arrival(s, x, z, pad) {
  const dx = x - s.x, dz = z - s.z;
  if (Math.abs(dx) > s.range || Math.abs(dz) > s.range) return Infinity;
  const along = dx*s.fx + dz*s.fz, right = dz*s.fx - dx*s.fz;
  const l = s.halfLength + pad, w = s.halfWidth + pad;
  let enter = 0, exit = s.dt;
  if (s.lat) {
    const t = right/s.lat, r = w/Math.abs(s.lat);
    enter = Math.max(enter,t-r);
    exit = Math.min(exit,t+r);
  } else if (Math.abs(right) > w) return Infinity;
  if (s.speed) {
    const t = along/s.speed, r = l/Math.abs(s.speed);
    enter = Math.max(enter,t-r);
    exit = Math.min(exit,t+r);
  } else if (Math.abs(along) > l) return Infinity;
  return enter <= exit ? s.start + enter : Infinity;
}

// Reuse the paths and the closest hit. No per-bird allocations, terrain
// queries or vehicle model lookups in the inner loop.
export class BirdTraffic {
  paths = [];
  count = 0;
  heights = new Map();
  previous = new WeakMap();
  hit = {};

  constructor(env) {
    this.env = env;
    this.add = car => this._path(car);
  }

  sample(th) {
    const previousCount = this.count;
    this.count = 0;
    this.hit.car = null;
    this.focus = th;
    if (th.car) this._path(th.car);
    for (const car of th.cars ?? []) if (car !== th.car) this._path(car);
    this.env.otherCars?.(this.add);
    for (let i=this.count; i<previousCount; i++) this.paths[i].car = null;
  }

  _path(car) {
    let speed = car.speed ?? 0, lat = car._lat ?? 0, heading = car.heading;
    const len = car.len ?? 4.7, wid = car.wid ?? 1.9;
    const dx = car.x-this.focus.x, dz = car.z-this.focus.z;
    const radius = 145 + len + (Math.abs(speed)+Math.abs(lat)+5)*LEAD;
    if (dx*dx+dz*dz > radius*radius) return;
    // Lightweight callers may publish just successive positions and speed.
    if (!Number.isFinite(heading)) {
      let prev = this.previous.get(car);
      if (!prev) this.previous.set(car,prev={});
      if ((car.x-prev.x)**2+(car.z-prev.z)**2 > .000001)
        prev.heading = Math.atan2(prev.x-car.x,prev.z-car.z);
      prev.x = car.x; prev.z = car.z;
      heading = prev.heading;
      speed = Math.abs(speed);
    }
    let height = car.height ?? this.heights.get(car.kind);
    if (!height) {
      height = car.kind && this.env.world?.vehicleHeight?.(car.kind) || (len>6 ? 3.4 : 1.85);
      if (car.kind) this.heights.set(car.kind,height);
    }
    if (car.kind==='semi') height = Math.max(height,4);
    // At crawling speed allow for acceleration from the very first motion.
    // While stopped, leave only a small buffer at either bumper.
    const still = !speed && !lat;
    if (speed) speed += Math.sign(speed)*Math.max(0,3.8-Math.abs(speed)*.25);
    const yaw = still ? 0 : clamp(car.yaw || 0,-1.45,1.45);
    const steps = Math.abs(yaw)*(Math.abs(speed)+len) > .55 ? 4 : 1;
    const dt = LEAD/steps, turn = yaw*dt;
    let x = car.x, z = car.z;
    for (let i=0; i<steps; i++) {
      const s = this.paths[this.count] ??= {};
      this.count++;
      const a = (heading ?? 0) + (i+.5)*turn;
      s.fx = -Math.sin(a); s.fz = -Math.cos(a);
      s.speed = speed; s.lat = lat; s.dt = dt; s.start = i*dt;
      s.x = x; s.z = z; s.car = car; s.height = height;
      s.unknown = !Number.isFinite(heading);
      s.halfLength = len*.5 + (still ? .85 : .22);
      // Include the corner of the rotating bonnet and the sag of the arc.
      s.halfWidth = wid*.5 + Math.abs(turn)*(len*.25+Math.abs(speed)*dt*.13);
      s.range = s.halfLength+s.halfWidth+1+(Math.abs(speed)+Math.abs(lat))*dt;
      x += (s.fx*speed-s.fz*lat)*dt;
      z += (s.fz*speed+s.fx*lat)*dt;
    }
  }

  // Keep the original close-pass response on low signs and fences. Birds
  // above the pavement need not evacuate a lane a second in advance.
  nearPerch(f, up) {
    for (let i=0; i<this.count; i++) {
      const {car,start} = this.paths[i], speed = Math.abs(car.speed);
      if (start || !(speed > (up<1 ? .6 : 8))) continue;
      const r = up>1 ? (.72+.08*speed)*f.sp.nerve : 1.5+.07*speed;
      if ((f.x-car.x)**2+(f.z-car.z)**2 < r*r) return car;
    }
  }

  danger(f, birds) {
    const pad = .22+.16*f.sp.size;
    let first = Infinity, path;
    for (let i=0; i<this.count; i++) {
      const s = this.paths[i];
      if (s.start >= first) continue;
      if (f.state==='sit' && (Math.abs(f.x-s.x)>s.range+3 || Math.abs(f.z-s.z)>s.range+3)) continue;
      if (s.unknown) {
        // Without even two samples there is no evidence which lane it uses.
        const r = f.cand.road ? s.range : 1.5+.07*Math.abs(s.speed);
        if (!s.speed || (f.x-s.x)**2+(f.z-s.z)**2 >= r*r) continue;
      }
      for (const b of birds) {
        if (b.down || b.mode===MODE.GONE || b.fall) continue;
        const landing = b.mode===MODE.LAND || (b.mode===MODE.FLY && b.vy<0 && b.route?.seat);
        if (b.mode===MODE.FLY && !landing && (b.age>1.3 || b.y-b.launchY>s.height+1)) continue;
        const seat = landing ? b.route.seat : b;
        // Allow for changes of road grade, but ignore separate decks nearby.
        const car = s.car;
        const grade = .18*(Math.abs(seat.x-car.x)+Math.abs(seat.z-car.z));
        if (Number.isFinite(car.y) && Math.abs(seat.y-car.y)>s.height+.85+grade) continue;
        let eta = s.unknown ? .45 : arrival(s,b.x,b.z,pad);
        if (landing && b.y-seat.y < s.height+2) eta = Math.min(eta,arrival(s,seat.x,seat.z,pad));
        if (eta < first) { first = eta; path = s; }
      }
    }
    if (!path) return null;
    const hit = this.hit;
    hit.eta = first;
    hit.car = path.car;
    const speed = Math.hypot(path.speed,path.lat);
    hit.fx = speed ? (path.fx*path.speed-path.fz*path.lat)/speed : path.fx;
    hit.fz = speed ? (path.fz*path.speed+path.fx*path.lat)/speed : path.fz;
    hit.clearance = path.height + .34*f.sp.size+.25;
    // Keep the ripple when there is time. A late sighting shortens even
    // an existing wait (e.g. a pedestrian scared the same flock first).
    hit.delay = clamp(first-hit.clearance/4.6-LATE,0,.38);
    return hit;
  }

  react(owner, f) {
    if (!this.count || !f.birds) return;
    const ground = f.cand.kind===KIND.GROUND;
    if (!ground && !(f.departingUntil>owner._t)) return;
    if (f.state==='leaving' && !(f.departingUntil>owner._t)) return;
    const hit = this.danger(f,f.birds);
    if (!hit) return;
    const {car,delay,clearance,eta} = hit;
    // Break off a compromised approach, even if part of the flock has
    // touched down and the last member is still braking above the kerb.
    const abort = ground && f.state==='air' && (f.cand.hop || f.birds.some(b =>
      !b.down && (b.mode===MODE.SEAT || b.mode===MODE.LAND ||
        (b.mode===MODE.FLY && b.vy<0 && b.y-b.route.seat.y<clearance+2))));
    if (f.state==='sit' || abort) owner._flushFlock(f,car.x,car.z,true,abort,0,hit);
    for (const b of f.birds) {
      if (b.down || b.mode===MODE.GONE || b.fall) continue;
      if (b.mode===MODE.WAIT) b.t = Math.min(b.t,delay);
      if (b.mode!==MODE.WAIT && b.mode!==MODE.FLY) continue;
      const base = b.launchY;
      if (b.y >= base+clearance || b.age>1.3) continue;
      const time = !car.speed && !car._lat ? .65 : eta - (b.mode===MODE.WAIT ? b.t : 0);
      // Re-evaluate the remaining climb for acceleration and late turns.
      // Only a shortfall adds anything to the natural kick and first beats.
      b.clearY = base+clearance;
      b.escapeSpeed = clamp((b.clearY-b.y)/Math.max(.16,time-.06),4.6,11);
    }
  }
}
