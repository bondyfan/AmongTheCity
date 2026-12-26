import { CHUNK } from './config.js';
import { fencePanel } from './fence-panel.js';

export const metalFence = f => f.p?.length > 1 && fencePanel(f)?.band < 2;

// A gate is a point, often on a continuous line. Keep it with the line so
// both sides of a streaming seam see the same opening, including in workers.
export function* markFenceGates(index,furniture) {
  let count=0;
  for (const gate of furniture) {
    if (gate.k !== 'gate' && gate.k !== 'liftgate') continue;
    if (++count%64===0) yield;
    const [x,z]=gate.p[0];
    const seen=new Set();
    for (let i=Math.floor((x-.8)/CHUNK); i<=Math.floor((x+.8)/CHUNK); i++)
      for (let j=Math.floor((z-.8)/CHUNK); j<=Math.floor((z+.8)/CHUNK); j++)
        for (const f of index.get(i+','+j)?.barriers ?? []) {
          if (seen.has(f) || !metalFence(f)) continue;
          seen.add(f);
          for (let k=1;k<f.p.length;k++) {
            const [a,b]=f.p[k-1], dx=f.p[k][0]-a, dz=f.p[k][1]-b;
            const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1)));
            if ((x-a-t*dx)**2+(z-b-t*dz)**2>.8**2) continue;
            (f._metalGates ??= []).push([x,z]);
            gate._openMetalGate=true;
            break;
          }
        }
  }
}

// Only actual at-grade crossings open a run. Keep parallel pavements,
// access roads behind the fence, overpasses and tunnels separate.
export function metalStreets(city,cx,cz) {
  const x=cx*CHUNK, z=cz*CHUNK, roads=new Set(), lines=[];
  for (let i=cx-1;i<=cx+1;i++) for (let j=cz-1;j<=cz+1;j++) {
    for (const r of city.chunkIndex.get(i+','+j)?.roads ?? []) {
      if (roads.has(r) || r.br || r.l || r.tunnel || !r.p) continue;
      roads.add(r);
      const width=r.d ? Math.max(2.4,(r.w??3.6)*.5+.45) : Math.max(1.05,(r.w??1.8)*.5+.15);
      for (let k=1;k<r.p.length;k++) {
        const [a,b]=r.p[k-1], [c,d]=r.p[k];
        if (Math.max(a,c)<x-12 || Math.min(a,c)>x+CHUNK+12 ||
            Math.max(b,d)<z-12 || Math.min(b,d)>z+CHUNK+12) continue;
        lines.push({a,b,dx:c-a,dz:d-b,width});
      }
    }
  }
  return {x,z,lines};
}

// Distances along one source edge. Clipping the common panel grid instead
// of re-spacing it keeps IDs and chunk ownership stable across openings.
export function metalOpenings(streets,f,x,z,ux,uz,length) {
  const gaps=[];
  for (const [a,b] of f._metalGates ?? []) {
    const s=(a-x)*ux+(b-z)*uz, d=(a-x)*uz-(b-z)*ux;
    if (Math.abs(d)>2.4 || s< -2.4 || s>length+2.4) continue;
    const w=Math.sqrt(2.4**2-d*d);
    gaps.push([s-w,s+w]);
  }
  for (const {a,b,dx,dz,width} of streets.lines) {
    const cross=ux*dz-uz*dx;
    if (Math.abs(cross)<1e-6) continue;
    const t=((a-x)*uz-(b-z)*ux)/cross;
    if (t< -1e-6 || t>1.000001) continue;
    const s=((a-x)*dz-(b-z)*dx)/cross;
    if (s< -1e-6 || s>length+1e-6) continue;
    const w=Math.min(9,width*Math.hypot(dx,dz)/Math.abs(cross));
    gaps.push([s-w,s+w]);
  }
  return gaps.sort((a,b)=>a[0]-b[0]);
}

export function metalPost(sink,x,y,z,ux,uz,height,color) {
  for (const [dx,dz] of [[ux,uz],[-uz,ux]]) for (const sign of [-.045,.045]) {
    const u=dx*sign, v=dz*sign, top=y+height+.06;
    sink.quad(x-u,y,z-v,x+u,y,z+v,x+u,top,z+v,x-u,top,z-v,color.r,color.g,color.b);
  }
}
