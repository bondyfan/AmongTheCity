import { distPointToSegment, pointInPolygon, polygonArea } from '../geo.js';
import { entranceOf } from '../interiors.js';
import { segDist } from '../roofclear.js';
import { bayAt, vergeAt } from '../streets.js';

const radii={shelter:2.1,bench:1.04,picnic:1.6,recycling:2,bikerack:1.4,statue:.85,
  billboard:1.7,charger:.68,cabinet:.62,vending:.65,atm:.6};
const inside=(b,x,z)=>pointInPolygon(x,z,b.o) && !b.i?.some(o=>pointInPolygon(x,z,o));

// Collect once, then try a few setbacks and cabinet widths. Distances are
// measured to both ends of a bank, and to a second line in front of its doors.
function survey(x,z,h,f,cell) {
  const edges=[], obstacles=[], peers=[], solids=[];
  let facade, street, neighbour;
  for (const list of [cell.buildings,cell.water,cell.pools]) for (const b of list??[]) {
    if (!b.o || b.y>2.3 || b.t==='roof') continue;
    const wall=list===cell.buildings;
    if (!wall && inside(b,x,z)) return;
    let closest=Infinity;
    for (const o of [b.o,...b.i??[]]) {
      for (let i=0;i<o.length;i++) {
        const a=o[i], q=o[(i+1)%o.length], d=distPointToSegment(x,z,...a,...q);
        if (d>6) continue;
        edges.push([a,q,.07]);
        closest=Math.min(closest,d);
        if (!wall || d>2.2 || d>= (facade?.d??Infinity)) continue;
        const dx=q[0]-a[0], dz=q[1]-a[1], length=Math.hypot(dx,dz);
        if (length<1.3) continue;
        const dir=Math.sign(polygonArea(o))*(o===b.o?1:-1);
        const nx=dir*dz/length, nz=-dir*dx/length;
        const gap=(x-a[0])*nx+(z-a[1])*nz;
        if (gap<-.9) continue;
        facade={d,gap,h:Math.atan2(nx,nz)};
      }
    }
    if (!wall) continue;
    if (closest>.9 && inside(b,x,z)) return;
    if (closest<3) solids.push(b);
    if (closest<3.8) {
      const door=entranceOf({...b},cell.roads,cell.buildings);
      if (door) obstacles.push([door.x,door.z,door.w*.5+.48]);
    }
  }
  for (const list of [cell.roads,cell.rails,cell.barriers]) for (const r of list??[]) {
    if (r.br || r.tun || !r.p) continue;
    const road=list===cell.roads, walk=road && !r.d && /^(footway|path|pedestrian)$/.test(r.t);
    const half=road ? (r.w||2)/2 : list===cell.rails ? 2.15 : .15;
    let arc=0;
    const near={};
    for (let i=1;i<r.p.length;i++) {
      const a=r.p[i-1], b=r.p[i], dx=b[0]-a[0], dz=b[1]-a[1], len=Math.hypot(dx,dz);
      if (!len) continue;
      const d=distPointToSegment(x,z,...a,...b,near);
      const side=(x-a[0])*dz-(z-a[1])*dx>=0 ? 1 : -1;
      const radius=walk ? Math.min(1.35,Math.max(.82,half)) :
        half+(road && r.d ? .25+bayAt(r,arc+near.t*len,side) : 0);
      if (d<6+radius) {
        const verge=road && r.d && vergeAt(r,arc+near.t*len,side>0?1:0);
        const paving=walk ? half : verge?.u && verge.t===1 ? radius+verge.w : 0;
        edges.push([a,b,radius,walk,paving]);
      }
      arc+=len;
      // Prefer a nearby footway to a carriageway. On an axis itself, use
      // its normal so a short setback still leaves the front on that path.
      const cost=d+(walk ? 0 : 2);
      if (!road || d>38 || cost>=(street?.cost??Infinity)) continue;
      const yaw=d>.08 ? Math.atan2(near.x-x,near.z-z) : Math.atan2(-dz,dx);
      street={cost,h:yaw,back:Math.max(0,radius+(walk ? .49 : 1.33)-d)};
    }
  }
  for (const list of [cell.furniture,cell.trees,cell.crossings,cell.signs]) for (const p of list??[]) {
    if (p===f || !p.p?.[0]) continue;
    const [a,b]=p.p[0], d=Math.hypot(x-a,z-b);
    if (d>7) continue;
    if (p.k==='locker') {
      if (d<.1) return;
      peers.push([(a-x)/d,(b-z)/d,d*.5]);
      if (d<4.2 && d<(neighbour?.d??Infinity)) neighbour={d,h:Math.atan2(z-b,a-x)};
    } else obstacles.push([a,b,list===cell.crossings ? 1.9 : radii[p.k]??.36]);
  }
  let angle=street?.h??h;
  if (neighbour) angle=neighbour.h+(Math.cos(angle-neighbour.h)<0 ? Math.PI : 0);
  if (facade) angle=facade.h;
  if (f?.a!=null || f?.axis!=null) angle=h;
  const back=facade ? Math.min(0,facade.gap-.54) : street?.back??0;
  return {edges,obstacles,peers,solids,angle,back};
}

