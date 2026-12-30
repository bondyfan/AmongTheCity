// A whole strip, including its ends, must fit. Sampling just the two feet
// misses a narrow fence, the notch in a lawn or a stream between two players.
import { CHUNK } from './config.js';
import { pointInPolygon } from './geo.js';

export function strip(x, z, dx, dz, a, b) {
  return { x, z, dx, dz, a, b };
}

function cuts(s, path, pad, closed) {
  if (!path?.length) return false;
  const { x, z, dx, dz } = s, a = s.a + pad, b = s.b + pad;
  let p = path[closed ? path.length - 1 : 0];
  let u = (p[0] - x) * dx + (p[1] - z) * dz, v = (p[1] - z) * dx - (p[0] - x) * dz;
  for (const q of path) {
    const i = (q[0] - x) * dx + (q[1] - z) * dz, j = (q[1] - z) * dx - (q[0] - x) * dz;
    if (Math.min(u,i) <= a && Math.max(u,i) >= -a && Math.min(v,j) <= b && Math.max(v,j) >= -b &&
        Math.abs(u*j - v*i) <= a * Math.abs(v-j) + b * Math.abs(u-i)) return true;
    u = i; v = j;
  }
  return false;
}

function overlaps(s, f, pad) {
  return f.o?.length && (cuts(s, f.o, pad, true) || pointInPolygon(s.x, s.z, f.o));
}

export function inside(s, area) {
  return pointInPolygon(s.x, s.z, area.o) && !cuts(s, area.o, 0, true) &&
    !area.i?.some(h => cuts(s, h, 0, true) || pointInPolygon(s.x, s.z, h));
}

const lawns = new Set(['park', 'grass']);
export const isLawn = f => lawns.has(f.t) && !f.game;

// Do this when planning a spot, never per actor per frame. A playing field
// also keeps clear of walking/cycling paths and the paved part of a park.
export function clearStrip(index, s, { field, bench } = {}) {
  const r = s.a + s.b + 10;
  for (let i = Math.floor((s.x-r)/CHUNK); i <= Math.floor((s.x+r)/CHUNK); i++) {
    for (let j = Math.floor((s.z-r)/CHUNK); j <= Math.floor((s.z+r)/CHUNK); j++) {
      const c = index?.get(i+','+j);
      if (!c) continue;
      for (const f of c.barriers ?? []) if (cuts(s, f.p, .26)) return false;
      for (const f of c.trees ?? []) if (cuts(s, f.p, .45)) return false;
      for (const f of c.furniture ?? []) {
        const p = f.p?.[0];
        if (bench && f.k === 'bench' && p?.[0] === bench.x && p[1] === bench.z) continue;
        if (cuts(s, f.p, f.k === 'bench' ? .94 : f.k === 'shelter' ? 2 : .43)) return false;
      }
      for (const f of c.rails ?? []) if (cuts(s, f.p, 2.8)) return false;
      for (const f of c.brooks ?? []) if (cuts(s, f.p, (f.w || 3)/2 + 1)) return false;
      for (const f of c.pools ?? []) if (overlaps(s, f, .85)) return false;
      for (const f of c.waterways ?? []) if (cuts(s, f.p, (f.w || 3)/2 + 1)) return false;
      for (const f of c.water ?? []) if (overlaps(s, f, .85)) return false;
      for (const f of c.buildings ?? []) if (overlaps(s, f, .36)) return false;
      for (const f of c.paved ?? []) if ((field || f.t === 'parking') && overlaps(s, f, .24)) return false;
      for (const f of c.green ?? []) if (f !== field && !isLawn(f) && overlaps(s, f, .32)) return false;
      for (const f of c.roads ?? []) {
        if (!field && !f.d && f.t !== 'cycleway') continue;
        const pad = (f.w || (f.d ? 6 : 2))/2 + (f.d ? (field ? 2.4 : .25) : .22);
        if (cuts(s, f.p, pad)) return false;
      }
    }
  }
  return true;
}

export function approach(index, x, z, tx, tz, bench) {
  const dx = tx-x, dz = tz-z, d = Math.hypot(dx,dz);
  const s = strip((x+tx)/2, (z+tz)/2, d ? dx/d : 1, d ? dz/d : 0, d/2+.28, .32);
  return clearStrip(index, s, { bench });
}

export function nearPlay(index, x, z) {
  for (let i = Math.floor((x-25)/CHUNK); i <= Math.floor((x+25)/CHUNK); i++)
    for (let j = Math.floor((z-25)/CHUNK); j <= Math.floor((z+25)/CHUNK); j++) {
      const c = index?.get(i+','+j);
      if (!c) continue;
      const s = strip(x,z,1,0,25,25);
      for (const f of c.green ?? []) if (f.game === 'playground' && overlaps(s,f,0)) return true;
      for (const f of c.buildings ?? []) if ((f.t === 'school' || f.t === 'kindergarten') && overlaps(s,f,0)) return true;
    }
  return false;
}
