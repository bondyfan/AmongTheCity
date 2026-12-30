import { VILLAGE, district } from '../czech-districts.js';
import { distance, mix } from '../garden-parcel.js';
import { distPointToSegment } from '../geo.js';
import { near } from '../plot-site.js';
import { hash32 } from '../seeded.js';

// +z points into the plot. A 3 m circle includes the bed, both ends of
// the walk, the turning cane and the entire sweep of the long handles.
export function kitchenGarden(f, site, plan, ground, surface) {
  if (district(f)!==VILLAGE || !plan.closed || plan.yard || plan.sprinkler) return;
  const seed=hash32('kitchen-garden/'+f._id);
  if (seed>=0x100000000*.27) return;
  const {poly,beds,gate,drives,openings,path,door}=plan;
  const edges=poly.map((b,i)=>{
    const a=poly.at(i-1), len=distance(a,b);
    return {a,b,len,nx:(b.z-a.z)/len,nz:(a.x-b.x)/len};
  });
  const gap=(p,a,b)=>distPointToSegment(p.x,p.z,a.x,a.z,b.x,b.z);
  function vacant(p) {
    if (edges.some(s=>(p.x-s.a.x)*s.nx+(p.z-s.a.z)*s.nz<1.5)) return false;
    if (beds.some(q=>distance(q,p)<2.06) || distance(door,p)<2.55) return false;
    if (gate && gap(p,...gate)<1.55 || drives.some(([a,b])=>gap(p,a,b)<1.6)) return false;
    if (path.length && gap(p,path[0][1],path.at(-1)[1])<2.22) return false;
    if (openings.some(g=>gap(p,g.a,g.b)<(g.kind==='drive'?3.35:2.55))) return false;
    if (site.obstacles.some(([o,r,layer])=>near(o,p.x,p.z,1.53+(layer==='buildings' ? .15 : r)))) return false;
    return !site.roads.some(r=>near(r,p.x,p.z,(r.w??(r.d?6:2))*.5+1.6));
  }
  edges.sort((a,b)=>Number(b.b.edge==='street')-Number(a.b.edge==='street') || b.len-a.len);
  for (const {a,b,len,nx,nz} of edges) {
    if (len<3) continue;
    const steps=Math.ceil(len/1.35);
    for (let i=0;i<steps;i++) {
      const t=.5+(i%2?1:-1)*Math.ceil(i/2)/steps;
      const p=mix(a,b,t);
      p.x+=nx*2.08;
      p.z+=nz*2.08;
      if (!vacant(p)) continue;
      // The aerial survey also finds unmapped paving and asphalt.
      if (surface?.classAt && [-1,1].some(u=>[-1,1].some(v=>
        surface.classAt(p.x+nz*u+nx*v,p.z-nx*u+nz*v)>0))) continue;
      const {x,y,z}=ground(p);
      const h=(u,v)=>ground({x:x+nz*u+nx*v,z:z-nx*u+nz*v}).y-y;
      const sx=(h(1,0)-h(-1,0))*.5, sz=(h(0,1)-h(0,-1))*.5;
      if (Math.hypot(sx,sz)>.06 || [-1,1].some(u=>[-1,1].some(v=>Math.abs(h(u,v)-sx*u-sz*v)>.025))) continue;
      return {x,y,z,nx,nz,sx,sz,seed,kind:seed%3};
    }
  }
}
