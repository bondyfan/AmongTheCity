import { distPointToSegment } from './geo.js';
import { wallDistance } from './tree-clearance.js';
import { doors } from './front-detail.js';

// Look along the door normal for a pavement/footway or street edge. No
// replacement terrain. A shallow landing stops short of traffic, other
// buildings, steep or unknown ground. Only cache its length and step height.
export function frontageAccess(plan,cell,terrain) {
  if(!cell?.roads?.length || !terrain?.heightAt || !plan.rows?.seed ||
    !(plan.block || plan.typ==='house') || plan.rows.region!=='cz') return;
  const neighbours=(cell.buildings??[]).filter(f=>f.o && f.o!==plan.ring);
  plan.approach=doors(plan).map(d=>{
    const point=(u,t)=>[d.x+d.nx*t+d.nz*u,d.z+d.nz*t-d.nx*u];
    let end=Infinity;
    for(const r of cell.roads) {
      if(!r.p || r.br || r.tun || !(r.d || ['footway','pedestrian','path','living_street'].includes(r.t))) continue;
      for(let i=1;i<r.p.length;i++) {
        const a=r.p[i-1], b=r.p[i], q={};
        const len=distPointToSegment(d.x,d.z,a[0],a[1],b[0],b[1],q);
        if(len>16 || (q.x-d.x)*d.nx+(q.z-d.z)*d.nz<len*.8) continue;
        const half=(r.w || (r.d?5.5:1.55))*.5;
        end=Math.min(end,len-half-(r.d?1.38:.04));
      }
    }
    const start=plan.block?1.19:.64;
    if(end<start+.38 || end>5.6) return;
    let top=.1;
    for(const t of [start,(start+end)*.5,end]) {
      const [x,z]=point(0,t);
      if(wallDistance(neighbours,x,z,1.05)<1.02) return;
      for(const u of [-.84,.84]) {
        const [px,pz]=point(u,t);
        if(terrain.ready && !terrain.ready(px,pz)) return;
        const dy=terrain.heightAt(px,pz)-plan.y0;
        if(!Number.isFinite(dy)||dy<-.10||dy>.085) return;
        top=Math.max(top,dy+.09);
      }
    }
    return {start,end,top};
  });
}
