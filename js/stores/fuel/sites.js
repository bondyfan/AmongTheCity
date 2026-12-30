// Only adapt an existing Czech building. A forecourt alone says nothing
// about a shop. Keep IDs, pump frames and traffic ways intact.
import { forecourtFrame, islandsOf } from '../../forecourt.js';
import { pumpBrand } from '../../prices.js';
import { polygonArea, distPointToSegment } from '../../geo.js';
import { inRing, makeSite } from '../site.js';
import { roomOf } from '../layout.js';
import { fuelChain } from './brands.js';

function distance(ring, x, z) {
  let d = Infinity;
  for (let i=0, j=ring.length-1; i<ring.length; j=i++) {
    d = Math.min(d, distPointToSegment(x,z,...ring[j],...ring[i]));
  }
  return d;
}

function crosses(a, b) {
  const turn = (p,q,r) => (q[0]-p[0])*(r[1]-p[1]) - (q[1]-p[1])*(r[0]-p[0]);
  for (let i=0, j=a.length-1; i<a.length; j=i++) {
    const p=a[j], q=a[i];
    for (let k=0, l=b.length-1; k<b.length; l=k++) {
      const r=b[l], s=b[k];
      if (turn(p,q,r)*turn(p,q,s)<0 && turn(r,s,p)*turn(r,s,q)<0) return true;
    }
  }
  return false;
}

// Shared edges are common (Dukla, both sides at Osice). Reject a roof
// across the floor, including crossings with all four corners outside.
function overlaps(a, b) {
  if (crosses(a,b)) return true;
  const inside = (o,r) => o.some((p,i)=>{
    const q=o[(i+1)%o.length], m=[(p[0]+q[0])/2,(p[1]+q[1])/2];
    return (inRing(r,...p) && distance(r,...p)>.02) || (inRing(r,...m) && distance(r,...m)>.02);
  });
  return inside(a,b) || inside(b,a) || a.every(p=>distance(b,...p)<.02);
}

function blocked(o,lines) {
  return lines.some(([p,q,w])=>{
    const r=w ? w/2 : .12;
    return crosses(o,[p,q]) || inRing(o,...p) || distance(o,...p)<r || distance(o,...q)<r ||
      o.some(v=>distPointToSegment(...v,...p,...q)<r);
  });
}

function clearFront(site, frame, nearby, lines, source) {
  const {door, nx, nz,dw}=site;
  const apron=[dw(-1.75,0),dw(1.75,0),dw(1.75,2),dw(-1.75,2)];
  if (blocked(apron,lines)) return false;
  const islands=islandsOf(frame);
  for (let v=.25; v<=3; v+=.5) {
    const x=door.x+nx*v, z=door.z+nz*v;
    const a=(x-frame.x)*frame.lx+(z-frame.z)*frame.lz;
    const b=(x-frame.x)*frame.cx+(z-frame.z)*frame.cz;
    if (Math.abs(a)<islands.half+1 && islands.across.some(c=>Math.abs(b-c)<1.6)) return false;
    for (const f of nearby) {
      if (f===source || f.y>1.9) continue;
      if (inRing(f.o,x,z) || distance(f.o,x,z)<1) return false;
    }
    for (const [p,q,w] of lines) {
      if (distPointToSegment(x,z,...p,...q)<(w ? w/2 : .95)) return false;
    }
  }
  return true;
}

// Two Pardubice rings include the drive-through service bay. Keep only the
// sales building, using its original vertices. Leave the way through the
// bay untouched. Guard against applying these cuts to a different survey.
function salesFloor(f) {
  const o=f.o;
  if (o.length===8 && o[0][0]===-123.9 && o[0][1]===509.2 && o[4][0]===-105.5 && o[4][1]===487.6)
    return {...f,o:o.slice(2,7)};
  if (o.length===10 && o[0][0]===-1720.3 && o[0][1]===1186 && o[7][0]===-1701.4 && o[7][1]===1172.6)
    return {...f,o:o.slice(6)};
  return f;
}

