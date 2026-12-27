import { distPointToSegment, pointInPolygon } from '../../geo.js';
import { roadSegs, segmentNear } from '../../roadsegments.js';
import { segDist } from '../../roofclear.js';
import { bayAt, vergeAt } from '../../streets.js';
import { footprint, stock } from './stock.js';

const space = {
  bench: 1, recycling: 2, shelter: 2, locker: 1.6, bikerack: 1.5, picnic: 1.4,
  charger: .6, billboard: 2.4, cabinet: .54, lamp: .21,
};

// The same two neighbouring cabinets must choose opposite sides of the
// midpoint, irrespective of feature order or the thread doing the meshing.
function partner(f, items) {
  if (!f?.p || f.a != null || f.axis != null) return;
  const [[x,z]] = f.p;
  let peer;
  for (const q of items) {
    if (q===f || q.k!=='vending' || q.a!=null || q.axis!=null || !q.p) continue;
    const gap=Math.hypot(q.p[0][0]-x,q.p[0][1]-z);
    if (gap<.5 || gap>1.22 || footprint(stock(q.meta?.vending))[0]<.9) continue;
    if (peer) return;
    peer=q;
  }
  return peer;
}

// Only collect nearby edges once. Check an oriented footprint so a machine
// can stand flush against a wall while leaving a clear path to its keyboard.
function survey(x,z,cell,f,peer) {
  const edges=[], points=[], near={};
  let wall;
  for (const list of [cell.buildings,cell.water,cell.pools]) for (const b of list ?? []) {
    if (!b.o || b.y>2.1 || b.t==='roof') continue;
    const inside=(px,pz)=>pointInPolygon(px,pz,b.o) && !b.i?.some(o=>pointInPolygon(px,pz,o));
    if (inside(x,z) || (peer && (inside(...f.p[0]) || inside(...peer.p[0])))) return;
    for (const ring of [b.o,...b.i??[]]) for (let i=0,j=ring.length-1;i<ring.length;j=i++) {
      const [ax,az]=ring[j], [bx,bz]=ring[i];
      const gap=distPointToSegment(x,z,ax,az,bx,bz,near);
      if (gap>3.5) continue;
      edges.push({ax,az,bx,bz,pad:.018,front:true});
      if (list===cell.buildings && gap>.01 && gap<(wall?.gap ?? (peer ? 1.12 : .8)))
        wall={gap,h:Math.atan2(x-near.x,z-near.z)};
    }
  }
  for (const list of [cell.roads,cell.rails,cell.barriers]) for (const r of list ?? []) {
    if (r.br || r.tun || !r.p) continue;
    const road=list===cell.roads, walk=road && !r.d;
    const half=road ? (r.w ?? (walk ? 1.6 : 3))/2 : list===cell.rails ? 1.72 : .13;
    const seg=roadSegs(r);
    for (let i=0;i<seg.length;i+=10) {
      if (!segmentNear(seg,i,x,z,half+6)) continue;
      const ax=seg[i], az=seg[i+1], bx=ax+seg[i+2], bz=az+seg[i+3];
      const gap=distPointToSegment(x,z,ax,az,bx,bz,near);
      if (gap>half+6) continue;
      let pad=walk ? Math.max(.68,Math.min(1,half)) : half;
      if (road && r.d) {
        const along=seg[i+5]+near.t*seg[i+4], side=(x-ax)*(bz-az)-(z-az)*(bx-ax)>=0 ? 1 : -1;
        const verge=vergeAt(r,along,side>0 ? 1 : 0);
        pad+=bayAt(r,along,side)+(verge.u && verge.t===1 ? Math.min(1.05,verge.w) : .22);
      }
      edges.push({ax,az,bx,bz,pad,front:!walk});
    }
  }
  for (const list of [cell.furniture,cell.trees,cell.crossings,cell.signs]) for (const q of list ?? []) {
    if (q===f || q===peer || !q.p?.[0] || (f?.source && q.source===f.source)) continue;
    const [[a,b]]=q.p;
    if (Math.hypot(a-x,b-z)>6) continue;
    const r=q.k==='vending' ? Math.hypot(...footprint(stock(q.meta?.vending)))/2 :
      list===cell.crossings ? 1.8 : list===cell.trees ? .39 : space[q.k] ?? .32;
    points.push({a,b,r});
  }
  return {wall,edges,points,x,z};
}

