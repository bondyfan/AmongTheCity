import { STAIRS, STAIRS_FOOT_X } from './airliner-layout.js';

// A line from Prague's pier B to L1 would pass right through the cabin.
// The two bends clear the tail and the left wing in either direction.
export function apronPath(port, door) {
  const { x, z, heading: h } = port.stand;
  const at = (u, v) => ({ x: x + u * Math.cos(h) + v * Math.sin(h), z: z - u * Math.sin(h) + v * Math.cos(h) });
  const bends = port.id === 'LKPR' ? [at(-23, 29), at(-23, STAIRS.zCentre)] : [];
  return [door, ...bends, at(STAIRS_FOOT_X - 1.5, STAIRS.zCentre)];
}

// Find progress on the lane, looking a couple of metres past each corner.
// No state to reset after a reload or when walking back toward the terminal.
export function nextOnApron(path, pos, outbound) {
  let nearest = Infinity,
    target;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i],
      dx = b.x - a.x,
      dz = b.z - a.z;
    const length = Math.hypot(dx, dz) || 1;
    const s = Math.min(length, Math.max(0, ((pos.x - a.x) * dx + (pos.z - a.z) * dz) / length));
    const dist = Math.hypot(pos.x - a.x - (dx * s) / length, pos.z - a.z - (dz * s) / length);
    if (dist >= nearest) continue;
    nearest = dist;
    target = outbound
      ? path[i + (s > length - 2 && i + 1 < path.length ? 1 : 0)]
      : path[i - 1 - (s < 2 && i > 1 ? 1 : 0)];
  }
  return target;
}

// Two lines of paint follow the apron grade, broken at the service lanes.
export function paintApron(k, world, path, stand) {
  const y = (x, z) => world.terrain.heightAt(x, z) + 0.14;
  // Centreline, nose stop and the equipment safety boundary. Leave the
  // marked route to the airstairs open on the port side.
  const c = Math.cos(stand.heading),
    s = Math.sin(stand.heading);
  function stripe(u, v, a, b, width, color) {
    const n = Math.ceil(Math.hypot(a - u, b - v) / 3);
    const pt = (i) => {
      const dx = u + ((a - u) * i) / n,
        dz = v + ((b - v) * i) / n;
      const x = stand.x + c * dx + s * dz,
        z = stand.z - s * dx + c * dz;
      return [x, y(x, z), z];
    };
    for (let i = 0; i < n; i++) k.beam(pt(i), pt(i + 1), 0.015, color, width);
  }
  stripe(0, -16, 0, 35, 0.23, 0xffc336);
  stripe(-2, -16, 2, -16, 0.28, 0xffc336);
  for (const [w, col] of [
    [0.28, 0xc3342e],
    [0.055, 0xf0f0eb],
  ]) {
    const a = w > 0.1 ? 21 : 21.22;
    stripe(-a, -a, a, -a, w, col);
    stripe(a, -a, a, a, w, col);
    stripe(-a, -a, -a, STAIRS.zCentre - 2, w, col);
    stripe(-a, STAIRS.zCentre + 2, -a, a, w, col);
    stripe(-a, a, -4, a, w, col);
    stripe(4, a, a, a, w, col);
  }
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i],
      dx = b.x - a.x,
      dz = b.z - a.z;
    const length = Math.hypot(dx, dz),
      ux = dx / length,
      uz = dz / length;
    const point = (t, e) => {
      const x = a.x + t * ux - e * uz,
        z = a.z + t * uz + e * ux;
      return [x, y(x, z), z];
    };
    for (let d = 0.4; d < length - 0.5; d += 2) {
      for (const side of [-1, 1])
        k.beam(point(d, side * 1.25), point(Math.min(length, d + 1.6), side * 1.25), 0.018, 0xffdb71, 0.15);
      if (d % 8 < 1) k.beam(point(d, -0.72), point(d, 0.72), 0.024, 0xf1eddb, 0.32);
    }
  }
}
