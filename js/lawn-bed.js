// Cut surveyed ground cover out of the same triangles that carry inferred paving.
// Interpolating two separately tessellated surfaces even a few centimetres
// apart lets their chords cross on a road shoulder. Work in the bed's frame
// so cut slopes, holes and the seam with the next chunk all survive.
import { CHUNK, LAYER_Y } from './config.js';
import { ShapeUtils, Vector2 } from 'three';

const STEP = 8, N = CHUNK / STEP;
const bin = x => Math.max(0, Math.min(N-1, Math.floor(x/STEP)));
const side = (a,b,p) => (b[2]-a[2])*(p[0]-a[0]) - (b[0]-a[0])*(p[2]-a[2]);

function clip(points, a, b) {
  const out = [];
  let p = points.at(-1), d = side(a,b,p);
  for (const q of points) {
    const e = side(a,b,q);
    if (d*e < 0) {
      const t = d/(d-e);
      out.push([p[0]+t*(q[0]-p[0]), p[1]+t*(q[1]-p[1]), p[2]+t*(q[2]-p[2])]);
    }
    if (e >= 0) out.push(q);
    p = q; d = e;
  }
  return out;
}

const contour = ring => ring.map(([x,z])=>new Vector2(x,-z));

// Index the smaller plan rather than copying the terrain for each lawn.
export function* lawnBed(base, ox, oz, x0, z0, lawns) {
  if (!base || !lawns.length) return;
  const bins = new Array(N*N);
  for (const lawn of lawns) {
    const outer=contour(lawn.o), holes=(lawn.i ?? []).filter(h=>h.length>=3).map(contour);
    const indices=ShapeUtils.triangulateShape(outer,holes);
    const vertices=outer.concat(...holes).map(v=>[v.x,0,-v.y]);
    for (const [ia,ib,ic] of indices) {
      const a=vertices[ia], b=vertices[ib], c=vertices[ic];
      if (side(a,b,c)<=1e-8) continue;
      const l=Math.min(a[0],b[0],c[0]), r=Math.max(a[0],b[0],c[0]);
      const t=Math.min(a[2],b[2],c[2]), u=Math.max(a[2],b[2],c[2]);
      if (r<=x0 || l>=x0+CHUNK || u<=z0 || t>=z0+CHUNK) continue;
      const tri={a,b,c,l,r,t,u,last:-1,out:lawn.out,lift:lawn.lift ?? LAYER_Y.green};
      for (let j=bin(t-z0); j<=bin(u-z0); j++)
        for (let i=bin(l-x0); i<=bin(r-x0); i++) (bins[j*N+i] ??= []).push(tri);
    }
  }
  const p=base.attributes.position, idx=base.index?.array;
  const vertex = i => [p.getX(i)+ox,p.getY(i),p.getZ(i)+oz];
  const size=idx?.length ?? p.count;
  for (let k=0; k<size; k+=3) {
    if (k%768===0) yield;
    const a=idx ? idx[k] : k, b=idx ? idx[k+1] : k+1, c=idx ? idx[k+2] : k+2;
    const l=Math.min(p.getX(a),p.getX(b),p.getX(c))+ox, r=Math.max(p.getX(a),p.getX(b),p.getX(c))+ox;
    const t=Math.min(p.getZ(a),p.getZ(b),p.getZ(c))+oz, u=Math.max(p.getZ(a),p.getZ(b),p.getZ(c))+oz;
    let face;
    for (let j=bin(t-z0); j<=bin(u-z0); j++) for (let i=bin(l-x0); i<=bin(r-x0); i++) {
      const entries=bins[j*N+i];
      if (!entries) continue;
      for (const f of entries) {
        if (f.last===k || f.r<=l || f.l>=r || f.u<=t || f.t>=u) continue;
        f.last=k;
        face ??= [vertex(a),vertex(b),vertex(c)];
        let poly=clip(face,f.a,f.b);
        if (poly.length>2) poly=clip(poly,f.b,f.c);
        if (poly.length>2) poly=clip(poly,f.c,f.a);
        for (let n=2; n<poly.length; n++) {
          const A=poly[0], B=poly[n-1], C=poly[n];
          if (side(A,B,C)>1e-8) f.out.push(A[0],A[1]+f.lift,A[2],
            B[0],B[1]+f.lift,B[2],C[0],C[1]+f.lift,C[2]);
        }
      }
    }
  }
}