export function lockerSite(x,y,z,h,f,cell={},terrain,preferred=2.7) {
  if (f?.meta?.indoor==='yes' || f?.meta?.location==='indoor') return;
  const site=survey(x,z,h,f,cell);
  if (!site) return;
  h=site.angle;
  const s=Math.sin(h), c=Math.cos(h);
  for (const back of new Set([site.back,0,.42,-.42,.84,-.84,1.3,1.75])) {
    if (Math.abs(back)>1.85) continue;
    const px=x-s*back, pz=z-c*back;
    if (site.solids.some(b=>inside(b,px,pz))) continue;
    const pos=(u,v)=>[px+c*u+s*v,pz-s*u+c*v];
    const height=(u,v)=>terrain?.heightAt ? terrain.heightAt(...pos(u,v)) : y;
    for (const w of new Set([preferred,Math.min(preferred,2.14),1.53])) {
      // Split a tight row at the bisectors of the mapped units. Neither
      // the iteration order nor the presence of a worker decides who wins.
      const r=w/2;
      if (site.peers.some(([dx,dz,d])=>r*Math.abs(dx*c-dz*s)+.47*Math.abs(dx*s+dz*c)
        -back*(dx*s+dz*c)>d-.045)) continue;
      const a=pos(-r+.17,0), b=pos(r-.17,0), l=pos(-r+.36,.84), q=pos(r-.36,.84);
      if (site.edges.some(([p,t,pad,walk])=>segDist(p,t,a,b)<pad+.46 ||
          (!walk && segDist(p,t,l,q)<pad+.45))) continue;
      if (site.obstacles.some(([u,v,pad])=>distPointToSegment(u,v,...a,...b)<pad+.46 ||
          distPointToSegment(u,v,...l,...q)<pad+.45)) continue;
      const levels=[height(0,0)];
      for (const u of [-r,r]) for (const v of [-.35,.35]) levels.push(height(u,v));
      const low=Math.min(...levels), high=Math.max(...levels);
      if (high-low>.27 || !(Math.abs(high-height(0,1.05))<.24)) continue;
      // Some footprints sit on an unpaved strip in front of a facade.
      // Give the customer a landing, without laying it over a real sidewalk.
      const front=pos(0,.92);
      const pad=high-low<.09 && !cell.paved?.some(p=>p.o && inside(p,...front)) &&
        !site.edges.some(([a,b,,,paving])=>paving && distPointToSegment(...front,...a,...b)<paving+.34) &&
        [-r+.2,0,r-.2].every(u=>Math.abs(high-height(u,1.22))<.07);
      return {x:px,y:high,z:pz,h,w,foot:low-.045,pad};
    }
  }
}
