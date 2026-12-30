// ---- carentry.js: getting into a car through its door, and out again ---------
//
// js/player.js owns the boarding state machine (walk to the vehicle, sit, ride,
// step out). For a helicopter or a jet that is still a slide from the flank to
// the seat. For a car with a door (js/cardoor.js doorSpec) it is this:
//
//   in    walk to where you stand to open it ─▶ reach   a hand to the handle
//                                                 │
//                              locked ◀───────────┴───────────▶ open
//                     tug   two pulls, it does                  the door swings
//                           not give, walk away                 out in the hand
//                                                                 │
//                                                               enter  round the
//                                                                 │    door, duck,
//                                                                 ▼    sit
//                                                         seated (player.js)
//                                                         + the arm goes out and
//                                                           pulls the door shut
//
//   out   open  the door goes out from the seat ─▶ out  round it onto the road
//                                                  └─▶ stay to push it shut
//                                                      or walk away, door open
//
// The body is kept in the CAR's frame the whole way (a car being boarded may
// still be creeping), and the door itself is js/cardoor.js setDoor(car, seat,
// 0..1). Player methods call in here with `p`, the Player.

import { SIT_DROP } from './seating.js';
import { armourDoor, boardArmour, leaveArmour } from './armour-entry.js';
import { setDoor, doorSpec } from './cardoor.js';
import { startMotion, enterCar, leaveCar, closeFromSeat, closeFromOutside } from './car-entry-motion.js';
import { reachPose, tugPose, swingPose, duckPose, pullDoorPose, haulPose, stepOutPose } from './bodymoves.js';

const T_REACH = 0.24, T_TUG = 0.95, T_OPEN = 0.42, T_ENTER = 0.74, T_SHUT = 0.40, T_JACK = 0.62;
const T_XOPEN = 0.28, T_XOUT = 0.81, T_XSHUT = 0.34;
const EXIT_PAUSE = 0.30;
const TWO_PI = Math.PI * 2;
const smooth = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const wrap = (a) => ((a + Math.PI) % TWO_PI + TWO_PI) % TWO_PI - Math.PI;

/** The door this boarding goes through, or null (no door: the old slide). */
export function entryDoor(veh, seat) {
  if (!veh || typeof veh.kind !== 'string' || seat > 1) return null;
  if (veh.armourKind) return armourDoor(veh,seat);
  try { return doorSpec(veh.kind, seat); } catch { return null; }
}

// Match runOut's walking threshold. A rolling car can stop before landing.
export function canStandAtDoor(veh, door, voluntary) {
  return voluntary && door && !door.armour && Math.hypot(veh.speed ?? 0, veh._lat ?? 0) < .6;
}

// a heading (game convention) for a direction given in the car's frame
function headingOf(veh, lx, lz) {
  const ch = Math.cos(veh.heading), sh = Math.sin(veh.heading);
  return Math.atan2(-(lx * ch + lz * sh), -(-lx * sh + lz * ch));
}

function place(p, veh, lx, ly, lz, heading) {
  const ch = Math.cos(veh.heading), sh = Math.sin(veh.heading);
  p.pos.x = veh.x + lx * ch + lz * sh;
  p.pos.z = veh.z - lx * sh + lz * ch;
  p.y = (veh.y ?? veh.mesh?.position.y ?? 0) + ly;
  p.heading = heading;
  p.mesh.position.set(p.pos.x, p.y, p.pos.z);
  p.mesh.rotation.y = heading;
}

/**
 * One step of a boarding that has reached the door (b.phase is past 'walk').
 * b: the player's boarding record, with door (the spec), sx/sy/sz (where the
 * feet stand, car frame), fromH. `a` is the seat the body will sit on.
 */
