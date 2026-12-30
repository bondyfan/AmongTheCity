import { CHUNK } from './config.js';
import { district, OLD } from './czech-districts.js';
import { oldTownK } from './praguezone.js';
import { inRing } from './stores/footprint.js';
import { inSquare } from './town-squares.js';
import { forecourt } from './pardubice-square.js';
import { nearestSeg } from './roadsegments.js';

// Use the tile's own staging index, before it joins the streaming world.
// The same survey survives both building eviction and worker hand-off.
export function streetStyle(stage, stops, x, z) {
  // The Perner terminal straddles two map tiles. Keep the whole apron
  // from the station doors to the bus lanes in one municipal series.
  if (Math.abs(x-forecourt.x)<140 && z<forecourt.z && z>forecourt.z-76) return 'transit';
  for (const {p,t} of stops) {
    const r = t === 'station' ? 45 : 17;
    if ((p[0]-x)**2 + (p[1]-z)**2 < r*r) return 'transit';
  }
  let park = false, centre = oldTownK(x,z) >= .5;
  const hit = {};
  // Look across chunk seams, but never use a still-loading neighbour tile.
  for (let i=Math.floor((x-23)/CHUNK); i<=Math.floor((x+23)/CHUNK); i++) {
    for (let j=Math.floor((z-23)/CHUNK); j<=Math.floor((z+23)/CHUNK); j++) {
      const cell = stage.get(i+','+j);
      if (!cell) continue;
      for (const f of cell.paved) {
        if (f.t === 'platform' && inRing(f.o,x,z)) return 'transit';
      }
      for (const b of cell.buildings) {
        if (b._stopShelter || b._pernerShelter != null || b.t === 'train_station') {
          if (b.o.some(([a,c]) => (a-x)**2+(c-z)**2 < 16**2)) return 'transit';
        } else if (!centre && district(b) === OLD) {
          centre = b.o.some(([a,c]) => (a-x)**2+(c-z)**2 < 23**2);
        }
      }
      for (const g of cell.green) {
        if (!park && (g.t === 'park' || g.t === 'wood' || g.t === 'pitch') &&
            g.o && inRing(g.o,x,z) && !g.i?.some(o => inRing(o,x,z))) park = true;
      }
      if (!centre) for (const road of cell.roads) {
        if (road._square && inSquare(road._square,x,z,9)) { centre=true; break; }
        if (road.s !== 'cobble' || road.br || road.tun || !road.p) continue;
        nearestSeg(road,x,z,10,hit);
        if (hit.d < 10) { centre=true; break; }
      }
    }
  }
  return park ? 'park' : centre ? 'iron' : 'post';
}

export function* stampBins(stage, furniture, pois) {
  let stops, count=0;
  for (const f of furniture) {
    if (f.k !== 'bin') continue;
    stops ??= (pois ?? []).filter(p => p.t === 'station' || p.t === 'bus_stop' || p.t === 'tram_stop');
    f._bin = streetStyle(stage, stops, ...f.p[0]);
    if (++count % 32 === 0) yield;
  }
}
