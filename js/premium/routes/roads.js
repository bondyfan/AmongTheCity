import { CHUNK } from '../../config.js';
import { distPointToSegment } from '../../geo.js';

// Share the map's live spatial index. Panning never requests or retains 3D tiles.
export function features(city, kind, {x, z}, dx, dz) {
  const idx = city?.chunkIndex;
  if (!idx) return city?.[kind] ?? [];
  const found = new Set();
  for (let i = Math.floor((x-dx)/CHUNK); i <= Math.floor((x+dx)/CHUNK); i++) {
    for (let j = Math.floor((z-dz)/CHUNK); j <= Math.floor((z+dz)/CHUNK); j++) {
      const row = idx.get(i + ',' + j)?.[kind];
      if (row) for (const f of row) found.add(f);
    }
  }
  return found;
}

export function snapRoad(city, at, radius = 30) {
  let nearest = null, best = radius;
  const hit = {};
  for (const road of features(city, 'roads', at, radius, radius)) {
    if (road.d !== 1) continue;
    const p = road.p;
    for (let i = 1; i < p.length; i++) {
      const [x,z] = p[i-1], [u,v] = p[i];
      if (x === u && z === v) continue;
      const d = distPointToSegment(at.x, at.z, x, z, u, v, hit);
      if (d > best) continue;
      best = d;
      nearest = { x: Math.round(hit.x*10)/10, z: Math.round(hit.z*10)/10, street: road.n || 'Silnice' };
    }
  }
  return nearest;
}
