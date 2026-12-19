// Lay a set of disjoint paving rectangles on the triangles that will actually
// be drawn, after the road cuts and water holes. A clipped vertex stays on the
// plane of its parent. No independent height samples or alternative diagonals.
import { CHUNK, LAYER_Y } from './config.js';

function split(poly, axis, bound, sign) {
  const out = [];
  let a = poly[poly.length - 1], da = sign * (a[axis] - bound);
  for (const b of poly) {
    const db = sign * (b[axis] - bound);
    if (da * db < 0) {
      const t = da / (da - db);
      const v = [a[0] + (b[0]-a[0])*t, a[1] + (b[1]-a[1])*t, a[2] + (b[2]-a[2])*t];
      v[axis] = bound;
      out.push(v);
    }
    if (db >= 0) out.push(b);
    a = b; da = db;
  }
  return out;
}

// The bins are local to this generator and hold only the rectangles.
// Cost is bounded by the base mesh and the number of edges it crosses.
export function* pavingBed(base, ox, oz, x0, z0, patches) {
  if (!base || !patches.length) return;
  const step = 8, n = Math.ceil(CHUNK / step);
  const bins = new Array(n*n);
  const bin = a => Math.max(0, Math.min(n-1, Math.floor(a/step)));
  for (const item of patches) {
    const {rect:r} = item;
    for (let j=bin(r.z0-z0); j<=bin(r.z1-z0); j++)
      for (let i=bin(r.x0-x0); i<=bin(r.x1-x0); i++) (bins[j*n+i] ??= []).push(item);
  }
  const p = base.attributes.position, idx = base.index?.array;
  const size = idx?.length ?? p.count, dy = LAYER_Y.inferred;
  for (let k=0; k<size; k+=3) {
    if (k % 768 === 0) yield;
    const a=idx ? idx[k] : k, b=idx ? idx[k+1] : k+1, c=idx ? idx[k+2] : k+2;
    const ax=p.getX(a)+ox, bx=p.getX(b)+ox, cx=p.getX(c)+ox;
    const az=p.getZ(a)+oz, bz=p.getZ(b)+oz, cz=p.getZ(c)+oz;
    const l=Math.min(ax,bx,cx), h=Math.max(ax,bx,cx), t=Math.min(az,bz,cz), u=Math.max(az,bz,cz);
    // Ignore any vertical wall or folded back face along a quay.
    if ((bz-az)*(cx-ax)-(bx-ax)*(cz-az) <= 1e-8) continue;
    const i0=bin(l-x0), i1=bin(h-x0), j0=bin(t-z0), j1=bin(u-z0);
    for (let j=j0; j<=j1; j++) for (let i=i0; i<=i1; i++) {
      const list=bins[j*n+i];
      if (!list) continue;
      for (const item of list) {
        if (item.last === k) continue;
        item.last = k;
        const {rect:r, out} = item;
        if (l>=r.x1 || h<=r.x0 || t>=r.z1 || u<=r.z0) continue;
        const ay=p.getY(a)+dy, by=p.getY(b)+dy, cy=p.getY(c)+dy;
        if (l>=r.x0 && h<=r.x1 && t>=r.z0 && u<=r.z1) {
          out.push(ax,ay,az,bx,by,bz,cx,cy,cz);
          continue;
        }
        let poly=[[ax,ay,az],[bx,by,bz],[cx,cy,cz]];
        if (l<r.x0) poly=split(poly,0,r.x0,1);
        if (h>r.x1 && poly.length) poly=split(poly,0,r.x1,-1);
        if (t<r.z0 && poly.length) poly=split(poly,2,r.z0,1);
        if (u>r.z1 && poly.length) poly=split(poly,2,r.z1,-1);
        for (let v=2; v<poly.length; v++) out.push(...poly[0],...poly[v-1],...poly[v]);
      }
    }
  }
}
