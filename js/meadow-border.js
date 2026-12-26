// The map indexes centrelines, but a carriageway, railway ballast or
// woodland boundary can extend through a cell seam. Only extend the mask,
// never the mesh owners. Reuse the same survey in both grass rings.
import { CHUNK } from './config.js';
import { bounds } from './roadlevels.js';
import { FIELD, PASTURE } from './meadow.js';

export function meadowBorders(index,i,j,cell) {
  const roads=new Set(cell.roads), rails=new Set(cell.rails);
  const sides=new Set(), stops=new Set();
  const x=i*CHUNK,z=j*CHUNK;
  for(let di=-1;di<=1;di++) for(let dj=-1;dj<=1;dj++) {
    const c=index.get((i+di)+','+(j+dj));
    if (!c) continue;
    for (const list of [c.roads,c.rails]) for (const r of list ?? []) {
      if (!r.p?.length) continue;
      const seen=list===c.roads ? roads : rails;
      if (seen.has(r)) continue;
      const b=bounds(r), reach=list===c.rails ? 5 : (r.w??3)*.5+12;
      if (b[0]<=x+CHUNK+reach && b[1]<=z+CHUNK+reach && b[2]>=x-reach && b[3]>=z-reach)
        seen.add(r);
    }
    for(const g of c.green ?? []) if(g.t==='wood' || g.t==='forest') sides.add(g);
    for(const p of c.pois ?? []) if(p.t==='bus_stop' && p.p) stops.add(p);
  }
  return {roads,rails,sides,stops};
}

// Stamp on a spare mask with the existing corridor rasteriser. A single
// bit for shade is enough: local variation softens the transition.
export function* meadowMargins(m,x,z,border,cell,stamp) {
  const fields=m.includes(FIELD);
  if(fields || m.includes(PASTURE)) for(const g of border.sides) {
    if(!g.o?.length) continue;
    yield;
    m.woodEdge ??= new Uint8Array(m.length).fill(1);
    for (const ring of [g.o,...(g.i??[])]) {
      if (!ring.length) continue;
      stamp(m.woodEdge,x,z,ring,5);
      stamp(m.woodEdge,x,z,[ring.at(-1),ring[0]],5);
    }
  }
  if(fields) for(const g of cell.green) {
    if(!g.o?.length || (g.t!=='grass' && g.t!=='farmland' && g.t!=='meadow')) continue;
    yield;
    m.bank ??= new Uint8Array(m.length).fill(1);
    stamp(m.bank,x,z,g.o,1.9);
    stamp(m.bank,x,z,[g.o.at(-1),g.o[0]],1.9);
  }
  for(const p of border.stops) stamp(m,x,z,[p.p,p.p],2.65);
  // A cell centre can lie .71 m outside a wall while a jittered root
  // lies inside. Leave clearance for the shoulder of the foreground fan.
  for(const list of [cell.buildings,cell.paved,cell.water]) for(const g of list) {
    if(!g.o?.length || (g.t==='yard' && !g.s)) continue;
    yield;
    stamp(m,x,z,g.o,1.18);
    stamp(m,x,z,[g.o.at(-1),g.o[0]],1.18);
  }
}
