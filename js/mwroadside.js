// A motorway noise wall follows its carriageway over an embankment or deck.
// A wall crossing the road below the bridge keeps its own ground height.
import { nearestOnWay, pointOn } from './corridorgeom.js';
import { deckY } from './mwplan.js';
import { CHUNK } from './config.js';

export const WALL_REACH = 16;

// Road bridge railings are also mapped as see-through fences, often
// without a height. The deck supplies its own railing above the street.
function possibleRailing(wall) {
  return wall.k === 'fence' && wall.se && (wall.h == null || wall.h <= 1.4);
}

export function bridgeFenceSpans(city, wall) {
  if (!possibleRailing(wall) || !wall._home) return null;
  const [x, z] = wall._home.split(',').map(Number);
  const spans = new Set();
  const visit = key => {
    const cell = city.chunkIndex.get(key);
    for (const r of cell?.roads ?? []) {
      if (!r.br) continue;
      if (r.t === 'cycleway' || r.t === 'footway' || r.t === 'path') {
        if (wall.h <= 1.4) spans.add(r);
      } else if (r.d) spans.add(r);
    }
  };
  for (let i = x - 1; i <= x + 1; i++) for (let j = z - 1; j <= z + 1; j++) visit(i + ',' + j);
  if (longRailing(wall)) wallRoadCells(wall, new Set(), city).forEach(visit);
  return spans;
}

// Short fences fit the regular 3x3 chunk neighbourhood. For longer ones
// send only additional cells containing a bridge to the meshing worker.
export function longRailing(wall) {
  if (!possibleRailing(wall) || !wall._home) return false;
  const [x, z] = wall._home.split(',').map(Number);
  const cx = (x + .5) * CHUNK, cz = (z + .5) * CHUNK, edge = 1.5 * CHUNK - WALL_REACH;
  return wall.p.some(([u, v]) => Math.abs(u - cx) >= edge || Math.abs(v - cz) >= edge);
}

// A bridge ribbon already owns the guard rail along each edge. Match by
// direction AND lateral position so the crossing road keeps its own rails.
export function bridgeParapet(roads, x, z, tx, tz) {
  for (const r of roads) {
    const q = nearestOnWay(r, x, z);
    if (!r.d && (r.t === 'cycleway' || r.t === 'footway' || r.t === 'path')) {
      if (Math.abs(q.tx * tx + q.tz * tz) > .98 && Math.abs(q.d - r.w / 2) <= .9) return true;
      continue;
    }
    if (Math.abs(q.tx * tx + q.tz * tz) < 0.88 || q.d > r.w / 2 + 2.5) continue;
    const p = pointOn(r, q.s);
    const offset = Math.abs((x - p.x) * q.tz - (z - p.z) * q.tx);
    if (Math.abs(offset - r.w / 2) <= 2.5) return true;
  }
  return false;
}

export function roadsideLevel(roads, x, z, tx, tz, terrain) {
  let best = WALL_REACH, support = null, station = 0;
  for (const road of roads ?? []) {
    if (road.t !== 'motorway' && road.t !== 'motorway_link') continue;
    const q = nearestOnWay(road, x, z);
    if (Math.abs(q.tx * tx + q.tz * tz) < 0.88 || q.d > best) continue;
    if (q.d === best && support && support._id < road._id) continue;
    support = road;
    best = q.d;
    station = q.s;
  }
  return support ? deckY(support, station, x, z, terrain) : terrain.heightAt(x, z);
}

// Include road cells on the far side of a cell boundary from the wall. The
// worker needs the same roads as the main-thread mesh even on long OSM ways.
export function wallRoadCells(wall, keys, city) {
  const p = wall.p, step = 20;
  for (let i = 1; i < p.length; i++) {
    const [x, z] = p[i - 1], dx = p[i][0] - x, dz = p[i][1] - z;
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / step));
    for (let k = 0; k <= n; k++) {
      const a = x + dx * k / n, b = z + dz * k / n, r = WALL_REACH + step / 2;
      for (let cx = Math.floor((a - r) / CHUNK); cx <= Math.floor((a + r) / CHUNK); cx++)
        for (let cz = Math.floor((b - r) / CHUNK); cz <= Math.floor((b + r) / CHUNK); cz++) {
          const key = cx + ',' + cz;
          // A long guard can cross many cells. Only ship extra cells
          // to the worker where an actual bridge can supply its rail.
          if (city && wall.k === 'guard' && !city.chunkIndex.get(key)?.roads.some(r => r.br && r.d)) continue;
          if (city && wall.k === 'fence' && !city.chunkIndex.get(key)?.roads.some(r => r.br)) continue;
          keys.add(key);
        }
    }
  }
  return keys;
}

export function wallRoads(city, wall) {
  const roads = new Set();
  for (const k of wallRoadCells(wall, new Set())) {
    for (const road of city.chunkIndex.get(k)?.roads ?? [])
      if (wall.k === 'guard' ? road.br && road.d : road.t === 'motorway' || road.t === 'motorway_link')
        roads.add(road);
  }
  return roads;
}