export function entryStep(p, b, dt, a) {
  if (b.door.armour) return boardArmour(p,b,dt,a,place);
  const veh = b.veh, d = b.door, parts = p._cit.parts;
  const right = d.side < 0;                  // the hand that is nearer the handle
  const faceH = headingOf(veh, d.handle.x - b.sx, d.handle.z - b.sz);
  b.t += dt;
  // Returning through a door left wide open skips the handle and opening sound.
  if (b.phase === 'reach' && !b.locked && !b.jack && veh._door?.seat === b.seat && veh._door.k === 1)
    b.phase = 'enter';
  b.motion ??= startMotion(p, b);
  if (b.motion) return enterCar(p, b, a, place);

  if (b.phase === 'reach') {
    const k = Math.min(1, b.t / T_REACH);
    place(p, veh, b.sx, b.sy, b.sz, b.fromH + wrap(faceH - b.fromH) * smooth(k));
    p._stand();
    reachPose(parts, k, right);
    if (k < 1) return;
    b.phase = b.locked ? 'tug' : 'open'; b.t = 0;
    if (b.locked) b.onLocked?.(); else b.onDoor?.();
    return;
  }
  if (b.phase === 'tug') {
    const k = Math.min(1, b.t / T_TUG);
    place(p, veh, b.sx, b.sy, b.sz, faceH);
    p._stand();
    tugPose(parts, k, right);
    if (k >= 1) { b.refused = true; p.cancelBoarding(); }
    return;
  }
  if (b.phase === 'open') {
    const k = Math.min(1, b.t / T_OPEN);
    setDoor(veh, b.seat, smooth(k));
    place(p, veh, b.sx, b.sy, b.sz, faceH);
    p._stand();
    swingPose(parts, k, right);
    if (k >= 1) { b.phase = b.jack ? 'jack' : 'enter'; b.t = 0; }
    return;
  }
  if (b.phase === 'jack') {
    // somebody is sitting there: both hands in, a heave, and b.onJack() has
    // them out on the road (js/carjack.js) before we take the seat
    const k = Math.min(1, b.t / T_JACK);
    setDoor(veh, b.seat, 1);
    place(p, veh, b.sx, b.sy, b.sz, faceH);
    p._stand();
    haulPose(parts, k, right);
    if (k >= 0.42 && !b.jacked) { b.jacked = true; b.onJack?.(); }
    if (k >= 1) { b.phase = 'enter'; b.t = 0; }
    return;
  }
  // 'enter': round the open door, over the sill, into the seat
  const k = Math.min(1, b.t / T_ENTER), e = smooth(k);
  setDoor(veh, b.seat, 1);
  const sillX = d.side * ((veh.wid ?? 1.8) / 2 + 0.10), sillZ = a.z + 0.06;
  const u = 1 - e;
  const lx = u * u * b.sx + 2 * u * e * sillX + e * e * a.x;
  const lz = u * u * b.sz + 2 * u * e * sillZ + e * e * a.z;
  const ty = a.y - SIT_DROP;
  const ly = b.sy + (ty - b.sy) * smooth((k - 0.3) / 0.7) + Math.sin(e * Math.PI) * 0.05;
  place(p, veh, lx, ly, lz, faceH + wrap(veh.heading - faceH) * smooth(k / 0.8));
  p._sit(smooth((k - 0.30) / 0.70));
  duckPose(parts, k, right);
  if (k >= 1) {
    // seated: the arm goes out and the door comes shut behind the handover
    // (set first: onSeated, inside _finishBoard, can see that a door is coming)
    p.doorAnim = { veh, seat: b.seat, t: 0, T: T_SHUT, pull: true, left: d.side < 0, onShut: b.onShut ?? null };
    p._finishBoard(b, veh, a);
  }
}

/** A boarding given up with the door already moving: let it fall shut. */
export function entryCancel(p, b) {
  if (b.door?.armour) {
    if (b.door.lid) b.door.lid.position.x=-.533;
    if (b.phase!=='walk') place(p,b.veh,b.sx,b.sy,b.sz,b.fromH);
    return;
  }
  if (b.door && (b.phase === 'open' || b.phase === 'enter' || b.phase === 'jack')) {
    if (b.motion && b.phase === 'enter') place(p, b.veh, b.sx, b.sy, b.sz, p.heading);
    p.doorAnim = { veh: b.veh, seat: b.seat, t: 0, T: T_XSHUT, pull: false, left: false,
      from: b.veh._door?.k ?? (b.motion ? 0 : 1), onShut: b.onShut ?? null };
  }
}

/**
 * One step of the door swinging shut on its own record (player.doorAnim),
 * whatever the body is doing meanwhile. Returns false when it is done.
 */
