import { chunkKey, distPointToSegment, pointInPolygon } from '../../geo.js';
import { bayAt, vergeAt } from '../../streets.js';
import { kerbRows, rowPlace } from '../../kerbrows.js';
import { bayPositions, fits, nearbyBays } from './parking.js';

function nearLine(points, x, z, gap, closed = false) {
  if (!points?.length) return false;
  for (let i = closed ? 0 : 1, j = closed ? points.length-1 : 0; i < points.length; j = i++) {
    const [a,b] = points[j], [u,v] = points[i];
    if (distPointToSegment(x,z,a,b,u,v) < gap) return true;
  }
  return false;
}

function occupied(area, x, z, gap) {
  if (!area.o?.length) return false;
  if (nearLine(area.o,x,z,gap,true)) return true;
  if (!pointInPolygon(x,z,area.o)) return false;
  return !area.i?.some(hole => pointInPolygon(x,z,hole) && !nearLine(hole,x,z,gap,true));
}

function blocked(cell, x, z, gap) {
  return cell.buildings?.some(b => !(b.y > 2.4) && occupied(b,x,z,gap)) ||
    cell.water?.some(w => occupied(w,x,z,gap)) || cell.pools?.some(w => occupied(w,x,z,gap)) ||
    cell.barriers?.some(b => nearLine(b.p,x,z,gap+.1)) ||
    cell.rails?.some(r => !r.br && !r.tu && nearLine(r.p,x,z,gap+1.9));
}

// Road widening in geo.js can leave the surveyed kerb under asphalt. Allow
// one outward correction on that same side, then repeat all clearance tests.
function onWay(cell, x, z, gap, alternative) {
  const q = {};
  for (const r of cell.roads ?? []) {
    if (r.br || r.tu || !r.p) continue;
    const half = (r.w ?? (r.d ? 6 : 2))*.5;
    let run = 0;
    for (let i = 1; i < r.p.length; i++) {
      const [a,b] = r.p[i-1], [u,v] = r.p[i];
      const d = distPointToSegment(x,z,a,b,u,v,q);
      const len = Math.hypot(u-a,v-b);
      let reach = half + gap + (r.d ? .25 : .1);
      if (r.d && d < reach+6) {
        const side = (x-a)*(v-b) >= (z-b)*(u-a) ? 1 : -1;
        const arc = run+len*q.t, bay = bayAt(r,arc,side);
        const row = kerbRows(r).find(row => row.e === side);
        const cars = row ? (row.tagged ? rowPlace(r,row).need : .95) : 0;
        const walk = vergeAt(r,arc,side>0 ? 1 : 0);
        const path = walk.u && walk.t === 1 ? Math.min(walk.w,1.2) : 0;
        reach += Math.max(bay+path,cars);
      }
      if (d < reach) {
        const shift = reach-d+.04;
        if (alternative && d > .6 && d >= half-(r.d ? .9 : .1) && shift <= 1.85) {
          alternative(x+(x-q.x)*shift/d,z+(z-q.z)*shift/d);
        }
        return true;
      }
      run += len;
    }
  }
  return false;
}

const clearance = { bench:1, shelter:2.6, recycling:2.8, locker:1.55, billboard:2.8, bikerack:1.3 };
function crowded(cell, x, z, gap, f, shift) {
  const close = (point,r) => point && Math.hypot(point[0]-x,point[1]-z) < gap+r;
  if (cell.trees?.some(t => close(t.p?.[0] ?? t,.5)) ||
      cell.signs?.some(s => close(s.p?.[0],.35)) ||
      cell.crossings?.some(c => close(c.p?.[0],2.2))) return true;
  for (const other of cell.furniture ?? []) {
    if (other === f || (f?._id != null && f._id === other._id)) continue;
    if (other.k === 'charger') {
      // Neighbours can also move to a bumper. Give each half the free space.
      if (close(other.p?.[0],.55+shift)) return true;
    } else if (close(other.p?.[0],clearance[other.k] ?? .5)) return true;
  }
  return false;
}

export function chargerSite(x,y,z,h,f,cell,terrain,half,front) {
  const meta = f?.meta;
  if (/^(yes|true|1|room|area|corridor)$/i.test(meta?.indoor) ||
      /^(indoor|indoors|inside|underground|underwater|roof|rooftop)$/i.test(meta?.location) ||
      (meta?.building && !/^(no|roof|canopy|carport)$/i.test(meta.building))) return;
  if (![x,y,z,h].every(Number.isFinite)) return;
  if (!cell) return {x,y,z,h};
  // Never rescue a point inside a building by moving it to a nearby bay.
  if (blocked(cell,x,z,0)) return;
  const bays = nearbyBays(cell,x,z);
  const poses = bayPositions(bays,x,z,h,f?.a != null || !!meta?.direction);
  const gap = half+.24; // cable at the shoulder and plug at the front
  for (const p of poses) {
    const shift = Math.hypot(p.x-x,p.z-z);
    if (!fits(bays,p.x,p.z,p.h,half+.18,front+.21)) continue;
    if (shift && (!terrain?.heightAt || chunkKey(x,z) !== chunkKey(p.x,p.z) ||
        blocked(cell,(p.x+x)*.5,(p.z+z)*.5,shift*.5))) continue;
    if (onWay(cell,p.x,p.z,gap,shift ? null : (x,z)=>poses.push({x,z,h:p.h}))) continue;
    if (blocked(cell,p.x,p.z,gap) || crowded(cell,p.x,p.z,gap,f,shift)) continue;
    p.y = shift ? terrain.heightAt(p.x,p.z) : y;
    if (!Number.isFinite(p.y) || Math.abs(p.y-y) > .42) continue;
    if (terrain?.heightAt) {
      const c = Math.cos(p.h), s = Math.sin(p.h);
      let low = p.y, high = p.y;
      for (const u of [-half,half]) for (const v of [-front,front]) {
        const level = terrain.heightAt(p.x+c*u+s*v,p.z-s*u+c*v);
        low = Math.min(low,level); high = Math.max(high,level);
      }
      if (!(high-low <= .18)) continue;
      p.y = (high+low)*.5;
    }
    return p;
  }
}
