// One return point per authenticated player and world. Use the existing state
// stream, including when a browser disappears without sending a goodbye.
const bounds = {
  cz: [-264000, 225600, -115200, 168000],
  mahe: [-14400, 14400, -110400, -76800],
  'be-liege': [-9600, 9600, -153600, -134400],
};
const INTERVAL = 15000;

export function checkpoint(state) {
  if (!state || state.noReturn || state.fly?.pose || (state.veh && state.veh.k !== 'car')) return null;
  const { x, y, z, h, rg = 'cz' } = state;
  if (typeof rg !== 'string' || !Object.hasOwn(bounds, rg) || ![x,y,z,h].every(Number.isFinite)) return null;
  const [west,east,north,south] = bounds[rg];
  if (x < west || x >= east || z < north || z >= south || y < -500 || y > 3000 || Math.abs(h) > 1e6) return null;
  return { rg, x, y, z, h };
}

// The attachment keeps only the last safe point across hibernation. A visit
// identifier belongs to the socket, never to a state packet or another peer.
export function trackPoint(room, conn, state, now = Date.now()) {
  const owner = conn.player;
  if (!owner?.profile || owner.uid !== conn.uid) return;
  const point = checkpoint(state);
  if (!point) return;
  const last = owner.point;
  if (!last || last.rg !== point.rg || last.x !== point.x || last.y !== point.y ||
      last.z !== point.z || last.h !== point.h) {
    owner.point = point;
    owner.dirty = true;
  }
  if (now - (owner.sentAt || 0) >= INTERVAL) flushPoint(room, conn, now);
}

export function flushPoint(room, conn, now = Date.now()) {
  const owner = conn.player;
  if (!owner?.dirty || owner.uid !== conn.uid) return;
  const { profile, uid, world, visit, point } = owner;
  owner.dirty = false;
  owner.sentAt = now;
  const target = room.env.PROFILES.getByName(profile, { locationHint: 'weur' });
  const task = target.remember(uid, world, visit, point, now).catch(() => {
    owner.dirty = true; // Retry on a subsequent frame, without blocking the relay.
  });
  room.ctx.waitUntil(task);
  return task;
}
