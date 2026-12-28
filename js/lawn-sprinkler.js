import { hash32 } from './seeded.js';
import { DAY_LENGTH } from './config.js';
import { distPointToSegment } from './geo.js';
import { near } from './plot-site.js';
import { distance, mix } from './garden-parcel.js';

export function sprinklerSeed(region,id) {
  return hash32('watering/'+region+'/garden/'+id);
}

// The footprint includes both extremes of the sweep, plus drift and the
// moving part of each gate. The parcel is convex with inward right normals.
export function sprinklerSite(region,id,plan,site,ground) {
  const seed=sprinklerSeed(region,id);
  if (seed>=0x100000000*.20 || !plan.closed) return;
  const {poly,beds,path,openings}=plan;
  const sides=poly.map((b,i)=>{
    const a=poly.at(i-1), len=distance(a,b);
    return {a,b,len,nx:(b.z-a.z)/len,nz:(a.x-b.x)/len};
  });
  const gap=(p,a,b)=>distPointToSegment(p.x,p.z,a.x,a.z,b.x,b.z);
  function clear(p,r) {
    if (sides.some(s=>(p.x-s.a.x)*s.nx+(p.z-s.a.z)*s.nz<r)) return false;
    if (beds.some(q=>distance(q,p)<r+.54)) return false;
    if (path.length && gap(p,path[0][1],path.at(-1)[1])<r+.7) return false;
    if (openings.some(g=>gap(p,g.a,g.b)<r+(g.kind==='drive'?2:1.3))) return false;
    if (site.obstacles.some(([o,margin])=>near(o,p.x,p.z,r+Math.min(margin,.5)))) return false;
    return !site.roads.some(o=>near(o,p.x,p.z,r+(o.w??(o.d?6:2))*.5));
  }
  // Start parallel to the street, then try the side and back lawns.
  sides.sort((a,b)=>Number(b.b.edge==='street')-Number(a.b.edge==='street') || b.len-a.len);
  for (const radius of [4.7,3.35,2.4]) {
    for (const {a,b,len,nx,nz} of sides) {
      if (len<radius*2) continue;
      const n=Math.ceil((len/2-radius)/1.4);
      for (let i=0;i<=2*n;i++) {
        const offset=(i%2?-1:1)*Math.ceil(i/2)*(len/2-radius)/Math.max(n,1);
        const p=mix(a,b,.5+offset/len);
        p.x+=nx*radius*1.52;
        p.z+=nz*radius*1.52;
        if (!clear(p,radius)) continue;
        const {x,y,z}=ground(p);
        const slope=(dx,dz)=>(ground({x:x+dx,z:z+dz}).y-ground({x:x-dx,z:z-dz}).y)/(2*radius);
        const sx=slope(radius,0), sz=slope(0,radius);
        if (Math.hypot(sx,sz)>.12) continue;
        return {x,y,z,nx,nz,sx,sz,radius,seed};
      }
    }
  }
}

export function wateringSeason(c) {
  // cropDay follows the selected season, including the automatic calendar.
  return c.cropDay>=152 && c.cropDay<=243 && !c.bare && c.snow<.01 && c.rain<.01 && c.wet<.2;
}

export function waterPressure(seed,minute) {
  // Use the last scheduled start, including yesterday's evening run.
  const morning=310+(seed>>>8)%95, evening=1005+seed%90;
  const start=minute<morning ? evening-1440 : minute<evening ? morning : evening;
  const elapsedSeconds=(minute-start)*DAY_LENGTH/1440;
  const durationSeconds=4*60+(seed>>>16)%(3*60+1);
  return Math.max(0,Math.min(1,elapsedSeconds/1.5,(durationSeconds-elapsedSeconds)/1.5));
}
