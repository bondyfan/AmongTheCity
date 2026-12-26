// The same nearby solid walls intercept the headlights and the short
// segment between a street lamp and a windscreen. Only visit a feature
// once where chunks overlap. Bounds follow the streamed feature lifetime.
import { CHUNK } from './config.js';
import { fencePanel } from './fence-panel.js';

const boxes = new WeakMap(), seen = new Set();
const wallHeights = { fence:1.7, wall:2, retaining:1.4, citywall:4.5, noise:3.2, jersey:.9 };
function nearby(f, pts, x, z, r) {
  let box = f._bb ?? boxes.get(pts);
  if (!box) {
    let minX=Infinity, minZ=Infinity, maxX=-Infinity, maxZ=-Infinity;
    for (const [px,pz] of pts) {
      minX=Math.min(px,minX); minZ=Math.min(pz,minZ);
      maxX=Math.max(px,maxX); maxZ=Math.max(pz,maxZ);
    }
    boxes.set(pts, box={minX,minZ,maxX,maxZ});
  }
  if (box.minX>x+r || box.maxX<x-r || box.minZ>z+r || box.maxZ<z-r || seen.has(f)) return false;
  seen.add(f);
  return true;
}

export function lightBlockers(world,x,z,r,visit) {
  const cells = world.city?.chunkIndex;
  if (!cells) return false;
  let hit = false;
  outer: for (let i=Math.floor((x-r)/CHUNK); i<=Math.floor((x+r)/CHUNK); i++)
    for (let j=Math.floor((z-r)/CHUNK); j<=Math.floor((z+r)/CHUNK); j++) {
      const cell = cells.get(i+','+j);
      if (!cell) continue;
      for (const b of cell.buildings ?? []) {
        if (!b.o?.length || !nearby(b,b.o,x,z,r) || world.interiors?.models?.get(b._id)?.damaged) continue;
        const base = world._base?.(b) ?? 0;
        const bottom = base+(b.y || 0), top = base+b.h;
        if (visit(b.o,true,bottom,top)) { hit=true; break outer; }
        for (const hole of b.i ?? []) {
          if (hole.length && visit(hole,true,bottom,top)) { hit=true; break outer; }
        }
      }
      for (const wall of cell.barriers ?? []) {
        if (!wall.p?.length || wall.se || wall.k==='handrail' || wall.k==='guard' ||
            !nearby(wall,wall.p,x,z,r)) continue;
        // The beam mask has one depth per ray. Treat the mostly open wire
        // and bar panels like the existing chain-link tag, even on old tiles.
        if (wall.k==='fence' && fencePanel(wall)?.band<2) continue;
        const a = wall.p[0], base = world.terrain?.heightAt?.(a[0],a[1]) ?? 0;
        if (visit(wall.p,false,base,base+(wall.h ?? wallHeights[wall.k] ?? 2))) {
          hit=true; break outer;
        }
      }
    }
  seen.clear();
  return hit;
}
