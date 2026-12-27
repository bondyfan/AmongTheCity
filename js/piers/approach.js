import { cuts } from './path-cuts.js';

// ATC paths have no OSM id. Match both endpoints in original decimetres.
// The lookup is shared with the mesh worker and never mutates a road,
// its length, its graph connections or a saved location.
const starts=new Set(Object.keys(cuts).map(k=>Number(k.split(',')[0])));
const dm=n=>Math.round(n*10);
export function pierTrim(r) {
  if (r.d || r.br || r.tunnel || !r.p?.length || !starts.has(dm(r.p[0][0]))) return;
  const [x,z]=r.p[0], [u,v]=r.p.at(-1);
  return cuts[dm(x)+','+dm(z)+','+dm(u)+','+dm(v)];
}

export function pierApproach(r,x,z) {
  const cut=pierTrim(r);
  if (!cut) return false;
  const a=r.p[0], b=r.p.at(-1);
  return (cut[0]>0 && Math.hypot(x-a[0],z-a[1])<cut[0]) ||
    (cut[1]>0 && Math.hypot(x-b[0],z-b[1])<cut[1]);
}

// A levelled path can be much higher than the actual soil by a river.
// Bring the last few metres down to the gangway. Apply after pavement
// levelling in both the worker and the foot contact calculation.
export function pierPathY(r,x,z,y,terrain,cut=pierTrim(r)) {
  if (!cut) return y;
  const a=r.p[0], b=r.p.at(-1);
  const d=Math.min(cut[0] ? Math.hypot(x-a[0],z-a[1])-cut[0] : Infinity,
    cut[1] ? Math.hypot(x-b[0],z-b[1])-cut[1] : Infinity);
  if (d>=6) return y;
  const k=Math.max(0,d/6);
  return y+(terrain.heightAt(x,z)+.155-y)*(1-k);
}
