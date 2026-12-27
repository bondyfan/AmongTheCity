import { fillPolygon, stampLine } from './grassmask.js';
// A world lattice gives overlapping map polygons and neighbouring clients
// the same sites. Clip large floodplain rings once per streamed cell.
import { CHUNK, LAYER_Y } from './config.js';
import { distPointToSegment, pointInPolygon } from './geo.js';
import { clipRingToRect } from './meshes.js';
import { ringDistance, wallDistance } from './tree-clearance.js';
import { treeRoads, inTreeRoad } from './tree-roads.js';
import { rnd } from './treeshapes.js';
import { maintained } from './brezuvky/site.js';

const STEP = 15, GRID = CHUNK / STEP;
const TAU = Math.PI * 2;
const forest = g => g.t === 'wood' || g.t === 'forest';

function clipped(features, box) {
  const rings = [];
  for (const f of features) {
    if (!f.o?.length) continue;
    const b=f._sbb;
    if (b && (b[0]>box[2] || b[1]>box[3] || b[2]<box[0] || b[3]<box[1])) continue;
    const o = clipRingToRect(f.o, ...box);
    if (o) rings.push({o, i:(f.i ?? []).map(h => clipRingToRect(h, ...box)).filter(Boolean)});
  }
  return rings;
}

function wooded(rings, x, z, pad) {
  for (const g of rings) {
    if (!pointInPolygon(x,z,g.o) || ringDistance(g.o,x,z,pad) < pad) continue;
    if (!g.i.some(h => pointInPolygon(x,z,h) || ringDistance(h,x,z,pad) < pad)) return true;
  }
  return false;
}

function clear(lines, x, z, pad) {
  for (const {p,w} of lines) {
    for (let j=1; j<p.length; j++) {
      const a=p[j-1], b=p[j], d=w+pad;
      if (x<Math.min(a[0],b[0])-d || x>Math.max(a[0],b[0])+d ||
          z<Math.min(a[1],b[1])-d || z>Math.max(a[1],b[1])+d) continue;
      if (distPointToSegment(x,z,a[0],a[1],b[0],b[1]) < d) return false;
    }
  }
  return true;
}

function neighbours(city,cx,cz,box) {
  const lines = [], obstacles = new Set(), seen = new Set();
  for (let i=cx-1; i<=cx+1; i++) for (let j=cz-1; j<=cz+1; j++) {
    const cell = city.chunkIndex.get(i+','+j);
    if (!cell) continue;
    for (const list of [cell.buildings,cell.paved,cell.water])
      for (const f of list ?? []) obstacles.add(f);
    for (const list of [cell.roads,cell.rails,cell.waterways,cell.brooks]) {
      for (const f of list ?? []) {
        if (!f.p || seen.has(f)) continue;
        seen.add(f);
        const w = list === cell.rails ? 3.3 : (f.w ?? 3)/2 + (list===cell.brooks ? 2 : f.d ? 3.1 : .7);
        lines.push({p:f.p,w});
      }
    }
  }
  return {lines, hard:clipped(obstacles,box)};
}

function floorAt(world,x,z) {
  const base = world.terrain.heightAt(x,z);
  return (world.heightAt?.(x,z,base,.35) ?? base) + LAYER_Y.green;
}

