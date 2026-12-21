import { CHUNK } from './config.js';
import { distPointToSegment, pointInPolygon } from './geo.js';
import { bayAt, inZone, vergeAt } from './streets.js';

const layers = ['roads','rails','water','waterways','buildings','paved','trees','pois','furniture','crossings','barriers','signals','signs','venues'];

// Wait for both owners at a seam. No plot ever depends on which tile
// happened to be published first. Also used for the opposite-wall survey.
export function ready(city, x, z, radius) {
  if (!city?.tileAt || !city.tile) return true;
  const T = city.tile;
  for (let i=Math.floor((x-radius)/T);i<=Math.floor((x+radius)/T);i++)
    for (let j=Math.floor((z-radius)/T);j<=Math.floor((z+radius)/T);j++) {
      const tile = city.tileAt(i,j);
      if (tile && tile.state!==2) return false;
    }
  return true;
}

export function vicinity(city, x, z, radius = 20) {
  const local = {};
  for (const layer of layers) local[layer] = new Set();
  for (let i=Math.floor((x-radius)/CHUNK);i<=Math.floor((x+radius)/CHUNK);i++)
    for (let j=Math.floor((z-radius)/CHUNK);j<=Math.floor((z+radius)/CHUNK);j++) {
      const cell = city.chunkIndex?.get(i+','+j);
      if (cell) for (const layer of layers) for (const f of cell[layer] ?? []) local[layer].add(f);
      if (cell?.pools) for (const pool of cell.pools) if (pool.outdoor) local.water.add(pool);
    }
  return local;
}

export function alongRoad(r, x, z) {
  const hit = {};
  let best = Infinity, run = 0, info;
  for (let i=1;i<r.p.length;i++) {
    const [a,b]=r.p[i-1], [c,d]=r.p[i], L=Math.hypot(c-a,d-b);
    if (!L) continue;
    const dist = distPointToSegment(x,z,a,b,c,d,hit);
    if (dist<best) {
      best = dist;
      const side = (x-a)*(d-b)-(z-b)*(c-a)>0 ? 1 : -1;
      const s = run+hit.t*L;
      const bay = bayAt(r,s,side), verge = vergeAt(r,s,side>0?1:0);
      const half = (r.w ?? (r.d?6:2))*.5+bay;
      const width = r.d && !inZone(r,s) ? verge.w : 0;
      const walk = !r.d ? /^(footway|pedestrian|path)$/.test(r.t) : width>.6 && verge.t===1;
      info = {gap:dist-half-width, ux:(c-a)/L, uz:(d-b)/L, x:hit.x, z:hit.z, dist, walk:walk && !bay && !r.br && !r.tun && !r._runway};
    }
    run += L;
  }
  return info;
}

export function near(f,x,z,radius) {
  const pts=f.o ?? f.p ?? f;
  if (Number.isFinite(f.x) && Number.isFinite(f.z)) return Math.hypot(f.x-x,f.z-z)<radius;
  if (f.o && pointInPolygon(x,z,pts)) return true;
  if (typeof pts[0]==='number') return Math.hypot(pts[0]-x,pts[1]-z)<radius;
  if (!pts.length) return false;
  if (pts.length===1) return Math.hypot(pts[0][0]-x,pts[0][1]-z)<radius;
  for (let i=f.o?0:1;i<pts.length;i++) {
    const [a,b]=pts.at(i-1),[c,d]=pts[i];
    if (distPointToSegment(x,z,a,b,c,d)<radius) return true;
  }
  return false;
}
