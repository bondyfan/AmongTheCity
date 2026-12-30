import { hash32, rnd01, SITE } from './crowdsites.js';
import { approach, nearPlay } from './outdoor-space.js';
import { climate } from './climate.js';
import { inLandmark, landmarkProp } from './landmarks.js';
import { CHUNK } from './config.js';
import { approachTime, approachFraction } from './pedestrian-locomotion.js';

const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t*t*(3-2*t);

// Only a solo walker takes a break. Cache the static geometry on the route,
// not on a particular body. Never let a local choice of weather or neighbours
// change the length of the trip for a late joiner.
export function planPause(sys, f, taken) {
  const r = f.steps[0].r;
  const seed = f.seed;
  if (f.span < 21 || rnd01(hash32(seed,31)) > .82) return;
  for (let k=0; k<4; k++) {
    const i = Math.floor((.17 + .66*rnd01(hash32(seed,32,k)))*r.p.length);
    const [x,z,dx,dz,width] = r.p[i];
    if (width < .94 || taken.some(t => (t.x-x)**2+(t.z-z)**2 < 6**2)) continue;
    if (sys.sites.has(SITE.ZEBRA,x,z,5) || sys.sites.has(SITE.STOP,x,z,4)) continue;
    const sign = hash32(seed,33,k)&1 ? 1 : -1;
    const offset = sign * (width + .34);
    const tx = x - dz*offset, tz = z + dx*offset;
    if (sys.drive.on(tx,tz,0,.68) || !approach(sys.city.chunkIndex,x,z,tx,tz)) continue;
    const arc = r._pedCum[i];
    const duration = Math.min(f.span*.44, 13 + rnd01(hash32(seed,34))*28);
    const pause = { x:tx, z:tz, dx:dx*sign, dz:dz*sign, duration,
      at:sign > 0 ? arc : 2*f.span-arc, smoke:!nearPlay(sys.city.chunkIndex,tx,tz) };
    taken.push(pause);
    return pause;
  }
}

// Do not approach the back of a bench or one omitted by the landmark mesh.
// Stand with the shins in front of the seat until the hips start to fold.
export function benchApproach(sys, px, pz, q, tx, tz) {
  const index = sys.city.chunkIndex;
  const cell = index?.get(Math.floor(q.x/CHUNK)+','+Math.floor(q.z/CHUNK));
  if (inLandmark(cell?.buildings,q.x,q.z) || landmarkProp(q.x,q.z)) return false;
  const front = (px-q.x)*Math.sin(q.h)+(pz-q.z)*Math.cos(q.h);
  return front >= .39 && approach(index,px,pz,tx,tz,q) && clearSteps(sys,px,pz,tx,tz);
}

// Probe just once per visit. A car can have parked, or a tree or lamp
// streamed in, after the route was planned.
function clearSteps(sys,px,pz,tx,tz) {
  const y = sys._gy(px,pz);
  const n = Math.ceil(Math.hypot(tx-px,tz-pz)/.54);
  let prev = y;
  for (let i=1; i<=n; i++) {
    const x = px+(tx-px)*i/n, z = pz+(tz-pz)*i/n;
    const h = sys._gy(x,z);
    if (!Number.isFinite(h) || Math.abs(h-y)>.42 || Math.abs(h-prev)>.18 || sys.drive.on(x,z,0,.33) ||
        sys.world?.collide?.({x,z},.29,{aboveY:h+.3,yLo:h+.08,yHi:h+1.65,interior:true})) return false;
    prev = h;
  }
  return true;
}

export function fairOutside(hour) {
  return hour >= 6.5 && hour < 22 && climate.rain < .07 && climate.flakes < .07 && climate.snow < .35;
}

export function pausePose(p, spot, visit, tIn, tOut, start, out, sys) {
  if (sys && p.checkedPause !== visit) {
    p.checkedPause = visit;
    p.pauseClear = clearSteps(sys,start.x,start.z,spot.x,spot.z);
  }
  if (p.pauseClear === false) {
    out.x = start.x; out.z = start.z;
    out.dx = start.dx; out.dz = start.dz;
    out.moving = false;
    out.sit = 0;
    return out;
  }
  const mx = spot.x-start.x, mz = spot.z-start.z, gap = Math.hypot(mx,mz);
  const tm = Math.min(tIn,tOut), move = approachTime(gap/1.05,.45);
  const u = approachFraction(tm,move);
  out.x = start.x+mx*u; out.z = start.z+mz*u;
  out.moving = u < 1;
  out.sit = 0;
  if (out.moving) {
    const step = (tIn<tOut ? 1 : -1)/(gap || 1);
    out.dx = mx*step; out.dz = mz*step;
  } else {
    const angle = .62 + rnd01(hash32(p.pid,visit,38))*1.23;
    out.dx = Math.cos(angle)*spot.dx + Math.sin(angle)*spot.dz;
    out.dz = Math.cos(angle)*spot.dz - Math.sin(angle)*spot.dx;
    p.outside = spot;
    p.pauseWeight = smooth((tm-move)/.89);
    p.pauseAge = tIn-move;
    p.pauseVisit = visit;
  }
  return out;
}
