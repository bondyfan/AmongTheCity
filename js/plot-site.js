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

export function vicinity(city, x, z, radius = 20, waterLines) {
  const local = {};
  for (const layer of layers) local[layer] = new Set();
  for (let i=Math.floor((x-radius)/CHUNK);i<=Math.floor((x+radius)/CHUNK);i++)
    for (let j=Math.floor((z-radius)/CHUNK);j<=Math.floor((z+radius)/CHUNK);j++) {
      const cell = city.chunkIndex?.get(i+','+j);
      if (waterLines && city.waterways?.length) {
        for (const w of waterLines(city,i+','+j) ?? []) local.waterways.add(w);
      }
      for (const w of cell?.brooks ?? []) local.waterways.add(w);
      if (cell) for (const layer of layers) for (const f of cell[layer] ?? []) local[layer].add(f);
      if (cell?.pools) for (const pool of cell.pools) if (pool.outdoor) local.water.add(pool);
    }
  return local;
}

// The same immutable map line is queried hundreds of times along a
// boundary. Cache chainage only, never the current verge or parking bays.
const stations=new WeakMap(), boxes=new WeakMap();
export function alongRoad(r,x,z) {
  const pts=r.p;
  let edges=stations.get(pts);
  if (!edges) {
    edges=[];
    let s=0;
    for (let i=1;i<pts.length;i++) {
      const [a,b]=pts[i-1], dx=pts[i][0]-a, dz=pts[i][1]-b, L=Math.hypot(dx,dz);
      if (L) edges.push({a,b,ux:dx/L,uz:dz/L,L,s});
      s+=L;
    }
    stations.set(pts,edges);
  }
  let best=Infinity, edge, run;
  for (const e of edges) {
    const u=x-e.a,v=z-e.b,t=Math.max(0,Math.min(e.L,u*e.ux+v*e.uz));
    const d=(u-t*e.ux)**2+(v-t*e.uz)**2;
    if (d<best) { best=d; edge=e; run=t; }
  }
  if (!edge) return;
  const {a,b,ux,uz}=edge, s=edge.s+run, dist=Math.sqrt(best);
  const side=(x-a)*uz-(z-b)*ux>0 ? 1 : -1;
  const bay=bayAt(r,s,side), verge=vergeAt(r,s,side>0?1:0);
  const half=(r.w??(r.d?6:2))*.5+bay;
  const width=r.d && !inZone(r,s) ? verge.w : 0;
  const walk=!r.d ? /^(footway|pedestrian|path)$/.test(r.t) : width>.6 && verge.t===1;
  return {gap:dist-half-width,ux,uz,x:a+ux*run,z:b+uz*run,dist,
    walk:walk && !bay && !r.br && !r.tun && !r._runway};
}

export function near(f,x,z,radius) {
  const pts=f.o ?? f.p ?? f;
  if (Number.isFinite(f.x) && Number.isFinite(f.z)) return Math.hypot(f.x-x,f.z-z)<radius;
  if (typeof pts[0]==='number') return Math.hypot(pts[0]-x,pts[1]-z)<radius;
  if (!pts.length) return false;
  if (pts.length===1) return Math.hypot(pts[0][0]-x,pts[0][1]-z)<radius;
  let box=boxes.get(pts);
  if (!box) {
    let l=Infinity,r=-Infinity,b=Infinity,t=-Infinity;
    for (const p of pts) {
      l=Math.min(l,p[0]); r=Math.max(r,p[0]);
      b=Math.min(b,p[1]); t=Math.max(t,p[1]);
    }
    boxes.set(pts,box={l,r,b,t});
  }
  if (x<box.l-radius || x>box.r+radius || z<box.b-radius || z>box.t+radius) return false;
  if (f.o && pointInPolygon(x,z,pts)) return true;
  for (let i=f.o?0:1;i<pts.length;i++) {
    const [a,b]=pts.at(i-1),[c,d]=pts[i];
    if (distPointToSegment(x,z,a,b,c,d)<radius) return true;
  }
  return false;
}