function candidate(source, poi, frame, chain, nearby, lines) {
  const f=salesFloor(source);
  if (f._fuelShop || f.sealed || f.i?.length || f.y>0 || f.h>8 || f.lv>1 ||
      !/^(yes|retail|commercial|transportation|industrial|civic|shop)$/.test(f.t)) return null;
  const branded = /^(stop cafe|fresh corner|viva|shell select|billa stop)/i.test(f.n);
  if (f.u && !/^(convenience|gas|kiosk)$/.test(f.u) && !(branded && f.u==='restaurant')) return null;
  if (f.n && !branded && f.n!==poi.n && !(chain.id!=='fuel-jina' && 'fuel-'+pumpBrand(f.n).id===chain.id)) return null;
  const area=Math.abs(polygonArea(f.o));
  if (area<64 || area>610 || f.o.length>32) return null;
  const gap = Math.min(...f.o.map(p=>distance(poi.cr,...p)), ...poi.cr.map(p=>distance(f.o,...p)));
  const explicit = branded || f.n || f.u==='convenience';
  if (gap>(explicit ? 19 : 10) || overlaps(f.o,poi.cr)) return null;
  // Anonymous sheds need evidence from the operator and the plot itself.
  if (!explicit && (!poi.n || (chain.id==='fuel-jina' && gap>2) || area<95)) return null;
  if (inRing(f.o,frame.x,frame.z) || blocked(f.o,lines)) return null;
  for (const other of nearby) {
    if (other!==source && overlaps(f.o,other.o)) return null;
  }
  let best=null;
  for (let i=0; i<f.o.length; i++) {
    const p=f.o[i], q=f.o[(i+1)%f.o.length];
    if (Math.hypot(p[0]-q[0],p[1]-q[1])<6.4) continue;
    const site=makeSite(f,chain,i);
    const dx=frame.x-site.door.x, dz=frame.z-site.door.z, d=Math.hypot(dx,dz);
    const facing=(dx*site.nx+dz*site.nz)/d;
    if (facing<.65 || d>34 || d<5) continue;
    if (!clearFront(site,frame,nearby,lines,source)) continue;
    const {W,D,r}=roomOf(site);
    const [u,v]=site.local(site.door.x,site.door.z);
    if (W<6.8 || D<6.5 || Math.abs(v-r.v1)>1.25 || u-r.u0<1.6 || r.u1-u<1.6) continue;
    const score=(explicit ? 40 : 0)+12*facing-gap-d*.35+Math.min(site.front.len,18)*.4;
    if (!best || score>best.score) best={f:source,o:f.o,i,score,site};
  }
  return best;
}

// A missing strip of pavement between a detached shop and the canopy
// otherwise grows grass. Use the regular ground layer, never a raised pad.
function footway(site,poi,lines,paved) {
  const {dw,uL,uR,door}=site;
  const d=Math.min(12,distance(poi.cr,door.x,door.z)+.4);
  if(d<1) return null;
  const centre=dw(0,d*.5);
  if(paved?.some(p=>p.o && inRing(p.o,...centre))) return null;
  for(const width of [9,5,1.8]) {
    const l=Math.max(-width,uL), r=Math.min(width,uR);
    const o=[dw(l,0),dw(r,0),dw(r,d),dw(l,d)];
    if(!blocked(o,lines)) return {t:'pedestrian',s:'paving',o};
  }
  return null;
}

// Run after liftCanopies, before the first landmark lookup. Yield between
// stations in dense city tiles. _sf travels with the building to the worker.
export function* stampFuelShops(data, buildings, walks) {
  const used=new Set();
  for (const poi of data.pois ?? []) {
    if (poi.t!=='fuel' || !poi.p || poi.shop!==undefined) continue;
    poi.shop=false;
    if (!poi.cv || !poi.cr || /express|automat|tankomat|samoobsl|bonett|tomegas|hunsgas|kralupol|\b(lpg|cng|lng|gas)\b/i.test(poi.n)) continue;
    const chain=fuelChain('fuel-'+pumpBrand(poi.n).id);
    const frame=forecourtFrame(poi), {x,z}=frame;
    const key=x+','+z;
    if (!chain || used.has(key)) continue;
    const nearby=buildings.filter(f=>f.o?.length>=3 && Math.abs(f.o[0][0]-x)<85 && Math.abs(f.o[0][1]-z)<85);
    const lines=[];
    const {across,half}=islandsOf(frame);
    for (const b of across) {
      const point=a=>[x+a*frame.lx+b*frame.cx,z+a*frame.lz+b*frame.cz];
      lines.push([point(-half),point(half),1.6]);
    }
    for (const layer of [data.roads,data.barriers]) for (const r of layer ?? []) {
      if (!r.p || (layer===data.roads && !r.d)) continue;
      for (let i=1;i<r.p.length;i++) {
        const p=r.p[i-1], q=r.p[i];
        if (Math.min(p[0],q[0])>x+85 || Math.max(p[0],q[0])<x-85 ||
            Math.min(p[1],q[1])>z+85 || Math.max(p[1],q[1])<z-85) continue;
        lines.push([p,q,r.d ? r.w ?? 3.5 : 0]);
      }
    }
    let best=null;
    for (const f of nearby) {
      const hit=candidate(f,poi,frame,chain,nearby,lines);
      if (hit && (!best || hit.score>best.score)) best=hit;
    }
    if (best) {
      const {f,i,site}=best;
      f.o=best.o;
      f._fuelShop=chain.id;
      f._sf=i;
      f.n ||= chain.label;
      poi.shop=[site.door.x,site.door.z];
      const walk=walks && footway(site,poi,lines,data.paved);
      if(walk) walks.push(walk);
      used.add(key);
    }
    yield;
  }
}
