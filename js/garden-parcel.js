// Plan in world metres. Each clipping plane retains the half containing
// the house. Each vertex carries the origin of the edge ending there.
import { chunkKey, distPointToSegment } from './geo.js';
import { entranceOf } from './interiors.js';
import { alongRoad, near } from './plot-site.js';
import { hash32 } from './seeded.js';

export const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
export const mix = (a,b,t) => ({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t});
const value = (p,n) => p.x*n.x + p.z*n.z;
const project = ([x,z],n) => x*n.x+z*n.z;
const linear = (a,b) => {
  const x=b[1]-a[1], z=a[0]-b[0], l=Math.hypot(x,z);
  if (l>.1) return {x:x/l,z:z/l};
};
function clip(poly,n,limit,edge) {
  const out=[];
  let a=poly.at(-1), da=value(a,n)-limit;
  for (const b of poly) {
    const db=value(b,n)-limit;
    if ((da>0)!==(db>0)) out.push({...mix(a,b,da/(da-db)),edge:da>0 ? edge : b.edge});
    if (db<=0) out.push(b);
    a=b; da=db;
  }
  return out.length>=3 ? out : poly;
}

// Use the clearest separating axis of both footprints. Stable iteration and
// the midpoint between supporting walls give both owners the same line,
// even when one frontage is much shorter or the road bends between them.
function divider(home,other,city) {
  let best;
  const first=home._id<other._id ? home : other;
  for (const f of [first,first===home ? other : home]) {
    const ring=f.o;
    for (let i=0;i<ring.length;i++) {
      const n=linear(ring.at(i-1),ring[i]);
      if (!n) continue;
      let a=-Infinity,b=Infinity,c=Infinity,d=-Infinity;
      for (const p of home.o) {
        const q=project(p,n);
        a=Math.max(a,q); c=Math.min(c,q);
      }
      for (const p of other.o) {
        const q=project(p,n);
        b=Math.min(b,q); d=Math.max(d,q);
      }
      if (c-d>b-a) { n.x*=-1; n.z*=-1; a=-c; b=-d; }
      if (!best || b-a>best.gap+.001) best={n,gap:b-a,limit:(a+b)*.5};
    }
  }
  if (!best || best.gap>=4 || best.gap<.55) return best;
  // The wall facing the back of a neighbouring house may in fact be
  // that house's entrance. Leave space to turn outside the threshold.
  const {n,limit,gap}=best;
  function needs(f,sign) {
    const cell=city.chunkIndex.get(chunkKey(...f.o[0]));
    const door=entranceOf(f,cell?.roads,cell?.buildings);
    if (!door || (door.nx*n.x+door.nz*n.z)*sign<.55) return 0;
    return Math.max(0,1.9-(limit-value(door,n))*sign);
  }
  // A corner jutting into the passage can replace the last few
  // centimetres of fencing. The solid wall itself is cut out below.
  const pad=gap*.5+.16;
  best.limit+=Math.min(pad,needs(home,1))-Math.min(pad,needs(other,-1));
  return best;
}

function segments(item,visit) {
  const pts=item.o ?? item.p;
  for (let i=item.o?0:1;i<pts.length;i++) visit(pts.at(i-1),pts[i]);
}

function towards(a,b,d) {
  const axis=linear(a,b);
  if (!axis) return;
  if (project(a,axis)<value(d,axis)) { axis.x*=-1; axis.z*=-1; }
  return axis;
}

function overlap(poly,a,b,pad) {
  const x=Math.min(a[0],b[0])-pad, X=Math.max(a[0],b[0])+pad;
  const z=Math.min(a[1],b[1])-pad, Z=Math.max(a[1],b[1])+pad;
  return !poly.every(p=>p.x<x) && !poly.every(p=>p.x>X) &&
    !poly.every(p=>p.z<z) && !poly.every(p=>p.z>Z);
}

// A mapped side/rear boundary takes precedence over an inferred setback.
// Clip to the actual line, then omit just its surveyed intervals below.
function constrain(poly,f,d,item,radius,barrier=false) {
  segments(item,(a,b)=>{
    if (!overlap(poly,a,b,barrier?1.8:radius)) return;
    const axis=towards(a,b,d);
    if (!axis) return;
    const limit=project(a,axis)-radius;
    if (f.o.some(p=>project(p,axis)>limit+.01)) return;
    if (barrier && Math.hypot(a[0]-b[0],a[1]-b[1])<1.6) return;
    poly=clip(poly,axis,limit,barrier?'mapped':'limit');
  });
  return poly;
}

const access = /^(service|driveway|footway|path|track|steps|cycleway|pedestrian)$/;
function isAccess(r) { return access.test(r.t); }

