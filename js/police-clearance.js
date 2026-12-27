import { bodyGap } from './traffic-clearance.js';
import { sameLevel } from './levelsep.js';
import { blockedResponse } from './emergency-lane.js';

// The ordinary following envelope handles braking. At a junction or during
// a free turn, check the actual hull too, including a tank's wider tracks.
// A vehicle nudged into another by the player can always move back out.
function closes(car, x, z, heading, other) {
  const dx = x - other.x, dz = z - other.z;
  if (dx * dx + dz * dz > 225 || other === car || !sameLevel(car.y, other.y)) return false;
  const len = car.len ?? 4.6, wid = car.wid ?? 1.8;
  const ol = other.len ?? 4.6, ow = other.wid ?? 1.8;
  const next = bodyGap(x, z, heading, len, wid, other.x, other.z, other.heading, ol, ow);
  return next < 0.18 && next < bodyGap(car.x, car.z, car.heading, len, wid,
    other.x, other.z, other.heading, ol, ow);
}

export function blockedMove(police, car, x, z, heading) {
  // Sample the leading bumper, including both corners. A long step must not
  // carry the front bumper through a narrow building at a junction.
  if (police.city?.buildingAt && !police._losOff) {
    const dx=x-car.x, dz=z-car.z, dh=Math.atan2(Math.sin(heading-car.heading),Math.cos(heading-car.heading));
    const half=(car.len ?? 4.6)/2, side=(car.wid ?? 1.8)/2;
    const lead=dx*Math.sin(heading)+dz*Math.cos(heading)>0 ? -half : half;
    const n=Math.max(1,Math.ceil((Math.hypot(dx,dz)+Math.abs(dh)*half)/.65));
    for (let i=1;i<=n;i++) {
      const t=i/n, h=car.heading+t*dh, fx=-Math.sin(h), fz=-Math.cos(h);
      const a=car.x+t*dx+fx*lead, b=car.z+t*dz+fz*lead;
      if (police._blocked(a,b) || police._blocked(a-fz*side,b+fx*side) ||
          police._blocked(a+fz*side,b-fx*side)) return true;
      if (dh && (police._blocked(a-2*fx*lead-fz*side,b-2*fz*lead+fx*side) ||
          police._blocked(a-2*fx*lead+fz*side,b-2*fz*lead-fx*side))) return true;
    }
  }
  for (const other of police._pool ?? []) {
    if (!other.free && other.car && closes(car, x, z, heading, other.car)) return true;
  }
  if (police.traffic?.responses?.has(car))
    return blockedResponse(police.traffic,car,{x,z,heading});
  if (police.traffic?.cars) {
    for (const other of police.traffic.cars) {
      if (closes(car, x, z, heading, other)) return true;
    }
  }
  for (const other of police.traffic?.parkedHulls ?? [])
    if (closes(car,x,z,heading,other)) return true;
  return false;
}