function clear({edges,points,x:anchorX,z:anchorZ},x,z,s,c,w,d) {
  const near={};
  const frontX=x+s*(d/2+.24), frontZ=z+c*(d/2+.24);
  for (const {ax,az,bx,bz,pad,front} of edges) {
    const gap=distPointToSegment(x,z,ax,az,bx,bz,near);
    const dx=x-near.x, dz=z-near.z;
    // Support of the rectangle along the closest separating direction.
    if (gap<=pad || (gap-pad)*gap*2 < Math.abs(c*dx-s*dz)*w+Math.abs(s*dx+c*dz)*d) return false;
    if (front && distPointToSegment(frontX,frontZ,ax,az,bx,bz)<pad+.18) return false;
    // A setback must not put the machine through a fence or inside a wall.
    if (front && (anchorX!==x || anchorZ!==z) &&
        segDist([anchorX,anchorZ],[x,z],[ax,az],[bx,bz])===0) return false;
  }
  for (const {a,b,r} of points) {
    const u=Math.abs((a-x)*c-(b-z)*s), v=Math.abs((a-x)*s+(b-z)*c);
    if (Math.hypot(Math.max(0,u-w/2),Math.max(0,v-d/2))<r ||
        Math.hypot(frontX-a,frontZ-b)<r+.2) return false;
  }
  return true;
}

export function site(x,y,z,h,w,d,f,cell={},terrain) {
  cell ??= {};
  let peer=w>.9 && partner(f,cell.furniture ?? []);
  if (peer && partner(peer,cell.furniture)!==f) peer=null;
  const mx=peer ? (peer.p[0][0]+x)/2 : x, mz=peer ? (peer.p[0][1]+z)/2 : z;
  const scene=survey(mx,mz,cell,f,peer);
  if (!scene) return;
  const wall=scene.wall;
  if (wall && f?.a==null && f?.axis==null) h=wall.h;
  else if (peer) {
    const angle=Math.atan2(mz-z,x-mx);
    h=angle+(Math.cos(angle-h)<0 ? Math.PI : 0);
  }
  // Narrow freestanding versions for pairs mapped closer than a standard
  // cabinet width. Keep the shelf levels and card reader at full height.
  const scale=peer ? Math.min(1,Math.max(.75,(2*Math.hypot(x-mx,z-mz)-.05)/w)) : 1;
  w*=scale;
  d*=scale;
  const s=Math.sin(h), c=Math.cos(h);
  const side=(x-mx)*c-(z-mz)*s;
  const across=peer ? (Math.sign(side) || Math.sign(x-mx) || Math.sign(z-mz))*(w/2+.025) : 0;
  const flush=wall ? d/2+.04-wall.gap : 0;
  // A small setback off a surveyed path is preferable to a blocked footway.
  // Never move the map record itself, or choose another block to draw it.
  const offsets=peer && wall ? [flush,0] : wall ? [0,flush] : [0];
  for (const offset of [...offsets,-.32,.32,-.64,.64,-.96,-1.28]) {
    const px=mx+c*across+s*offset, pz=mz-s*across+c*offset;
    if (Math.hypot(px-x,pz-z)>1.3 || !clear(scene,px,pz,s,c,w,d)) continue;
    const level=(px!==x || pz!==z) && terrain ? terrain.heightAt(px,pz) : y;
    let low=level, high=level;
    if (terrain) for (const u of [-w/2,w/2]) for (const v of [-d/2,d/2]) {
      const ground=terrain.heightAt(px+c*u+s*v,pz-s*u+c*v);
      low=Math.min(low,ground);
      high=Math.max(high,ground);
    }
    if (high-low<=.26 && Math.abs(level-y)<=.32)
      return {x:px,y:high,z:pz,h,scale,foot:low-.018};
  }
}
