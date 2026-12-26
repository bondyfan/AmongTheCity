import { distance,mix } from './garden-parcel.js';
import { distPointToSegment } from './geo.js';

export function neighbours(a,id,b,key) {
  return a.closed && b.closed &&
    (a.poly.some(p=>p.edge===key) || b.poly.some(p=>p.edge===id));
}

const point=(a,b,t)=>({...mix(a,b,t),y:a.y+(b.y-a.y)*t});
const keyOf=p=>Math.round(p.x*100)+','+Math.round(p.z*100);

// Keep the lower ID's panels intact. Clip only the actual overlap on the
// other lot. Three-way junctions can introduce a narrow wedge, so match
// the adjoining spans there too, and cap the open end against the owner.
export function sharedBoundary(plan,id,live) {
  if (!plan.closed) return plan;
  const peers=[];
  for (const [key,item] of live) {
    if (key>=id || !item.remove || !neighbours(plan,id,item.plan,key)) continue;
    for (const pair of item.plan.sections) if (pair.side) peers.push(pair);
    if (item.caps) peers.push(...item.caps);
  }
  if (!peers.length) return plan;
  const sections=[], joints=new Set(), ends=new Map(), caps=[];
  for (const pair of plan.sections) {
    if (!pair.side) { sections.push(pair); continue; }
    const [a,b]=pair, length=distance(a,b);
    const dx=(b.x-a.x)/length,dz=(b.z-a.z)/length;
    const along=p=>(p.x-a.x)*dx+(p.z-a.z)*dz;
    const across=p=>(p.x-a.x)*dz-(p.z-a.z)*dx;
    let spans=[[0,length]];
    for (const [l,r] of peers) {
      if (Math.abs(l.x-a.x)>6 || Math.abs(l.z-a.z)>6) continue;
      const start=Math.min(along(l),along(r)), end=Math.max(along(l),along(r));
      if (end<=0 || start>=length || Math.abs(across(l)-across(r))>.085*(end-start) ||
          Math.max(Math.abs(across(l)),Math.abs(across(r)))>.8) continue;
      const next=[];
      for (const [lo,hi] of spans) {
        if (start>lo+.14) next.push([lo,Math.min(start,hi)]);
        if (end<hi-.14) next.push([Math.max(end,lo),hi]);
      }
      spans=next;
      joints.add(l); joints.add(r);
    }
    for (const [lo,hi] of spans) {
      const cut=[point(a,b,lo/length),point(a,b,hi/length)];
      cut.side=true;
      sections.push(cut);
    }
  }
  if (!joints.size) return plan;
  for (const pair of sections) for (const p of pair) {
    const key=keyOf(p);
    if (ends.has(key)) ends.delete(key);
    else ends.set(key,p);
  }
  for (const p of ends.values()) {
    if (plan.openings.some(g=>distance(g.a,p)<.15 || distance(g.b,p)<.15)) continue;
    let nearest, best=.81;
    const hit={};
    for (const [a,b] of peers) {
      if (!joints.has(a) || !joints.has(b)) continue;
      const d=distPointToSegment(p.x,p.z,a.x,a.z,b.x,b.z,hit);
      if (d<best) { best=d; nearest=point(a,b,hit.t); }
    }
    if (nearest && best>.17) {
      const cap=[p,nearest];
      cap.side=true;
      sections.push(cap);
      caps.push(cap);
    }
  }
  return {...plan,sections,joints:[...joints],caps};
}