export function doorStep(p, dt, input) {
  const d = p.doorAnim, veh = d.veh;
  if (!veh.mesh?.parent) { p.doorAnim = null; return false; }
  const out = d.outside;
  if (out) {
    // Let go permanently on the first step, even if the player stops again.
    // Once pushed, the door has its own momentum and can finish without us.
    const away = p.boarding || p.inCar || p.held != null || p.vault || !p.grounded || p.speed > 0 ||
      Math.hypot(input.moveX, input.moveZ) > 1e-3 || input.keys.has('Space') || input.touch?.jump ||
      Math.hypot(p.pos.x - out.x, p.pos.z - out.z) > .05 ||
      Math.hypot(veh.x - out.cx, veh.z - out.cz) > .20;
    if (veh._door !== out.leaf || (away && d.t < 0)) { p.doorAnim = null; return false; }
    if (away) d.outside = null;
  }
  d.t += dt;
  if (d.t < -1e-8) return true;
  if (d.t < 0) d.t = 0;
  const k = Math.min(1, d.t / d.T);
  // slow off the stop, fast into the latch: a door that is pulled, not lowered
  if (veh.armourKind) {
    if (veh.armourDrive.lid) veh.armourDrive.lid.position.x=-.533;
  } else if (d.motion && p.inCar === veh) closeFromSeat(p, d.motion, k);
  else {
    setDoor(veh, d.seat, (d.from ?? 1) * (1 - k * k));
    if (d.pull && p.inCar === veh) {
      p._sit(1);
      pullDoorPose(p._cit.parts, k, d.left);
    }
  }
  if (k < 1) return true;
  p.doorAnim = null;
  if (d.pull && !d.motion && p.inCar === veh) p._sit(1);
  d.onShut?.();
  return false;
}

// Overlay the push after the walk controller has written the standing pose.
export function exitDoorPose(p) {
  const d = p.doorAnim, out = d.outside;
  const w = smooth((d.t + .20) / .20) * (1 - smooth((d.t / d.T - .38) / .48));
  if (!w) return;
  if (out.motion) closeFromOutside(p, out.motion, out.leaf.k, w);
  else reachPose(p._cit.parts, w, out.leaf.spec.side > 0);
}

/**
 * One step of stepping out through the door. x is player.exiting, with door
 * (the spec), seat, the seat point f*, the landing point t* (world).
 * Returns true on the step the feet are down.
 */
export function exitStep(p, x, dt) {
  if (x.door.armour) return leaveArmour(p,x,dt);
  const veh = x.veh;
  x.t += dt;
  x.motion ??= startMotion(p, x);
  const wait = canStandAtDoor(veh, x.door, x.voluntary);
  if (x.motion) {
    if (!leaveCar(p, x, place, wait)) return false;
  } else if (!stepOut(p, x)) return false;
  const leaf = veh._door;
  const outside = wait && leaf?.seat === x.seat
    ? { leaf, motion: x.motion, x: x.tx, z: x.tz, cx: veh.x, cz: veh.z } : null;
  p.doorAnim = { veh, seat: x.seat, t: outside ? -EXIT_PAUSE : 0, T: x.motion && !outside ? .26 : T_XSHUT,
    from: leaf?.k ?? 1, outside, pull: false, onShut: x.onShut ?? null };
  return true;
}

function stepOut(p, x) {
  const veh = x.veh, d = x.door, parts = p._cit.parts;
  if (x.phase === 'open') {
    const k = Math.min(1, x.t / T_XOPEN);
    setDoor(veh, x.seat, smooth(k));
    p.pos.x=x.fx; p.y=x.fy; p.pos.z=x.fz;
    p.mesh.rotation.y=p.heading=veh.heading;
    p.mesh.position.set(x.fx, x.fy, x.fz);
    p._sit(1);
    pullDoorPose(parts, 1 - k, d.side < 0);
    if (k >= 1) { x.phase = 'out'; x.t = 0; }
    return false;
  }
  const k = Math.min(1, x.t / T_XOUT), e = smooth(k), u = 1 - e;
  x.stepProgress = k;
  // by way of the sill, as on the way in
  const ch = Math.cos(veh.heading), sh = Math.sin(veh.heading);
  const sl = d.side * ((veh.wid ?? 1.8) / 2 + 0.10);
  const mx = x.fx + (sl - x.ax) * ch, mz = x.fz - (sl - x.ax) * sh;
  const px = u * u * x.fx + 2 * u * e * mx + e * e * x.tx;
  const pz = u * u * x.fz + 2 * u * e * mz + e * e * x.tz;
  // Keep the head below the roof until the hips clear the door frame.
  const lift = smooth((k - .39) / .48);
  const py = x.fy + (x.ty - x.fy) * lift - .035 * Math.sin(e * Math.PI);
  p.pos.x = px; p.pos.z = pz; p.y = py;
  p.mesh.position.set(px, py, pz);
  // Pivot toward the open side, then face along the car again.
  const turn = smooth(k / .47) * (1 - smooth((k - .48) / .52));
  p.heading = veh.heading + wrap(x.toH - veh.heading) * e - d.side * 1.34 * turn;
  p.mesh.rotation.y = p.heading;
  p._sit(1 - smooth(k / .77));
  stepOutPose(parts, k, d.side < 0);
  return k >= 1;
}
