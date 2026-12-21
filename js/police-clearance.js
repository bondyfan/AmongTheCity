import { bodyGap } from './traffic-clearance.js';
import { sameLevel } from './levelsep.js';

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
  for (const other of police._pool ?? []) {
    if (!other.free && other.car && closes(car, x, z, heading, other.car)) return true;
  }
  if (police.traffic?.cars) {
    for (const other of police.traffic.cars) {
      if (closes(car, x, z, heading, other)) return true;
    }
  }
  return false;
}