export function forestSites(world,cx,cz) {
  const {city, terrain} = world;
  const cell = city.chunkIndex.get(cx+','+cz);
  if (!cell?.green?.some(forest)) return [];
  const box = [cx*CHUNK-6,cz*CHUNK-6,(cx+1)*CHUNK+6,(cz+1)*CHUNK+6];
  const woods = clipped(cell.green.filter(forest),box);
  if (!woods.length) return [];
  const {lines,hard} = neighbours(city,cx,cz,box);
  const roads = treeRoads(city,cx,cz);
  const sites = [], trunks = [];
  for (let i=cx*GRID; i<(cx+1)*GRID; i++) for (let j=cz*GRID; j<(cz+1)*GRID; j++) {
    const seed = ((Math.imul(i,0x27d4eb2d) ^ Math.imul(j,0x165667b1))>>>0)%1000003;
    if (rnd(seed,1)>.55) continue;
    const x = STEP*(i+.22+.56*rnd(seed,2)), z = STEP*(j+.22+.56*rnd(seed,3));
    if (world.brezuvky && maintained(x,z)) continue;
    const r = .27+1.23*rnd(seed,4)**2;
    const pad = 2.2*r+.7;
    if (!wooded(woods,x,z,pad) || wallDistance(hard,x,z,pad)<pad || !clear(lines,x,z,pad)) continue;
    const y = floorAt(world,x,z), h = r*(.55+.72*rnd(seed,5));
    // The full radius must clear intersections and the wide outside of bends.
    if (roads && inTreeRoad(roads,{x,z,stand:true,base:y,radius:pad*2,height:h},null,terrain)) continue;
    if (world.antiStrike?.paved?.(x,z,pad) || world.antiStrike?.solid(x,y+.35,z) || world.trunks?.near(x,z,r+.1,y,trunks)) continue;
    const yaw = TAU*rnd(seed,6), rocks = [];
    function place(px,pz,base,rad,height,id) {
      // Fragments in a two metre outcrop follow the same grade. Ask for the
      // draped surface once per centre, local grade from the terrain field.
      const sx=rocks[0]?.sx ?? (terrain.heightAt(px+rad,pz)-terrain.heightAt(px-rad,pz))/(2*rad);
      const sz=rocks[0]?.sz ?? (terrain.heightAt(px,pz+rad)-terrain.heightAt(px,pz-rad))/(2*rad);
      if (!(sx*sx+sz*sz < .39) || !Number.isFinite(base)) return;
      rocks.push({x:px,y:base,z:pz,sx,sz,r:rad,h:height,
        depth:rad*(.66+.3*rnd(id,8)),yaw:yaw+.64*rnd(id,9),seed:id});
    }
    place(x,z,y,r,h,seed);
    if (!rocks.length) continue;
    // A slab sheds smaller fragments along its bedding. All of them fit
    // inside the clearance tested above, even on the downhill side.
    const count = 2+Math.floor(4*rnd(seed,10));
    for (let k=0; k<count; k++) {
      const id = seed + (k+1)*13571;
      const a = yaw + Math.PI*(k%2) + (rnd(id,11)-.5)*2.5;
      const d = r*(.8+.78*rnd(id,12)), radius = r*(.12+.4*rnd(id,13));
      const px=x+d*Math.cos(a), pz=z-d*Math.sin(a);
      const base = floorAt(world,px,pz);
      if (world.trunks?.near(px,pz,radius,base,trunks)) continue;
      place(px,pz,base,radius,radius*(.5+.55*rnd(id,14)),id);
    }
    const ferns=[];
    for (let k=0; k<1+Math.floor(2.7*r); k++) {
      const a=TAU*rnd(seed,15)+k*2.4;
      const d=r*(.84+.54*rnd(seed,21+k))+.14;
      const fx=x+Math.sin(a)*d, fz=z+Math.cos(a)*d;
      if (rocks.some(o=>(fx-o.x)**2+(fz-o.z)**2 < (.85*o.r)**2)) continue;
      const scale=.74+.65*rnd(seed,33+k);
      ferns.push({x:fx,z:fz,y:floorAt(world,fx,fz),yaw:a,scale,shade:.71+.46*rnd(seed,43+k)});
    }
    sites.push({x,z,rocks,ferns});
  }
  return sites;
}

// An orthophoto sees the tree tops, so take the ground classification
// from the polygons that also produced the trunks. Clip before scanning
// so large woods cost only the crossings in this cell.
export function woodMask(city,cx,cz) {
  const x=cx*CHUNK,z=cz*CHUNK,box=[x,z,x+CHUNK,z+CHUNK];
  const cell=city.chunkIndex.get(cx+','+cz);
  const woods=clipped(cell.green.filter(forest),box);
  if(!woods.length)return;
  const mask=new Uint8Array(CHUNK*CHUNK);
  for(const g of woods)fillPolygon(mask,x,z,g.o,g.i,255);
  const {lines,hard}=neighbours(city,cx,cz,box);
  for(const g of hard)fillPolygon(mask,x,z,g.o,g.i,0);
  for(const {p,w} of lines)stampLine(mask,x,z,p,w);
  return mask;
}