export function parcel(f,d,face,site,isHome) {
  const {nx,nz}=face;
  const side={x:nz,z:-nx}, out={x:nx,z:nz};
  const u=p=>value(p,side)-value(d,side), t=p=>value(p,out)-value(d,out);
  const pts=f.o.map(([x,z])=>({x,z}));
  const lo=Math.min(...pts.map(u)), hi=Math.max(...pts.map(u));
  const rear=Math.min(...pts.map(t)), nose=Math.max(...pts.map(t));
  if (rear< -28 || lo< -22 || hi>22) return;
  const seed=hash32('lot/'+f._id);
  const width=face.village && !face.compact ? 10.4 : 5.8;
  const left=lo-width-(seed%32)*.1, right=hi+width+((seed>>>6)%32)*.1;
  const back=Math.max(-36,rear-(face.compact ? 10 : 12)-((seed>>>12)%54)*.1);
  const corner=(s,v,edge)=>({...site.point(s,v),edge});
  if (!site.dividers) {
    site.dividers=[];
    site.maxDepth=Infinity;
    for (const [b,,layer] of site.obstacles) {
      if (layer!=='buildings' || b===f || !b.o || b.o.length>64 || !isHome(b)) continue;
      const line=divider(f,b,site.city);
      if (!line) continue;
      site.dividers.push({...line,id:b._id});
      // Leave turning space outside the gate even for back-row houses
      // whose approach ends at an oblique boundary with a neighbour.
      const direction=value(out,line.n);
      if (direction>.6) site.maxDepth=Math.min(site.maxDepth,(line.limit-value(d,line.n)-1.65)/direction);
    }
    site.dividers.sort((a,b)=>a.id-b.id);
  }
  if (face.depth>site.maxDepth && face.depth>0) {
    if (!face.village || site.maxDepth<.65) return;
    face.depth=site.maxDepth;
  }
  const {depth}=face;
  if (nose>depth+(face.village?5:.02)) return;
  let poly=[corner(left,depth,'side'),corner(right,depth,'street'),
    corner(right,back,'side'),corner(left,back,'back')];
  for (const line of site.dividers) {
    // A small jog in a party wall is closed by the building itself.
    // Exclude the overlapping part of both facades in cuts().
    if (line.gap< -3 || value(d,line.n)>line.limit-.55) return;
    poly=clip(poly,line.n,line.limit,line.id);
  }
  for (const [b,r,layer] of site.obstacles) {
    if (layer==='barriers' && b.p) poly=constrain(poly,f,d,b,0,true);
    else if (layer==='rails' || layer==='waterways' || layer==='water' && !b.pool ||
            layer==='paved' && !/parking|driveway/.test(b.t)) {
      if (b.o || b.p?.length>1) poly=constrain(poly,f,d,b,r+.12);
    }
  }
  for (const road of face.roads) {
    if (isAccess(road) && road!==face.road) {
      // An access ending in this lot gets a gate. For a track running
      // alongside the house, follow the bank instead of straddling it.
      if (near(road,d.x,d.z,Math.max(-rear,hi-lo)+12)) {
        const q=alongRoad(road,d.x,d.z);
        if (q.gap>2 && Math.abs(q.ux*nx+q.uz*nz)>.85 &&
            road.p.some(([x,z])=>t({x,z})<(/^(track|path)$/.test(road.t) ? -2 : rear+.5))) {
          poly=constrain(poly,f,d,road,(road.w??(road.d?4:2))*.5+.92);
        }
      }
      continue;
    }
    // Keep a cross street or a parallel lane behind the house outside
    // the lot. The precise pavement and parking widths are checked again.
    poly=constrain(poly,f,d,road,(road.w??(road.d?6:2))*.5+.38);
  }
  // Remove coincident corners introduced by clipping at a vertex.
  poly=poly.filter((b,i)=>distance(poly.at(i-1),b)>.035);
  const front=poly.findIndex(p=>p.edge==='street');
  if (front<0 || poly.length<3) return;
  const a=poly.at(front-1), b=poly[front];
  if (u(a)>-1.28 || u(b)<1.28) return;
  return {poly,front,u,t,lo,hi,rear};
}

// Intervals measured on a straight fence run. A sampled cut is extended
// to the last clear sample on each side so the post clears the obstacle.
export function cuts(a,b,site,face) {
  const len=distance(a,b), gaps=[];
  const dx=(b.x-a.x)/len, dz=(b.z-a.z)/len;
  const span=(lo,hi,kind)=>gaps.push({lo:Math.max(0,lo),hi:Math.min(len,hi),kind});
  function scan(test,kind) {
    const count=Math.ceil(len/.31), step=len/count;
    let start;
    for (let i=0;i<=count;i++) {
      if (test(a.x+dx*step*i,a.z+dz*step*i)) start??=i;
      else if (start!=null) { span((start-1)*step,i*step,kind); start=null; }
    }
    if (start!=null) span((start-1)*step,len,kind);
  }
  const mid=mix(a,b,.5);
  for (const [o,r,layer] of site.obstacles) {
    if (!near(o,mid.x,mid.z,len*.5+r+.25)) continue;
    if (layer==='barriers' && o.p) {
      segments(o,(l,h)=>{
        const s=(l[0]-a.x)*dx+(l[1]-a.z)*dz, e=(h[0]-a.x)*dx+(h[1]-a.z)*dz;
        if (Math.max(s,e)<-.15 || Math.min(s,e)>len+.15) return;
        const perpendicular=([x,z])=>(x-a.x)*dz-(z-a.z)*dx;
        if (Math.abs(perpendicular(l))<.13 && Math.abs(perpendicular(h))<.13) {
          span(Math.min(s,e),Math.max(s,e),'mapped');
        } else if (distPointToSegment(mid.x,mid.z,...l,...h)<len*.5+.6) {
          scan((x,z)=>distPointToSegment(x,z,...l,...h)<.14,'barrier');
        }
      });
      continue;
    }
    const wall=layer==='buildings';
    const radius=wall ? .18 : r;
    scan((x,z)=>near(o,x,z,radius),wall?'wall':'blocked');
  }
  for (const road of face.roads) {
    if (!near(road,mid.x,mid.z,len*.5+(road.w??6)*.5+9)) continue;
    const drive=isAccess(road) && road!==face.road;
    scan((x,z)=>(alongRoad(road,x,z)?.gap??Infinity)<(drive && road.d ? .76 : .27),
      drive ? road.d?'drive':'walk' : 'blocked');
  }
  return gaps;
}
