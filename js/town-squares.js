// Named paved ways often describe the outline of a square without an area.
// Infer compact groups on the source tile. A hull is only a candidate for
// missing ground: sealedGrid removes surveyed lawns, slopes, buildings and water.
import { region } from './regions.js';

const squareName = /(?:^|\s)(?:náměstí|nám\.|náměstíčko|ryn[kě]|náves)(?:\s|$)/i;
const hard = new Set(['paving','cobble','asphalt','concrete']);
const cross = (a,b,c) => (b[0]-a[0])*(c[1]-a[1]) - (c[0]-a[0])*(b[1]-a[1]);
function hull(points) {
  const sorted = points.slice().sort((a,b) => a[0]-b[0] || a[1]-b[1]);
  function side(list) {
    const out = [];
    for (const p of list) {
      while (out.length>1 && cross(out[out.length-2],out[out.length-1],p)<=0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  }
  return side(sorted).concat(side(sorted.reverse()));
}
export function inSquare(s, x, z, margin=0) {
  if (x<s.x0-margin || x>s.x1+margin || z<s.z0-margin || z>s.z1+margin) return false;
  const p = [x,z];
  return s.edges.every(([a,b,len]) => cross(a,b,p) >= -margin*len);
}
function candidate(ways) {
  const points=ways.flatMap(r=>r.p);
  if (points.length<4 || !ways.some(r=>r.s==='cobble'||r.s==='paving'||r.t==='pedestrian')) return;
  const ring=hull(points);
  if (ring.length<3) return;
  let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity, area=0, perimeter=0;
  const edges=[];
  for (let i=0;i<ring.length;i++) {
    const a=ring[i], b=ring[(i+1)%ring.length], [x,z]=a;
    const d=Math.hypot(b[0]-x,b[1]-z);
    x0=Math.min(x0,x); x1=Math.max(x1,x); z0=Math.min(z0,z); z1=Math.max(z1,z);
    area+=x*b[1]-b[0]*z; perimeter+=d;
    edges.push([a,b,d]);
  }
  area*=.5;
  // Reject a bent street, two disconnected settlements and large boulevards.
  if(area<300 || area>41000 || 4*Math.PI*area < .37*perimeter**2 || x1-x0>305 || z1-z0>305) return;
  return {x0,x1,z0,z1,edges,stone:ways.some(r=>r.s==='cobble')};
}

// An undimensioned pair of concentric, closed rings around a mapped
// monument is a stepped stone surround. Independent walls keep their height.
function rims(data,f) {
  const x=f.o.reduce((t,p)=>t+p[0],0)/f.o.length, z=f.o.reduce((t,p)=>t+p[1],0)/f.o.length;
  const rings=[];
  for(const b of data.barriers??[]) {
    const p=b.p;
    if(b.k!=='wall'||b.h!=null||!p||p.length<7||p.length>48) continue;
    if(Math.hypot(p[0][0]-x,p[0][1]-z)>9 || Math.hypot(p[0][0]-p.at(-1)[0],p[0][1]-p.at(-1)[1])>.1) continue;
    const d=p.map(([px,pz])=>Math.hypot(x-px,z-pz)), radius=Math.max(...d);
    if(radius>9 || Math.min(...d)<radius*.79) continue;
    rings.push({b,radius});
  }
  if(rings.length!==2) return;
  rings.sort((a,b)=>a.radius-b.radius);
  if(rings[1].radius-rings[0].radius>1.3) return;
  for(let i=0;i<2;i++) {
    rings[i].b.h=i ? .37 : .56;
    rings[i].b._rim=true;
  }
}

export function* surveySquares(data) {
  if (!region().czech || !data.roads?.length) return;
  const groups=new Map();
  for(let i=0;i<data.roads.length;i++) {
    if (i && i%512===0) yield;
    const r=data.roads[i];
    if(!r.n || r.br || r.t==='steps' || !hard.has(r.s) || !squareName.test(r.n) || !r.p?.length) continue;
    if(!groups.has(r.n)) groups.set(r.n,[]);
    groups.get(r.n).push(r);
  }
  for(const ways of groups.values()) {
    let s=candidate(ways);
    if (!s) continue;
    // A row of kerbside stalls often occupies a missing side of the
    // square. Complete that side only for adjacent, compact hard surfaces.
    const extra=[];
    for(let i=0;i<(data.paved?.length??0);i++) {
      if(i && !(i%768)) yield;
      const lot=data.paved[i];
      const o=lot.o;
      if(lot.t!=='parking'||!o?.length||o.length>64||lot.s && !hard.has(lot.s)) continue;
      if(o.some(([x,z])=>inSquare(s,x,z,6))&&o.every(([x,z])=>inSquare(s,x,z,23))) extra.push({p:o});
    }
    if(extra.length) s=candidate([...ways,...extra])??s;
    for(const r of ways) r._square=s;
    // Mark adjoining walks without grouping other streets under the name.
    for(let i=0;i<data.roads.length;i++) {
      if(i && !(i%768)) yield;
      const r=data.roads[i];
      if(!r.d && !r.br && !r._square && r.p?.length && r.p.every(([x,z])=>inSquare(s,x,z,12))) r._plazaWalk=true;
    }
    // Keep coordinates, never a reference back to the tile or its meshes.
    const center=[(s.x0+s.x1)/2,(s.z0+s.z1)/2];
    for(const list of [data.paved,data.buildings]) {
      if(!list) continue;
      for(let i=0;i<list.length;i++) {
        if(i && !(i%768)) yield;
        const f=list[i];
        if(!f.o?.length || f.sealed || f.y>.5) continue;
        const [x,z]=f.o[0];
        if(x<s.x0-95||x>s.x1+95||z<s.z0-95||z>s.z1+95) continue;
        if(!f.o.some(([x,z])=>inSquare(s,x,z,list===data.paved?10:21))) continue;
        if(list===data.paved) {
          if(f.t==='parking') f._townLot=s.stone?2:1;
        } else if(!f._sq || Math.hypot(center[0]-x,center[1]-z)<Math.hypot(f._sq[0]-x,f._sq[1]-z)) {
          f._sq=center;
          if(f.n && /sloup|kašna|fontána/i.test(f.n)) rims(data,f);
        }
      }
    }
    yield;
  }
}
