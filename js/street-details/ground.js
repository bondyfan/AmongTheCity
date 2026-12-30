import { nearestSeg } from '../roadsegments.js';
import { bayAt, inZone, vergeAt } from '../streets.js';
import { pointInPolygon } from '../geo.js';
import { CHUNK } from '../config.js';
import { surfaceCell } from '../roadlevels.js';

const sizes={bench:1.04,shelter:2.1,bikerack:1.4,recycling:2.65,picnic:1.3,
  cabinet:1.4,locker:1.8,billboard:2.5,statue:.9,memorial:.95,cross:.69,bin:.44};

function touches(o,x,z,r) {
  if (pointInPolygon(x,z,o)) return true;
  for(let i=0,j=o.length-1;i<o.length;j=i++) {
    const [a,b]=o[j], [c,d]=o[i];
    if (x<Math.min(a,c)-r || x>Math.max(a,c)+r || z<Math.min(b,d)-r || z>Math.max(b,d)+r) continue;
    const dx=c-a,dz=d-b;
    const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz||1)));
    if ((x-a-t*dx)**2+(z-b-t*dz)**2<r*r) return true;
  }
  return false;
}

// Only the home cell has complete obstacle data in a meshing worker.
// Leave a strip at the seam. Roads and their parking bays can project
// further over the line, so include neighbouring road corridors too.
export function clear(cell,city,owner,x,z,r,chalk=false) {
  const edge=r+2.7;
  if (Math.abs(x-(Math.floor(x/CHUNK)+.5)*CHUNK)>CHUNK/2-edge ||
      Math.abs(z-(Math.floor(z/CHUNK)+.5)*CHUNK)>CHUNK/2-edge) return false;
  const ways=city ? surfaceCell(city,x,z) ?? cell : cell;
  const hit={};
  for (const road of ways.roads??[]) {
    if (!road.p || road.tun) continue;
    const half=(road.w??3)/2;
    const s=nearestSeg(road,x,z,half+6+r,hit);
    if(!Number.isFinite(hit.d)) continue;
    if(road.d) {
      const kerb=half+bayAt(road,s,hit.e);
      if(hit.d<kerb+.23+r) return false;
      // The short walks in pedestrian-walks.js also use inferred strips
      // beside a road, without a separate footway in the survey.
      if(chalk || !road._vg || inZone(road,s)) continue;
      const v=vergeAt(road,s,hit.e>0 ? 1 : 0);
      if(!v.u || v.t!==1 || v.w<1.45) continue;
      const path=kerb+Math.min(1.56,v.w*.6);
      const width=Math.min(.86,v.w*.4-.32);
      if(Math.abs(hit.d-path)<width+.18+r) return false;
    } else {
      const blocked=road.br || road.t==='steps' || road.t==='cycleway';
      // A pair can walk up to 1.06 m from the centre of a surveyed path.
      const lane=road.t==='footway'||road.t==='pedestrian'||road.t==='path';
      const gap=blocked ? half+.23 : chalk ? -r : lane ? 1.25 : Math.min(.61,half);
      if(hit.d<gap+r) return false;
    }
  }
  for(const list of [ways.rails,cell.barriers,cell.brooks]) for(const f of list??[]) {
    if (!f.p || f.tun) continue;
    const reach=r+(list===ways.rails ? 1.8 : list===cell.brooks ? (f.w??3)/2+.5 : .19);
    nearestSeg(f,x,z,reach,hit);
    if(hit.d<reach) return false;
  }
  for(const list of [cell.buildings,cell.water,cell.pools,cell.paved]) for(const f of list??[]) {
    if(!f.o || (list===cell.paved && f.t!=='parking')) continue;
    if(touches(f.o,x,z,r+(list===cell.buildings ? .65 : .16))) return false;
  }
  for(const list of [cell.trees,cell.furniture,cell.signs,cell.crossings]) for(const f of list??[]) {
    if(f===owner) continue;
    const [a,b]=f.p?.[0]??f;
    const gap=list===cell.crossings ? 2 : list===cell.trees ? 1.1 : sizes[f.k]??.36;
    if((a-x)**2+(b-z)**2<(gap+r)**2) return false;
  }
  return true;
}

// The generic standing field knows the kerbs and paths, but a small
// wrapper can disappear entirely below a surveyed plaza. Collect just
// the nearby upward triangles once per selected site, before furniture
// is appended. Heights in flat are final, heights in the street sink
// still need the same drape as meshes.js, except in its fixed ranges.
export function streetFloor(city,sink,flat,ortho) {
  const end=sink.mark();
  return {city,near(x,z,stand) {
    const surfaces=[];
    function gather(p,index,ox,oz,street=false) {
      const n=street ? end/3 : index?.length??p.length/3;
      const X=x-ox,Z=z-oz;
      let fixed=0;
      for(let i=0;i<n;i+=3) {
        const a=3*(index?index[i]:i), b=3*(index?index[i+1]:i+1), c=3*(index?index[i+2]:i+2);
        if (p[a]<X-3 && p[b]<X-3 && p[c]<X-3 || p[a]>X+3 && p[b]>X+3 && p[c]>X+3 ||
            p[a+2]<Z-3 && p[b+2]<Z-3 && p[c+2]<Z-3 || p[a+2]>Z+3 && p[b+2]>Z+3 && p[c+2]>Z+3) continue;
        const u=p[b]-p[a], v=p[b+2]-p[a+2], s=p[c]-p[a], t=p[c+2]-p[a+2], det=u*t-v*s;
        if(det>=-1e-7) continue;
        if(street) while(fixed<sink.fixed.length && sink.fixed[fixed+1]<=a) fixed+=2;
        const relative=street && !(sink.fixed[fixed]<=a);
        const y=k=>p[k+1]+(relative ? sink.ground.heightAt(p[k],p[k+2]) : 0);
        const y0=y(a);
        surfaces.push([p[a]+ox,p[a+2]+oz,t/det,-s/det,-v/det,u/det,y0,y(b)-y0,y(c)-y0]);
      }
    }
    for (const g of flat) gather(g.attributes.position.array,g.index?.array,0,0);
    if (ortho) {
      const g=ortho.geometry, o=ortho.userData.localGeom ? ortho.position : null;
      gather(g.attributes.position.array,g.index?.array,o?.x??0,o?.z??0);
    }
    gather(sink.pos,null,0,0,true);
    return (px,pz)=>{
      const level=stand.heightAt(px,pz);
      let best=-Infinity;
      for (const [a,b,c,d,e,f,y,u,v] of surfaces) {
        const dx=px-a,dz=pz-b,i=dx*c+dz*d,j=dx*e+dz*f;
        if(i<-.00001 || j<-.00001 || i+j>1.00001) continue;
        const h=y+u*i+v*j;
        if(h<=level+.4) best=Math.max(best,h);
      }
      // A street can be emitted whole by its neighbour. In that case
      // retain the paved height from standingOn.
      return best===-Infinity || best<level-.11 ? level : best;
    };
  }};
}

export function footing(sample,x,z,r,base) {
  const y=sample(x,z);
  if (!Number.isFinite(y) || Math.abs(y-base)>.24) return;
  let low=y,high=y;
  for(const [a,b] of [[-r,0],[r,0],[0,-r],[0,r]]) {
    const h=sample(x+a,z+b);
    low=Math.min(low,h);high=Math.max(high,h);
  }
  if(high-low<Math.min(.032,.009+r*.087)) return y;
}
