// Street view of the real ground-floor plan. Only the structure is temporary:
// the detailed model will supply its own slabs, partitions and flights.
import { INTERIOR as I } from './config.js';
import { panelStairs } from './panel-structure.js';

export function lobbyStructure(p, add, items) {
  const f = p.floors[0], { b, tile } = p.block;
  const u = (b.u0 + b.u1) / 2, v = (b.v0 + b.v1) / 2;
  const width = b.u1 - b.u0, depth = b.v1 - b.v0;
  add(u, -0.07, v, width, 0.14, depth, tile);
  add(u, f.h + 0.06, v, width, 0.12, depth, 0xdcd9cc);
  for (const door of f.doors) {
    if (!door.entry) continue;
    const a = door.angle, c = Math.cos(a), s = Math.sin(a);
    // Bridge the thickness of the facade at the threshold.
    add(door.u - s * 0.29, -0.066, door.v + c * 0.29, door.width, 0.12, 0.62, tile, false, 'paint', a);
  }
  for (const wall of f.walls) {
    const { u0, v0, u1, v1, gaps } = wall;
    const du = u1 - u0, dv = v1 - v0, t = I.wallT * (wall.kind === 'core' ? 1.5 : 1);
    function segment(a, b, base = 0) {
      if (a >= b || base >= f.h) return;
      const mid = (a + b) / 2;
      add(u0 + du * mid, (f.h + base) / 2, v0 + dv * mid, Math.abs(du) * (b - a) || t,
        f.h - base, Math.abs(dv) * (b - a) || t, p.pal.wall);
    }
    let prev = 0;
    for (const [a, b] of gaps) {
      segment(prev, a);
      segment(a, b, I.doorH);
      prev = b;
    }
    segment(prev, 1);
  }
  panelStairs(items, p, f, (out, x, y, z, hx, hy, hz, yaw, col) =>
    out.push({ x, y, z, hx, hy, hz, yaw, col, style: 'paint' }));
}
