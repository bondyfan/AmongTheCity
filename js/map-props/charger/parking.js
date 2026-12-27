import { pointInPolygon, polygonArea } from '../../geo.js';
import { siteNear } from '../../d11services.js';

// parkinglots.js owns live cars, vehicle meshes and a persistent stall cache.
// In the mesh worker only query the part of its grid next to this OSM point.
// Reserve even empty bays, including the paint and up to .05 rad of yaw.
export function nearbyBays(cell, x, z) {
  const bays = [];
  for (const lot of cell?.paved ?? []) {
    const ring = lot.o;
    if (lot.t !== 'parking' || !ring || ring.length < 3) continue;
    let length = 0, c, s, cx = 0, cz = 0;
    for (let i = 0; i < ring.length; i++) {
      const [a,b] = ring[i], [u,v] = ring[(i+1) % ring.length];
      const d = Math.hypot(u-a,v-b);
      if (d > length) { length = d; c = (u-a)/d; s = (v-b)/d; }
      cx += a; cz += b;
    }
    if (!length) continue;
    const truck = length >= 40 && Math.abs(polygonArea(ring)) >= 900 &&
      siteNear(cx/ring.length, cz/ring.length, 200)?.trucks;
    const step = truck ? 4.2 : 2.75, pitch = truck ? 11 : 6;
    const side = truck ? 2.6 : 2, end = truck ? 5.6 : 3.2, probe = truck ? 4.2 : 2.3;
    let left = Infinity, right = -Infinity, start = Infinity, finish = -Infinity;
    for (const [a,b] of ring) {
      const u = a*c+b*s, v = b*c-a*s;
      left = Math.min(left,u); right = Math.max(right,u);
      start = Math.min(start,v); finish = Math.max(finish,v);
    }
    const u = x*c+z*s, v = z*c-x*s;
    const first = (min, p, stride) => min + Math.max(0, Math.ceil((p-9-min)/stride))*stride;
    for (let j = first(start+end,v,pitch); j <= finish-end && j <= v+9; j += pitch) {
      for (let i = first(left+side,u,step); i <= right-side && i <= u+9; i += step) {
        const a = i*c-j*s, b = i*s+j*c;
        if (!pointInPolygon(a,b,ring) || !pointInPolygon(a-s*probe,b+c*probe,ring) ||
            !pointInPolygon(a+s*probe,b-c*probe,ring)) continue;
        bays.push({ x:a, z:b, c, s, width:truck ? 2.1 : 1.55, depth:truck ? 4.3 : 2.52 });
      }
    }
  }
  return bays;
}

// Keep the full connector and cable clear of the bays, even when a surveyed
// direction turns the cabinet across the row. All dimensions are half extents.
export function fits(bays, x, z, h, width, depth) {
  const c = Math.cos(h), s = Math.sin(h);
  for (const bay of bays) {
    const dx = x-bay.x, dz = z-bay.z;
    const a = Math.abs(c*bay.c - s*bay.s), b = Math.abs(s*bay.c + c*bay.s);
    if (Math.abs(dx*bay.c+dz*bay.s) < bay.width + a*width + b*depth + .06 &&
        Math.abs(dz*bay.c-dx*bay.s) < bay.depth + a*depth + b*width + .06) return false;
  }
  return true;
}

// A station node can mark the centre of a parking space. Try the two ends of
// that bay, facing back towards it. Never send it to a different row or lot.
export function bayPositions(bays, x, z, h, fixed) {
  let nearest, best = 7;
  for (const b of bays) {
    const d = Math.hypot(x-b.x,z-b.z);
    if (d < best) { best = d; nearest = b; }
  }
  if (!nearest) return [{x,z,h}];
  const { c, s, x:bx, z:bz, depth } = nearest;
  const v = (z-bz)*c-(x-bx)*s, u = (x-bx)*c+(z-bz)*s;
  const toward = Math.atan2(bx-x,bz-z);
  const axis = sign => Math.atan2(s*sign,-c*sign);
  const sign = v < 0 ? -1 : 1;
  const poses = [{x,z,h:fixed ? h : Math.abs(u) > Math.abs(v) ? toward : axis(sign)}];
  for (const side of [sign,-sign]) {
    const delta = side*(depth > 3 ? 4.9 : 3)-v;
    if (Math.abs(delta) <= 3.01)
      poses.push({x:x-s*delta,z:z+c*delta,h:fixed ? h : axis(side)});
  }
  return poses;
}
