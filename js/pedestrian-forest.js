import { CHUNK } from './config.js';
import { climate } from './climate.js';
import { hash32, rnd01 } from './crowdsites.js';
import { stampPolygon } from './polygon-grid.js';

// One draw per itinerary, including both members of a pair. Rain and cold
// each keep only the occasional hiker. Wet paving after rain is irrelevant.
export function trailShare(c = climate) {
  const winter = c.bare || c.snow > 0.35 || c.flakes > 0.01;
  const rain = c.rain > 0.01;
  return winter && rain ? 0.001 : winter || rain ? 0.008 : 0.17;
}

const RES = 4, N = CHUNK / RES;
const WOOD = 1, EXCLUDED = 2;
const forest = g => g.t === 'wood' || g.t === 'forest';
const trails = new Set(['track', 'path', 'footway', 'cycleway', 'steps']);
const paved = new Set(['paving', 'cobble', 'asphalt', 'concrete']);
const EDGE = 80;

// The tree/grass renderer cuts roads out of its masks. Here we want the
// underlying land use, even on a bare track. Park boundaries win in either
// tile order. A clearing inside a wood is a real hole in the survey.
function cover(cell, x, z) {
  const green = cell.green;
  if ((cell.buildings?.length ?? 0) >= 6 || (cell.venues?.length ?? 0) >= 3) return EXCLUDED;
  if (!green?.length) return null;
  let grid;
  function stamp(o, holes, value) {
    if (o?.length >= 3) stampPolygon(grid ??= new Uint8Array(N * N), N, RES, x, z, o, holes, value);
  }
  for (const g of green) if (forest(g)) for (const hole of g.i ?? []) stamp(hole, null, EXCLUDED);
  for (const g of green) if (forest(g)) stamp(g.o, g.i, WOOD);
  for (const g of green) {
    if (g.t === 'park' || g.t === 'garden' || g.t === 'cemetery' || g.t === 'pitch') stamp(g.o, g.i, EXCLUDED);
  }
  return grid ?? null;
}

export class ForestWalks {
  constructor(city, drive) {
    this.index = city.chunkIndex;
    this.drive = drive;
    this.cells = new Map();
    this.paths = new WeakMap();
    this.leaving = new Map();
    this.share = trailShare();
  }

  invalidate(keys) {
    let changed = false;
    for (const k of this.cells.keys()) {
      if (keys?.has && !keys.has(k)) continue;
      this.cells.delete(k);
      changed = true;
    }
    if (changed) {
      this.paths = new WeakMap();
      this.changed = true;
    }
  }

  // Only a weather threshold or newly streamed land needs another look
  // at existing schedules. Ignore changes in distant, unvisited chunks.
  refresh(dud) {
    const share = trailShare();
    if (share > this.share) dud.clear();
    const check = share < this.share || this.changed;
    this.changed = false;
    this.share = share;
    return check;
  }

  // A short shower can end before a visible walker has left the camera.
  // Return the same person to their slot instead of making a second copy.
  leave(sys, s) {
    const b = s.body;
    sys._toGhost(s);
    b.trailKey = s.key;
    b.trailFlow = s.flow;
    this.leaving.set(s.key, b);
  }

  resume(s) {
    const b = this.leaving.get(s.key);
    if (!b || b.pid !== s.seed) return;
    if (b.state !== 'walk' || b.carried) { s.held = 1; return; }
    this.leaving.delete(s.key);
    b.trailKey = b.trailFlow = null;
    b.free = 0;
    b.sch = s;
    s.body = b;
    b.steps = s.steps; b.cross = s.cross; b.tight = s.tight; b.bay = s.bay;
    b.bx = b.x; b.bz = b.z; b.blend = 1;
  }

  grid(i, j) {
    const key = i + ',' + j;
    let grid = this.cells.get(key);
    if (grid === undefined) {
      const cell = this.index.get(key);
      grid = cell ? cover(cell, i * CHUNK, j * CHUNK) : null;
      this.cells.set(key, grid);
    }
    return grid;
  }

  at(x, z) {
    const i = Math.floor(x / CHUNK), j = Math.floor(z / CHUNK);
    const grid = this.grid(i, j);
    if (!grid || grid === EXCLUDED) return grid;
    return grid[Math.floor((z - j * CHUNK) / RES) * N + Math.floor((x - i * CHUNK) / RES)];
  }

