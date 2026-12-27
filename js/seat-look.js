// The chassis already travels over the wire. Encode the eye's offset in
// its frame, in hundredths of a radian, independent of world heading.
const finite = Number.isFinite;
const limit = (x, n) => Math.min(n, Math.max(-n, x));
export function seatLook(p, fp, yaw, pitch) {
  const car = p?.inCar;
  if (!fp || !car || p.boarding || p.exiting || p.doorAnim || p.ragdoll ||
      !finite(yaw) || !finite(pitch) || !finite(car.heading)) return;
  const angle = yaw - car.heading;
  const x = Math.round(limit(Math.atan2(Math.sin(angle), Math.cos(angle)), 1.43) * 100);
  const y = Math.round(limit(pitch, .69) * 100);
  if (x || y) return [x, y];
}

// Keep this on the live citizen. The same joints drive the skinned mesh,
// headwear and the close-up driver rig, without rotating the steering arms.
export function poseSeatLook(r, veh, dt, age) {
  const head = r.cit?.parts?.head;
  const onSeat = head && (veh?.k === 'car' || veh?.k === 'heli');
  let g = r.seatLook;
  if (g && (!onSeat || g.head !== head || g.seat !== veh.st || g.host !== veh.ho || g.kind !== veh.k)) {
    g.head.quaternion.copy(g.base);
    g = r.seatLook = null;
  }
  if (!onSeat) return;
  const a = veh.look;
  const valid = age < 600 && Array.isArray(a) && a.length === 2 &&
    Number.isInteger(a[0]) && Number.isInteger(a[1]) && Math.abs(a[0]) <= 143 && Math.abs(a[1]) <= 69;
  if (!g && !valid) return;
  if (!g) g = r.seatLook = { head, seat: veh.st, kind: veh.k, host: veh.ho,
    base: head.quaternion.clone(), yaw: 0, pitch: 0 };
  const k = 1 - Math.exp(-16 * dt);
  g.yaw += ((valid ? a[0] * .01 : 0) - g.yaw) * k;
  g.pitch += ((valid ? a[1] * .01 : 0) - g.pitch) * k;
  head.quaternion.copy(g.base);
  if (!valid && Math.abs(g.yaw) + Math.abs(g.pitch) < .001) {
    r.seatLook = null;
    return;
  }
  head.rotateY(g.yaw);
  head.rotateX(g.pitch);
}
