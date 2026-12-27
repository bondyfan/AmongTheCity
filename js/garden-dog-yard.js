import { distPointToSegment } from './geo.js';
import { hash32 } from './seeded.js';
import { near } from './plot-site.js';
import { distance,mix } from './garden-parcel.js';

// The entire body must fit even when pivoting on the spot. Inset the
// convex ring (including the open gates) and sample a swept disk with
// half a step of extra margin between samples.
export function dogYard(region,f,site,plan,ground) {
  const id=region+'/garden/'+f._id, seed=hash32('watchdog/'+id);
  if (seed>=0x40000000) return;
  const {poly,gate,drives,beds}=plan;
  const sides=poly.map((b,i)=>{
    const a=poly.at(i-1), len=distance(a,b);
    return {a,b,len,x:(b.z-a.z)/len,z:(a.x-b.x)/len};
  });
  const leaves=gate?[gate,...drives]:drives;
  function safe(p) {
    if (sides.some(s=>(p.x-s.a.x)*s.x+(p.z-s.a.z)*s.z<1.78)) return false;
    if (leaves.some(([a,b])=>distPointToSegment(p.x,p.z,a.x,a.z,b.x,b.z)<1.78)) return false;
    if (beds.some(b=>distance(b,p)<2.21)) return false;
    if (site.obstacles.some(([o,r,layer])=>near(o,p.x,p.z,
        layer==='buildings'?1.85:1.75+r))) return false;
    return !site.roads.some(r=>near(r,p.x,p.z,(r.w??(r.d?6:2))*.5+2));
  }
  // Prefer a patrol near the street, then try the sides and rear. A
  // single straight run also makes reversing safe for all breeds.
  sides.sort((a,b)=>Number(b.b.edge==='street')-Number(a.b.edge==='street') || b.len-a.len);
  let points, best=3.1;
  for (const {a,b,len,x,z} of sides) {
    if (len<best+3.4) continue;
    let first, previous;
    const count=Math.ceil(len/.4);
    for (let i=0;i<=count;i++) {
      const p=mix(a,b,i/count);
      p.x+=x*2.15; p.z+=z*2.15;
      if (!safe(p)) { first=previous=null; continue; }
      const y=ground(p).y;
      if (previous==null || Math.abs(y-previous)>.12) first=p;
      previous=y;
      const span=distance(first,p);
      if (span>best) { points=[first,p]; best=span; }
      if (best>=10) break;
    }
    if (best>=5) break;
  }
  if (!points) return;
  // Keep the entire property line across gates and shared panels. An open
  // gate is a way in, not permission for the dog to follow onto the street.
  const ring=poly.map(p=>[p.x,p.z]);
  const blocks=leaves.map(([a,b])=>({p:[[a.x,a.z],[b.x,b.z]]}));
  // Only keep geometry for the detour around the house or pool. Vehicles
  // and standing panels are checked against the live world while moving.
  const centre={x:0,z:0};
  for (const p of poly) { centre.x+=p.x/poly.length; centre.z+=p.z/poly.length; }
  const radius=Math.max(...poly.map(p=>distance(centre,p)))+1;
  for (const [o,,layer] of site.obstacles) {
    if ((layer==='buildings' || layer==='water') && o.o && near(o,centre.x,centre.z,radius))
      blocks.push({o:o.o});
  }
  return {id,seed,points,ring,blocks};
}
