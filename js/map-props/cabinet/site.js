import { roadSegs, segmentNear } from '../../roadsegments.js';
import { bayAt, vergeAt } from '../../streets.js';

const space = {
  bench:1, shelter:2.2, bikerack:1.55, recycling:2, locker:1.65, vending:.65,
  charger:.62, billboard:2.65, picnic:1.25, lamp:.23,
};

// Project the whole roof onto the separating axis. A long double cabinet
// parallel to a wall only needs its half-depth behind it.
function clearance(dx,dz,c,s,hw,hd) {
  const d = Math.hypot(dx,dz);
  if (!d) return -Infinity;
  return d - (Math.abs(dx*c-dz*s)*hw + Math.abs(dx*s+dz*c)*hd)/d;
}

function clearLine(feature,x,z,c,s,hw,hd,margin,road) {
  if (!feature.p || feature.br || feature.tun) return true;
  const seg = roadSegs(feature);
  const reach = margin + hw+hd + (road ? (feature._bays ? 3 : 0) + 1.3 : 0);
  for (let i=0;i<seg.length;i+=10) {
    if (!segmentNear(seg,i,x,z,reach)) continue;
    const dx=seg[i+2], dz=seg[i+3], len=seg[i+4];
    const px=x-seg[i], pz=z-seg[i+1];
    const t=Math.max(0,Math.min(1,(px*dx+pz*dz)/(len*len || 1)));
    let gap = clearance(px-dx*t,pz-dz*t,c,s,hw,hd)-margin;
    if (road && feature.d) {
      const arc=seg[i+5]+t*len, side=px*dz-pz*dx>=0 ? 1 : -1;
      gap -= bayAt(feature,arc,side);
      if (gap < .22) return false;
      // On an inferred pavement keep the walking strip by the kerb clear.
      const verge=vergeAt(feature,arc,side>0 ? 1 : 0);
      if (verge.u && verge.t===1 && gap < Math.min(1.2,verge.w)) return false;
    } else if (gap < 0) return false;
  }
  return true;
}

// Test both containment and edge clearance, including the closing edge.
function clearRing(o,x,z,c,s,hw,hd) {
  let inside=false;
  for (let i=0,j=o.length-1;i<o.length;j=i++) {
    const [a,b]=o[j], [u,v]=o[i], dx=u-a, dz=v-b;
    if ((b>z)!==(v>z) && x < a+(z-b)*dx/dz) inside=!inside;
    const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz || 1)));
    const ex=x-a-dx*t, ez=z-b-dz*t;
    if (Math.abs(ex)<1 && Math.abs(ez)<1 && clearance(ex,ez,c,s,hw,hd)<.045) return false;
  }
  return !inside;
}

function free(cell,f,x,z,c,s,hw,hd,offset) {
  for (const r of cell.roads ?? []) {
    const half = r.d ? (r.w ?? 3)/2 : Math.max(.68,Math.min(1.2,(r.w ?? 1.6)/2));
    if (!clearLine(r,x,z,c,s,hw,hd,half,true)) return false;
  }
  for (const r of cell.rails ?? []) if (!clearLine(r,x,z,c,s,hw,hd,1.75,false)) return false;
  for (const b of cell.barriers ?? []) if (!clearLine(b,x,z,c,s,hw,hd,.13,false)) return false;
  for (const list of [cell.buildings,cell.water,cell.pools]) {
    for (const b of list ?? []) if (b.o && !clearRing(b.o,x,z,c,s,hw,hd)) return false;
  }
  for (const list of [cell.trees,cell.furniture,cell.signs,cell.crossings]) {
    for (const other of list ?? []) {
      if (other===f) continue;
      const p=other.p?.[0] ?? other;
      const dx=x-p[0], dz=z-p[1];
      if (Math.abs(dx)>4 || Math.abs(dz)>4) continue;
      if (other.k==='cabinet') {
        // A pair can both need a setback. Keep the two roofs on their
        // respective sides of the original bisector, independent of order.
        const ax=dx-s*offset, az=dz-c*offset, dist=Math.hypot(ax,az);
        if (dist<.01) {
          if (other.source && other.source<f?.source) return false;
          continue;
        }
        const projection=(ax*s+az*c)*offset/dist;
        if (clearance(ax,az,c,s,hw,hd)+projection<dist/2+.033) return false;
        continue;
      }
      const radius = list===cell.crossings ? 2.1 : list===cell.trees ? .4 : space[other.k] ?? .33;
      if (clearance(dx,dz,c,s,hw,hd)<radius) return false;
    }
  }
  return true;
}

// Prefer the survey point. Try short setbacks along the door normal only,
// never slide down the street or change the node that owns this mesh.
const offsets = [0,-.32,.32,-.64,.64,-.96,-1.24];
export function cabinetSite(x,y,z,h,w,d,f,cell,terrain) {
  const c=Math.cos(h), s=Math.sin(h), hw=w/2, hd=d/2;
  for (const offset of offsets) {
    const px=x+s*offset, pz=z+c*offset;
    if (cell && !free(cell,f,px,pz,c,s,hw,hd,offset)) continue;
    const level = offset && terrain ? terrain.heightAt(px,pz) : y;
    if (!Number.isFinite(level) || Math.abs(level-y)>.4) continue;
    let low=level, high=level;
    if (terrain) {
      for (const u of [-hw,hw]) for (const v of [-hd,hd]) {
        const a=terrain.heightAt(px+c*u+s*v,pz-s*u+c*v);
        low=Math.min(low,a);
        high=Math.max(high,a);
      }
    }
    if (high-low<=.35) {
      // Level doors, with concrete reaching into the downhill corner.
      return {x:px,y:Math.max(level,high-.065),z:pz,foot:low-.045};
    }
  }
  return null;
}
