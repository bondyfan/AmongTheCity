// The same envelope is used by both mesh builders, before pits, shadows and
// colliders are derived from the accepted trees. Distances are in metres.
import { pointInPolygon, distPointToSegment } from './geo.js';
import { SP } from './treeshapes.js';

// Balcony slabs project 1.35 m (pieces.js). Leave room for rails, eaves and
// small differences between the footprint and the detailed facade.
export const FACADE_GAP = 1.65;
// Includes even a 45 m surveyed tree with a 12 m radius and a palm's lean.
export const TREE_BORDER = 38;

// Near foliage cards and winter branches extend beyond the nominal radius.
// The tallest tips can stand 40% above h. Allow for lean and the maximum
// gust and leaf flutter in treeshader.js, independently of the current season.
const radius = s => s.rx * (s.sp === SP.SPRUCE ? 1.72 : 1.4);
const wind = s => 0.035 * s.h + 0.12;
export function treeReach(s) {
  return radius(s) + 1.4 * s.h * Math.sin(s.lean) + wind(s);
}

export function ringDistance(ring, x, z, best) {
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j], b = ring[i];
    best = Math.min(best, distPointToSegment(x, z, a[0], a[1], b[0], b[1], null));
  }
  return best;
}

// A point inside the building has no clearance even far from every wall.
// In a courtyard it is the inside face of the enclosing ring that matters.
export function wallDistance(houses, x, z, best = Infinity) {
  for (const b of houses) {
    const bb = b._sbb;
    if (bb && (x < bb[0] - best || z < bb[1] - best ||
        x > bb[2] + best || z > bb[3] + best)) continue;
    if (!pointInPolygon(x, z, b.o)) {
      best = ringDistance(b.o, x, z, best);
    } else {
      const yard = b.i?.find(r => pointInPolygon(x, z, r));
      if (!yard) return 0;
      best = ringDistance(yard, x, z, best);
    }
    if (best <= 0) break;
  }
  return best;
}

// Keep the surveyed planting position. A moderately pruned crown can fit
// along a street, but do not squash a large tree into a sliver or move its
// trunk onto the pavement. Only a changed spec needs to survive this pass.
export function fitTree(t, s, houses) {
  const limit = treeReach(s) + FACADE_GAP;
  const distance = wallDistance(houses, t.x, t.z, limit);
  if (distance >= limit) return true;
  if (distance <= FACADE_GAP) return false;
  const scale = Math.min(1, (distance - FACADE_GAP - wind(s)) / radius(s));
  if (scale < 0.55) return false;
  const upright = { ...s, lean: 0 };
  upright.rx *= scale;
  upright.rt *= scale;
  if (t.forest || t.bush) {
    upright.h *= scale;
    upright.cy *= scale;
    upright.ry *= scale;
    upright.ht *= scale;
  }
  t.fitted = upright;
  return true;
}
