// ---- tramground.js: the height of the tram panel under a point of the rail -------
// A tram stands on the embedded track js/meshes.js railWay lays along every
// tile rail with t === 'tram': LAYER_Y.road + 0.03 over the street deck the
// rail is set into (geo.railGradeY), or over the bridge deck on a bridge
// (geo.bridgeDeckHeight). The contact wire is drawn WIRE_H over that same
// level, so a tram stood here touches the wire with its pantograph. The route
// path IS the tile track (99 % of its vertices are rail vertices), so the
// rail feature under a path point is the one within a few centimetres of it.
// Where none is (a route leg that runs on a road feature), the walking
// surface there.

import { BRIDGE_RAMP, LAYER_Y } from './config.js';
import { chunkKey, bridgeDeckHeight, distPointToSegment, railGradeY } from './geo.js';
import { TRAM_UP } from './trambody.js';

const ON_RAIL = 0.6;            // m: a path point this close to a rail feature is on it
const _c = { x: 0, z: 0, t: 0 };

// Interpolate between the actual mesh stations. railGradeY can change at
// a pad edge between stations, and a 4 m route cache has different knots.
function drawnY(r, terrain, dist, length, t) {
  const step = r.br ? Math.max(1,BRIDGE_RAMP/2) : 4;
  const n = Math.max(1, Math.ceil(length/step)), u = t*n;
  const i = Math.min(n-1,Math.floor(u)), a = dist+length*i/n, b = dist+length*(i+1)/n;
  const grade = r.br ? bridgeDeckHeight : railGradeY;
  const y0 = grade(r,a,terrain), y1 = grade(r,b,terrain);
  if (y0 == null || y1 == null) return null;
  return y0 + (y1-y0)*(u-i);
}

/**
 * { groundY(x, z, contact?), loadedAt(x, z) } for js/trams.js, over the chunk index of
 * `city` and the terrain of `world`. `fallback(x, z)` (world.walkY) answers
 * where no tram rail is.
 */
export function tramGround(city, terrain, fallback = null) {
  const index = city?.chunkIndex;
  const distances = new WeakMap();
  return {
    loadedAt: (x, z) => !!index?.has(chunkKey(x, z)),
    groundY(x, z, contact = null) {
      const cell = index?.get(chunkKey(x, z));
      let best = null, bd = ON_RAIL, segment = 0, fraction = 0;
      for (const r of cell?.rails ?? []) {
        if (r.t !== 'tram' || !r.p || r.p.length < 2) continue;
        for (let i = 0; i < r.p.length - 1; i++) {
          const ax = r.p[i][0], az = r.p[i][1], bx = r.p[i + 1][0], bz = r.p[i + 1][1];
          // (a cheap box test first: a rail feature is a few hundred metres)
          if (Math.min(ax, bx) - bd > x || Math.max(ax, bx) + bd < x || Math.min(az, bz) - bd > z || Math.max(az, bz) + bd < z) continue;
          const d = distPointToSegment(x, z, ax, az, bx, bz, _c);
          if (d < bd) {
            // Crossings share a point but not a tangent. Ignore the transverse
            // track even if it happens to be closer to a rounded route vertex.
            if (contact && Math.abs((bx-ax)*contact.dx+(bz-az)*contact.dz)
                < .7*Math.hypot(bx-ax,bz-az)) continue;
            bd = d;
            best = r; segment = i; fraction = _c.t;
          }
        }
      }
      // Only the closest segment needs a grade lookup. Cache lengths by
      // polyline, leaving the mutable junction and terrain heights live.
      if (best) {
        const p = best.p;
        let d = distances.get(p);
        if (!d) {
          d = new Float64Array(p.length);
          for (let i = 1; i < p.length; i++) {
            d[i] = d[i-1] + Math.hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1]);
          }
          distances.set(p,d);
        }
        const length = d[segment+1]-d[segment];
        if (contact && length > .01) {
          // PID route points and the finer rail polylines can differ by more
          // than the width of the crown. Correct the drawing only, never the
          // route, trip arc, stop positions or traffic hull.
          const a = p[segment], b = p[segment+1], dx = b[0]-a[0], dz = b[1]-a[1];
          const dir = (contact.dx*dx + contact.dz*dz < 0 ? -1 : 1) / length;
          contact.x = a[0]+dx*fraction; contact.z = a[1]+dz*fraction;
          contact.dx = dx*dir; contact.dz = dz*dir;
        }
        const y = drawnY(best,terrain,d[segment],length,fraction);
        if (Number.isFinite(y)) return y + LAYER_Y.road + TRAM_UP;
        if (y === null) return (terrain?.heightAt(x,z) ?? 0) + LAYER_Y.road + TRAM_UP;
      }
      if (fallback) return fallback(x, z);
      return terrain?.heightAt(x, z) ?? 0;
    },
  };
}
