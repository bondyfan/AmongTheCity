import { ShapeUtils, Vector2 } from 'three';
import { distPointToSegment } from '../geo.js';

export function bounds({o}) {
  const x = o.map(p=>p[0]), z = o.map(p=>p[1]);
  return [Math.min(...x),Math.min(...z),Math.max(...x),Math.max(...z)];
}

export function distance([a,b,c,d],x,z) {
  return Math.hypot(Math.max(a-x,0,x-c),Math.max(b-z,0,z-d));
}

const lerp = (a,b,t) => a.map((v,i)=>v+(b[i]-v)*t);

// On low banks give only the landing a finer grid, shared by its top
// and its sides. A long marina keeps the normal spacing beyond the ramp.
function* divisions(lo,hi,step,shift=0,near) {
  for (let k=Math.floor((lo-shift)/step); k*step+shift<hi; k++) {
    const start=k*step+shift;
    const n=near!==undefined && Math.abs(start+step/2-near)<3 ? 6 : 1;
    for (let i=0;i<n;i++) {
      const v=start+i*step/n;
      if (v>lo+1e-7 && v<hi-1e-7) yield v;
    }
  }
}

// Split the triangulated survey on a common lattice. This keeps both sides
// of every edge, including the fascia below it, on the same height profile.
function slice(poly,axis,step,emit,shift=0,near) {
  const values = poly.map(p=>p[axis]);
  for (const cut of divisions(Math.min(...values),Math.max(...values),step,shift,near)) {
    const lo = [], hi = [];
    let a = poly.at(-1);
    for (const b of poly) {
      if ((a[axis]<cut && b[axis]>cut) || (a[axis]>cut && b[axis]<cut)) {
        const p = lerp(a,b,(cut-a[axis])/(b[axis]-a[axis]));
        lo.push(p); hi.push(p);
      }
      if (b[axis]<=cut) lo.push(b);
      if (b[axis]>=cut) hi.push(b);
      a=b;
    }
    emit(lo);
    poly=hi;
  }
  emit(poly);
}

function rim(ring,step,bank,near) {
  const points=[];
  for (let i=0;i<ring.length;i++) {
    const a=ring[i], b=ring[(i+1)%ring.length], cuts=[0];
    for (let j=0;j<2;j++) {
      const l=Math.min(a[j],b[j]), h=Math.max(a[j],b[j]);
      for (const v of divisions(l,h,step,bank[j],near?.[j])) cuts.push((v-a[j])/(b[j]-a[j]));
    }
    for (const t of cuts.sort((a,b)=>a-b)) points.push(lerp(a,b,t));
  }
  return points;
}

function dryDistance(waters,x,z) {
  if (waters.at(x,z)) return 0;
  let d=1;
  for (const part of waters.local?.(x,z)?.parts??[]) {
    for (const ring of [part.o,...(part.i??[])]) {
      let a=ring.at(-1);
      for (const b of ring) {
        d=Math.min(d,distPointToSegment(x,z,a[0],a[1],b[0],b[1]));
        a=b;
      }
    }
  }
  return d;
}

export function makeDeck(rec, waters) {
  const {terrain}=waters.world, w=waters.at(...rec.wet);
  if (!w || w.pool || !terrain.ready(...rec.wet) || !rec.o.every(p=>terrain.ready(...p))) return null;
  const rings=[rec.o,...(rec.i??[])], points=rings.flat();
  const vectors=rings.map(r=>r.map(([x,z])=>new Vector2(x,z)));
  const faces=ShapeUtils.triangulateShape(vectors[0],vectors.slice(1));
  if (!faces.length) return null;
  const step = 2.4;
  const lift=rec.floating ? .35 : rec.material==='concrete' ? .53 : .43;
  const near=waters.level(w,...rec.bank)+lift>terrain.heightAt(...rec.bank)+.29 ? rec.bank : undefined;
  // Align the grid with the surveyed first step. Even a narrow ramp then
  // contains a real vertex at the bank instead of spanning it diagonally.
  const rims=rings.map(r=>rim(r,step,rec.bank,near));
  const dry=[rec.bank,...rims.flat().filter(p=>!waters.at(...p))];
  const shore=dry.map(([x,z])=>[x,z,terrain.heightAt(x,z)+.155]);
  // Do not drape the planks over the uncut DMR grid inside a pond. A short
  // gangway falls away from each real bank to the local pool or river level.
  function vertex([x,z]) {
    const level=waters.level(w,x,z);
    let y=level+lift;
    for (const [a,b,h] of shore) {
      const d=Math.hypot(a-x,b-z);
      y=Math.max(y,h-.32*d);
    }
    // At some ponds the 20 m height grid places the dry lip below the
    // water. Ease the landward end down to ankle height on dry ground,
    // keeping the entire wet end clear of the surface.
    if (near && Math.hypot(x-near[0],z-near[1])<4) {
      const d=dryDistance(waters,x,z);
      y-=Math.max(0,y-terrain.heightAt(x,z)-.155)*Math.min(1,d/.63);
    }
    return [x,z,y,level];
  }
  const triangles=[];
  for (const f of faces) slice(f.map(i=>points[i]),0,step,strip=>{
    slice(strip,1,step,poly=>{
      if (poly.length<3) return;
      const p=poly.map(vertex);
      for (let i=2;i<p.length;i++) {
        const a=p[0], b=p[i-1], c=p[i];
        const det=(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1]);
        if (Math.abs(det)>1e-8) triangles.push({a,b,c,det});
      }
    },rec.bank[1],near?.[1]);
  },rec.bank[0],near?.[0]);
  return {rec,box:bounds(rec),triangles,rims:rims.map(r=>r.map(vertex))};
}

// The exact rendered triangles support the feet, independent of graphics
// settings. No pad for a walker: the first step past an edge enters water.
export function deckY(deck,x,z) {
  const box=deck.box;
  if (x<box[0] || z<box[1] || x>box[2] || z>box[3]) return -Infinity;
  for (const {a,b,c,det} of deck.triangles) {
    const u=((x-a[0])*(c[1]-a[1])-(z-a[1])*(c[0]-a[0]))/det;
    if (u< -1e-6 || u>1.000001) continue;
    const v=((z-a[1])*(b[0]-a[0])-(x-a[0])*(b[1]-a[1]))/det;
    if (v>=-1e-6 && u+v<=1.000001) return a[2]+u*(b[2]-a[2])+v*(c[2]-a[2]);
  }
  return -Infinity;
}

export function touches(deck,x,z,pad) {
  if (distance(deck.box,x,z)>pad) return false;
  if (Number.isFinite(deckY(deck,x,z))) return true;
  for (const ring of deck.rims) {
    let a=ring.at(-1);
    for (const b of ring) {
      if (distPointToSegment(x,z,a[0],a[1],b[0],b[1])<=pad) return true;
      a=b;
    }
  }
  return false;
}

// A close plank is cut from its support triangle. The shallow bevel occupies
// only its outer few millimetres, leaving the collision surface continuous.
export function boards(triangle, emit) {
  slice(triangle,3,1,poly=>{
    if (poly.length<3) return;
    const k=Math.floor(poly.reduce((s,p)=>s+p[3],0)/poly.length);
    slice(poly,3,1,part=>{
      if (part.length<3) return;
      emit(part.map(([x,z,y,u,v])=>[x,z,y-(u<=k+1e-6 ? .006 : 0),u,v]),k);
    },.055);
  });
}
