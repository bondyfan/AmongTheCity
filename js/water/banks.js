import { pointInPolygon } from '../geo.js';
import { GROUND_RES } from '../groundclass.js';

// An inferred slab may straddle a bank even when its centre is dry. Test
// both box axes and the segment normal, counting a shared edge as dry.
function crosses(ring, x, z, hx, hz) {
  for (let i=0, j=ring.length-1; i<ring.length; j=i++) {
    const ax = ring[j][0]-x, az = ring[j][1]-z;
    const bx = ring[i][0]-x, bz = ring[i][1]-z;
    if (Math.min(ax,bx)>=hx || Math.max(ax,bx)<=-hx ||
        Math.min(az,bz)>=hz || Math.max(az,bz)<=-hz) continue;
    if (Math.abs(ax*bz-az*bx) < hx*Math.abs(bz-az) + hz*Math.abs(bx-ax)) return true;
  }
  return false;
}

// Without photos, the ground classifier sometimes mistakes an entire
// river for paving. Only split its merged rectangles at a shoreline,
// never change a road, bridge, mapped plaza or the ground under it.
export function dryGroundRects(rects, wet) {
  if (!rects.length || !wet.length) return rects;
  const out = [];
  function visit(r) {
    const {x0,z0,x1,z1} = r;
    const x = (x0+x1)/2, z = (z0+z1)/2, hx = x-x0, hz = z-z0;
    for (const {o,i} of wet) {
      if (!crosses(o,x,z,hx,hz) && !i?.some(h => crosses(h,x,z,hx,hz))) {
        if (pointInPolygon(x,z,o) && !i?.some(h => pointInPolygon(x,z,h))) return;
        continue;
      }
      if (hx >= hz && hx >= GROUND_RES) {
        const mid = x0 + Math.floor(hx/GROUND_RES)*GROUND_RES;
        visit({...r, x1:mid});
        visit({...r, x0:mid});
      } else if (hz >= GROUND_RES) {
        const mid = z0 + Math.floor(hz/GROUND_RES)*GROUND_RES;
        visit({...r, z1:mid});
        visit({...r, z0:mid});
      }
      return;
    }
    out.push(r);
  }
  for (const r of rects) visit(r);
  return out;
}
