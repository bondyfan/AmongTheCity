import rows, { brands } from './clothing-data.js';
import { regionId } from '../regions.js';
import { BASE, H, levelName } from '../palac/plan.js';
import { CHUNK } from '../config.js';

const cache = new Map();
export function clothingPlaces(id = regionId()) {
  if (!cache.has(id))
    cache.set(
      id,
      (rows[id] ?? []).map(([x, z, b, floor]) => ({
        x,
        z,
        floor,
        name: brands[b],
        kind: 'clothing',
        label: brands[b] + (floor == null ? '' : ' · ' + levelName(floor)),
      })),
    );
  return cache.get(id);
}

// Door normal points back at the clear area on the pavement. With no
// usable mapped frontage keep the entrance at the surveyed location.
const doors = new WeakMap();
export function doorAt(city, p) {
  const idx = city?.chunkIndex;
  if (idx && doors.get(idx)?.has(p)) return doors.get(idx).get(p);
  let best = 3.1,
    door;
  for (let i = Math.floor((p.x - best) / CHUNK); i <= Math.floor((p.x + best) / CHUNK); i++)
    for (let j = Math.floor((p.z - best) / CHUNK); j <= Math.floor((p.z + best) / CHUNK); j++) {
      for (const b of idx?.get(i + ',' + j)?.buildings ?? []) {
        if (!b.o || b.y > 0.5) continue;
        for (let k = 0; k < b.o.length; k++) {
          const [x, z] = b.o[k],
            [u, v] = b.o[(k + 1) % b.o.length];
          const len = Math.hypot(u - x, v - z);
          if (len < 2.1) continue;
          const a = (u - x) / len,
            c = (v - z) / len;
          const along = (p.x - x) * a + (p.z - z) * c,
            normal = (p.x - x) * c - (p.z - z) * a;
          if (along < 0 || along > len || Math.abs(normal) >= best) continue;
          best = Math.abs(normal);
          const offset = Math.min(len / 2, 1.94);
          const d = Math.min(len - offset, Math.max(offset, along));
          const nx = Math.sign(normal) * c,
            nz = -Math.sign(normal) * a;
          door = {
            x: x + d * a + 0.16 * nx,
            z: z + d * c + 0.16 * nz,
            yaw: Math.atan2(nx, nz),
            scale: offset / 1.94,
          };
        }
      }
    }
  if (door) {
    if (!doors.has(idx)) doors.set(idx, new WeakMap());
    doors.get(idx).set(p, door);
    return door;
  }
  return { x: p.x, z: p.z, yaw: 0, scale: 0.64, arch: true };
}

// A visit is bound to the exact player, branch, floor and till session.
// Save the walkable street spot, never a point inside a solid map footprint.
export const visits = new WeakMap();
export function seller(player, world) {
  const { x, z } = player.pos;
  const visit = visits.get(player);
  if (visit) {
    const { path, s } = visit;
    const p = path.point({}, s.x, 0, s.z);
    return visit.world === world && Math.hypot(p.x - x, p.y - player.y, p.z - z) < .1 ? s.shop : null;
  }
  const mall = world.interiors?.palac;
  const spot = mall?.spot?.(player);
  let nearest = null,
    range = 2.45;
  for (const p of clothingPlaces()) {
    if (p.floor != null) {
      if (Math.abs(player.y - BASE - p.floor * H) > 1.8) continue;
      if (spot?.t && spot.t.name !== p.name) continue;
    }
    if (Math.abs(p.x - x) > 5 || Math.abs(p.z - z) > 5) continue;
    const door = p.floor == null ? doorAt(world.city, p) : p;
    const d = Math.min(Math.hypot(p.x - x, p.z - z) + 1.2, Math.hypot(door.x - x, door.z - z));
    if (d >= range || (p.floor == null && Math.abs(player.y - world.walkY(x, z)) > 1.8)) continue;
    nearest = p;
    range = d;
  }
  return nearest;
}
