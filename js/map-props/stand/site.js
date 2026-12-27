import { distPointToSegment, pointInPolygon } from '../../geo.js';
import { nearestSeg } from '../../roadsegments.js';
import { vergeAt } from '../../streets.js';
import { wallDistance } from '../../tree-clearance.js';

// Include the foot of the inclined ladder as well as the splayed legs.
const RADIUS = 1.8;

function clear(f, cell, x, z) {
  const near = {};
  for (const lines of [cell.roads, cell.rails, cell.barriers, cell.brooks]) {
    for (const r of lines ?? []) {
      if (!r.p || r.tun || (r.tunnel && r.tunnel !== 'no')) continue;
      const gap = RADIUS + (lines === cell.rails ? 2 : (r.w ?? (lines === cell.roads ? 3 : .3)) / 2);
      const s = nearestSeg(r, x, z, gap + (r._vg ? 10 : .35), near);
      const verge = r._vg ? vergeAt(r, s, near.e > 0 ? 1 : 0).w : 0;
      if (near.d < gap + verge + .25) return false;
    }
  }
  for (const areas of [cell.buildings, cell.water, cell.paved, cell.pools]) {
    if (areas && wallDistance(areas, x, z, RADIUS) < RADIUS) return false;
  }
  for (const points of [cell.trees, cell.furniture, cell.signs, cell.crossings]) {
    for (const other of points ?? []) {
      if (other === f || !other.p?.length) continue;
      const [px, pz] = other.p[0];
      const gap = RADIUS + (other.k === 'stand' || other.k === 'shelter' ? RADIUS : .5);
      if ((x-px)**2 + (z-pz)**2 < gap*gap) return false;
    }
  }
  return true;
}

// Look out over the clearing. A hole in a forest polygon is a clearing too.
// The ordinary furniture fallback points AT a path, so put the ladder there.
function outlook(cell, x, z, h, rnd) {
  let best = 15, yaw;
  const hit = {};
  for (const g of cell.green ?? []) {
    if (!g.o || (g.t !== 'wood' && g.t !== 'forest')) continue;
    for (const ring of [g.o, ...(g.i ?? [])]) {
      const sign = pointInPolygon(x, z, ring) === (ring === g.o) ? -1 : 1;
      for (let i=0, j=ring.length-1; i<ring.length; j=i++) {
        const d = distPointToSegment(x, z, ...ring[j], ...ring[i], hit);
        if (d >= best || d < .001) continue;
        best = d;
        yaw = Math.atan2(sign * (x-hit.x), sign * (z-hit.z));
      }
    }
  }
  if (yaw != null) return yaw + (rnd(8)-.5)*.4;
  const near = {};
  for (const road of cell.roads ?? []) {
    if (!road.p) continue;
    nearestSeg(road, x, z, 40, near);
    if (near.d < 40) return h + Math.PI;
  }
  return h || rnd(9) * Math.PI * 2;
}

export function standSite(f, cell, x, z, h, rnd) {
  if (f?.meta?.indoor === 'yes' || f?.meta?.location === 'indoor') return;
  if (f && f.a == null && f.axis == null && !f.meta?.direction) h = outlook(cell, x, z, h, rnd);
  if (clear(f, cell, x, z)) return { x, z, h };
  // A small survey offset can put an outrigger in a footpath. Prefer a
  // short move towards the field. Omit a blocked site instead of roaming.
  for (const step of [1, 2]) {
    for (const turn of [0, 1, -1, 2, -2, 3, -3, 4]) {
      const angle = h + turn * Math.PI / 4;
      const px = x + step * Math.sin(angle), pz = z + step * Math.cos(angle);
      if (clear(f, cell, px, pz)) return { x: px, z: pz, h };
    }
  }
}