  // On unpaved approaches a slot can spend its entire walk just outside
  // the trees. Check nearby cover on a 12 m lattice, requiring several
  // wooded samples so a single grove does not empty a rural neighbourhood.
  nearStand(x, z) {
    let hits = 0;
    for (let i = Math.floor((x-EDGE)/CHUNK); i <= Math.floor((x+EDGE)/CHUNK); i++) {
      for (let j = Math.floor((z-EDGE)/CHUNK); j <= Math.floor((z+EDGE)/CHUNK); j++) {
        const grid = this.grid(i, j);
        if (!grid || grid === EXCLUDED) continue;
        const x0 = i * CHUNK - x, z0 = j * CHUNK - z;
        for (let v = 1; v < N; v += 3) {
          const dz2 = (z0 + (v+0.5)*RES) ** 2;
          if (dz2 >= EDGE ** 2) continue;
          for (let u = 1; u < N; u += 3) {
            if (grid[v*N+u] !== WOOD || (x0 + (u+0.5)*RES) ** 2 + dz2 > EDGE ** 2) continue;
            if (++hits >= 4) return true;
          }
        }
      }
    }
    return false;
  }

  wooded(x, z, dx, dz, approach) {
    const mid = this.at(x, z);
    if (mid === EXCLUDED) return false;
    // Sample across the way as well. A forestry road can sit in a narrow
    // strip between polygons. A lone row of trees is not a forest.
    const left = this.at(x - dz * 8, z + dx * 8) === WOOD;
    const right = this.at(x + dz * 8, z - dx * 8) === WOOD;
    const inside = left && right || mid === WOOD && (left || right);
    if (!inside && !(approach && this.nearStand(x, z))) return false;
    const road = this.drive.nearest(x, z, 12);
    return !road || road.d > road.hw + 5 || Math.abs(dx * road.dx + dz * road.dz) < 0.8;
  }

  // Cache forest intervals on the original polyline. A route may traverse
  // only the clear end of a kilometre-long way, in either direction.
  intervals(r) {
    const spans = [];
    const c = r._pedCum;
    const approach = (r.t === 'track' || r.t === 'path') && !paved.has(r.s);
    for (let i = 1; i < r.p.length; i++) {
      const a = r.p[i - 1], b = r.p[i], len = c[i] - c[i - 1];
      if (len <= 0) continue;
      const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len;
      const n = Math.ceil(len / 10);
      for (let j = 0; j < n; j++) {
        const d = len * (j + 0.5) / n;
        if (!this.wooded(a[0] + dx * d, a[1] + dz * d, dx, dz, approach)) continue;
        const start = c[i - 1] + len * j / n;
        if (!spans.length || start > spans.at(-1) + 0.01) spans.push(start, 0);
        spans[spans.length - 1] = c[i - 1] + len * (j + 1) / n;
      }
    }
    this.paths.set(r, spans);
    return spans;
  }

  uses(r, from, to) {
    if (!this.index || !r._pedCum || !trails.has(r.t) || r.d || r.br || r.l || r.promenade || r._square || r._plazaWalk) return false;
    const spans = this.paths.get(r) ?? this.intervals(r);
    for (let i = 0; i < spans.length; i += 2) {
      if (from < spans[i + 1] && to > spans[i]) return true;
    }
    return false;
  }

  // Check the route after junction choices and road trims. Reject the
  // original trip outright so its slot cannot reroll onto another trail.
  reject(s, streetShare = 1) {
    // One shared draw. Forest weather replaces the settlement rule on
    // trails so a hiker near the last house is never thinned twice.
    const roll = rnd01(hash32(s.rs, 0x7a11));
    if (!this.index || roll < Math.min(this.share, streetShare)) return false;
    for (const st of s.steps) {
      const lo = Math.max(0, s.lo - st.base), hi = Math.min(st.len, s.span - st.base);
      if (hi <= lo) continue;
      const a = st.off + st.dir * lo, b = st.off + st.dir * hi;
      if (this.uses(st.r, Math.min(a, b), Math.max(a, b))) return roll >= this.share;
    }
    return roll >= streetShare;
  }
}
