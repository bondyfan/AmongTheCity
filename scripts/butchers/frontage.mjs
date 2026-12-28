import { distPointToSegment as distance, polygonArea, pointInPolygon } from '../../js/geo.js';
import { streetPlan } from '../../js/interiors.js';
import { storeChain } from '../../js/stores/chains.js';
import { makeSite, spotsOf } from '../../js/stores/site.js';
import clothing from '../../js/stores/clothing-data.js';
import { palacPart } from '../../js/palac/plan.js';
import { contains, dist, wall, area, same, isPoint } from './resolve.mjs';
import { streetAccess } from './access.mjs';

export function exception(r) {
  const {f,n,level,indoor}=r;
  if(r.conflict || /masomat|automat|^Księgarnia$|^Woke bowl$|^Občerstvení /i.test(n))return 'trade';
  if(indoor || (level && !String(level).split(';').includes('0')))return 'indoor';
  if(!f)return 'footprint';
  if(!r.b && !r.points.length && n)return 'older-name';
  if(f.h<2.8 || f.y>.5 || f.sealed || f.t==='roof' || palacPart(f))return 'structure';
  const big=/^(supermarket|hypermarket|mall|department_store|wholesale)$/.test(f.u);
  if((big && (!n || same(n,f.n) || /globus/i.test(n) && /globus/i.test(f.n))) ||
      (!n && f.u==='convenience'))return 'department';
  if(!r.b && f.u && same(n,f.n))return 'trade';
  if(big && wall(f,r.p)>(/^(supermarket|hypermarket)$/.test(f.u)?8:5))return 'deep';
  if(!r.points.length && !r.position && area(f)>1300)return 'no-point';
  if(/^(?:jatky\b|abattoirs\b|bourárna\b|výrobna\b)/i.test(n) && !/prodej/i.test(n))return 'production';
}

function lineClear(a,b,p,clearance) {
  return distance(...p,...a,...b)>=clearance;
}
function clear(cell,f,q,radius) {
  if(cell.buildings.some(g=>g!==f && g.t!=='roof' && !(g.y>2.6) &&
    (contains(g,q)||wall(g,q)<radius)))return false;
  if(cell.trees.some(p=>dist(p,q)<radius+.33)||cell.furniture.some(v=>dist(v.p,q)<radius+.28))return false;
  if(cell.water.some(g=>g.o && pointInPolygon(...q,g.o)))return false;
  for(const list of [cell.barriers,cell.rails])for(const g of list) {
    if(g.br||g.tun)continue;
    for(let i=1;i<g.p.length;i++)if(!lineClear(g.p[i-1],g.p[i],q,radius+(list===cell.rails?1.5:.12)))return false;
  }
  return !contains(f,q);
}

function street(cell,x,z,nx,nz) {
  let best=32;
  const foot={};
  for(const road of cell.roads) {
    if(road.br||road.tun||/^(motorway|trunk)/.test(road.t))continue;
    for(let j=1;j<road.p.length;j++) {
      const d=distance(x,z,...road.p[j-1],...road.p[j],foot);
      if(d>=best || (foot.x-x)*nx+(foot.z-z)*nz<d*.45)continue;
      if(road.d && d<(road.w||4)*.5+1.15)return -1;
      best=d;
    }
  }
  return best;
}

// Work in the surveyed wall frame. The opening is on the right, with a
// display case to the left. Keep the game's entrance and its steps clear.
export function frontage(r,near,region,placed=[]) {
  const {p,f}=r,cell=near(p),o=f.o,sgn=Math.sign(polygonArea(o));
  const reference=r.points.length || r.position;
  const plan=streetPlan(f,cell.roads,cell.buildings,0);
  const doors=plan.block?.entrances||[plan.entrance];
  const chain=storeChain(f),busy=!!f.u && f.u!=='butcher';
  const candidates=[];
  for(const [i,[a,b]] of o.entries()) {
    const [c,d]=o[(i+1)%o.length],l=Math.hypot(c-a,d-b);
    if(l<2.4 || f._pw?.[i])continue;
    const nx=sgn*(d-b)/l,nz=sgn*(a-c)/l;
    const project=((p[0]-a)*(c-a)+(p[1]-b)*(d-b))/l;
    const site=chain && l>=6 && makeSite(f,chain,i);
    const bay=site && spotsOf(site).bay;
    // Narrow terraced streets can accommodate a single window beside
    // the original doorway. Prefer a full display when both fit.
    for(const w of [4.1,3.35,2.7,2.14,1.62]) {
      const low=w/2+.12,high=l-low;
      if(high<low)continue;
      const clamp=u=>Math.max(low,Math.min(high,u));
      const target=reference?project:l*.5;
      const positions=new Set([clamp(target),clamp(l/2+low+1.42),clamp(l/2-low-1.42),
        clamp(target+low+1),clamp(target-low-1),low,high]);
      if(site)for(let step=-8;step<=8;step++)positions.add(clamp(target+step*.8));
      for(const s of positions) {
        const x=a+(c-a)*s/l,z=b+(d-b)*s/l;
        const delta=Math.hypot(x-p[0],z-p[1]);
        if(reference && delta>(busy?9:13))continue;
        const margin=w<2 ? .18 : .43;
        if(doors.some(e=>e && Math.hypot(e.x-x,e.z-z)<w/2+e.w/2+margin))continue;
        if(site) {
          const u=(x-site.door.x)*nz-(z-site.door.z)*nx;
          if(Math.abs(u)<w/2+site.door.w/2+1.1 || (bay && u+w/2>bay.u0 && u-w/2<bay.u1))continue;
        }
        const at=(u,v)=>[x+nz*u+nx*v,z-nx*u+nz*v];
        const door=at((w-.97)/2,1.35);
        if(placed.some(e=>dist([e.x,e.z],[x,z])<(w+e.w)/2+.36))continue;
        const path=street(near([x,z])||cell,x,z,nx,nz);
        if(path<0 || (path>=32 && reference && delta>5))continue;
        const score=(reference?delta:delta*.12)+Math.min(path,24)*(reference ? .37 : 1.2)-w*1.1+
          (i===plan.entrance?.i?-1.35:0)+(w<2?5:0);
        candidates.push({score,x,z,nx,nz,w,i,t:s/l,door,at});
      }
    }
  }
  for(const e of candidates.sort((a,b)=>a.score-b.score)) {
    const {at,x,z,w,door}=e,q=[x,z],local=near(q)||cell;
    if((clothing[region]||[]).some(a=>a[3]==null && dist(a,q)<w/2+2.35))continue;
    if(local.venues.some(v=>!isPoint(v) && dist(v.p,q)<w/2+.6 && dist(v.p,q)<dist(p,q)))continue;
    if(!clear(local,f,door,.61))continue;
    if(![0,.62,1.27].every(step=>clear(local,f,at((w-.97)/2,.72+step),.45)))continue;
    if(![-.44,-.22,0,.22,.44].every(k=>clear(local,f,at(k*w,.38),.32)))continue;
    if(!streetAccess(near(door)||local,door)) {
      r.noAccess=true;
      continue;
    }
    return e;
  }
}
