import { local } from './panel-plan.js';
import { planToWorld } from './interiors.js';

const gateSpeed = 1.8, liftSpeed = 2.65;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

// An order describes the whole trip. No frame packets, arrival packet or
// continued presence of the player who pressed the button are required.
export function setTrip(h, cab, order, now, live) {
  const [at, to, open, selected = to ?? at, start = now, gate = cab.gate, disabled = false] = order;
  const floors = h.p.floors;
  if (!floors[at] || (to !== null && !floors[to]) || !floors[selected]) return;
  cab.disabled = disabled;
  cab.at = at;
  cab.y = floors[at].y;
  cab.to = disabled ? null : to;
  cab.open = !disabled && to === null && open;
  cab.selected = selected;
  cab.gate = disabled ? 0 : gate;
  if (cab.to === null) release(h, cab);
  cab.trip = disabled ? null : { start: Math.min(start, now + 250), gate };
  if (!live || cab.to === null) sample(h, cab, now);
}

function sample(h, cab, now) {
  if (!cab.trip) return;
  const { start, gate } = cab.trip;
  let t = Math.max(0, (now - start) / 1000);
  if (cab.to !== null) {
    const y = h.p.floors[cab.at].y, delta = h.p.floors[cab.to].y - y;
    cab.gate = Math.max(0, gate - t * gateSpeed);
    t = Math.max(0, t - gate / gateSpeed);
    cab.y = y + Math.sign(delta) * Math.min(Math.abs(delta), t * liftSpeed);
    t -= Math.abs(delta) / liftSpeed;
    if (t < 0) return;
    cab.at = cab.selected = cab.to;
    cab.to = null;
    cab.open = true;
    cab.trip = { start: now - t * 1000, gate: 0 };
  }
  cab.gate = clamp(cab.trip.gate + (cab.open ? 1 : -1) * t * gateSpeed, 0, 1);
  if (cab.gate === Number(cab.open)) cab.trip = null;
}

function release(h, cab) {
  if (h.ride === cab) h.ride = null;
  cab.rider = false;
}

// Only the player's own client transports them. Keep their place in the
// cabin so that two people can share a ride without stacking at its centre.
export function advanceTrip(h, core, cab, player, now) {
  const moving = cab.to !== null;
  if (moving) {
    const { u, v } = local(h.p.fr, player.pos.x, player.pos.z);
    const x = u - core.liftU, z = v - core.lift.shaft.v0 - 1;
    if (cab.rider && (Math.abs(x)>1.45 || Math.abs(z)>1.65 || Math.abs(cab.y-player.y)>1.1))
      release(h, cab);
    if (!h.ride && cab.y === h.p.floors[cab.at].y && Math.abs(x)<.94 &&
        Math.abs(z)<.8 && Math.abs(player.y-cab.y)<.8 && !player.inCar && !player.ragdoll) {
      h.ride = cab;
      cab.rider = true;
    }
    if (cab.rider) {
      const q = planToWorld(h.p.fr, core.liftU + clamp(x,-.56,.56),
        core.lift.shaft.v0 + 1 + clamp(z,-.53,.53), {});
      player.pos.x = q.x;
      player.pos.z = q.z;
      player.vy = 0;
    }
  }
  sample(h, cab, now);
  if (cab.rider) {
    player.y = cab.y;
    player.grounded = true;
    player.mesh?.position.set(player.pos.x, cab.y, player.pos.z);
    if (cab.to === null) release(h, cab);
  }
  return moving && cab.to === null;
}
