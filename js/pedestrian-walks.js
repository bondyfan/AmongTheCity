// Short local walks on surveyed footways and on the same raised pavement
// bands that the street meshes use. Longer trips, crossings, buses and seats
// stay on the main pedestrian graph.
import { CHUNK } from './config.js';
import { bayAt, inZone, vergeAt } from './streets.js';
import { hash32 } from './crowdsites.js';

const plaza = /(?:^|\s)(?:náměstí|nám\.|náměstíčko|square|platz|place|plaza|piazza|markt)(?:\s|$)/i;
const paved = new Set(['paving', 'cobble', 'asphalt', 'concrete']);
const SAMPLE = 1.5;
const MIN_RUN = 16;
const MAX_RUN = 240;
const GRID = 12;
const GRID_LAST = CHUNK / GRID - 1;
const cellKey = (x, z) => Math.floor(x / CHUNK) + ',' + Math.floor(z / CHUNK);

function distanceSq(x, z, a, b) {
  const dx = b[0] - a[0],
    dz = b[1] - a[1];
  const f = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return (x - a[0] - f * dx) ** 2 + (z - a[1] - f * dz) ** 2;
}

// A small local grid discards most footprints without visiting their vertices.
// Include a shoulder margin: the whole walking strip must fit, in both
// directions, even where an OSM path leads into a shopping arcade.
function outlines(cell, x, z) {
  const walls = new Map();
  const left = (Math.floor(x / CHUNK) * CHUNK) / GRID,
    top = (Math.floor(z / CHUNK) * CHUNK) / GRID;
  function add(points, solid, gap) {
    if (!points?.length) return;
    let x0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      z1 = -Infinity;
    for (const [x, z] of points) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    const w = { points, solid, gap, x0, x1, z0, z1 };
    const reach = gap + 1.4;
    for (
      let i = Math.max(left, Math.floor((x0 - reach) / GRID));
      i <= Math.min(left + GRID_LAST, Math.floor((x1 + reach) / GRID));
      i++
    ) {
      for (
        let j = Math.max(top, Math.floor((z0 - reach) / GRID));
        j <= Math.min(top + GRID_LAST, Math.floor((z1 + reach) / GRID));
        j++
      ) {
        const k = i * 65536 + j;
        const bucket = walls.get(k);
        if (bucket) bucket.push(w);
        else walls.set(k, [w]);
      }
    }
  }
  for (const b of cell.buildings ?? []) if (b.t !== 'roof') add(b.o, true, 0.4);
  for (const f of cell.barriers ?? []) add(f.p, false, 0.36);
  for (const r of cell.rails ?? []) if (!r.br && !r.l) add(r.p, false, 1.65);
  for (const t of cell.trees ?? []) add(t.p, false, 0.37);
  return walls;
}

function blocked(walls, x, z, width) {
  const bucket = walls.get(Math.floor(x / GRID) * 65536 + Math.floor(z / GRID));
  if (!bucket) return false;
  for (const w of bucket) {
    // Include half the interval between samples so even a thin fence
    // perpendicular to the walk cannot fall between two clear stations.
    const rad = Math.max(width + w.gap, SAMPLE * 0.51);
    if (x < w.x0 - rad || x > w.x1 + rad || z < w.z0 - rad || z > w.z1 + rad) continue;
    const ring = w.points;
    let inside = false;
    for (let i = w.solid || ring.length === 1 ? 0 : 1, j = i ? 0 : ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i],
        b = ring[j];
      if (distanceSq(x, z, a, b) < rad * rad) return true;
      if (w.solid && (a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
    if (inside) return true;
  }
  return false;
}

// A boulevard may have a named carriageway but anonymous pavements. A
// compact town square already has a surveyed boundary. Both work outside
// the town where the player started and require no per-location anchors.
function neighbourhood(cell, r, x, z) {
  let shops = cell.venues?.length ?? 0,
    buildings = 0;
  for (const b of cell.buildings ?? []) {
    if (b.t === 'roof') continue;
    if (b.u) shops++;
    // Many detached houses can fit in a village block. Their frontages
    // serve far fewer residents than the same count of apartment buildings.
    if (b.h >= 3 || b.h == null) buildings += b.t === 'house' && b.h < 9 ? 0.21 : 1;
  }
  let square = !!(r._square || r._plazaWalk || r.promenade || plaza.test(r.n));
  if (!square)
    for (const q of cell.roads ?? []) {
      if (!q._square && !plaza.test(q.n)) continue;
      for (let i = 1; i < q.p.length; i++) {
        if (distanceSq(x, z, q.p[i - 1], q.p[i]) < 20 * 20) {
          square = true;
          break;
        }
      }
      if (square) break;
    }
  const urban = Math.min(1, buildings / 15 + shops / 7);
  const busy = square || (r.t === 'pedestrian' && shops >= 3);
  if (!busy && !urban) return null;
  const trade = Math.min(1, shops / 7);
  // Mean distance between groups at the busiest hour. A village square
  // without shop fronts still draws more people than an ordinary village lane.
  const gap = busy ? 3.65 + (1 - urban) * 13 : 11 + (1 - trade) * 8 + (1 - urban) * 42;
  return { busy, trade, square, gap: r.d ? gap * 1.5 : gap };
}

function walks(sys, r, side, wallsFor) {
  const out = [],
    points = r.p,
    band = !!r.d;
  const sign = side ? 1 : -1;
  let run = [],
    length = 0,
    station = 0;
  const finish = () => {
    if (length >= MIN_RUN) {
      const p = run,
        [x, z] = p[p.length >> 1];
      const cell = sys.city.chunkIndex.get(cellKey(x, z));
      const area = cell && neighbourhood(cell, r, x, z);
      if (area) {
        const [ax, az] = p[0],
          [bx, bz] = p[p.length - 1];
        const id = hash32(
          Math.round(ax * 10),
          Math.round(az * 10),
          Math.round(bx * 10),
          Math.round(bz * 10),
          Math.round(x * 10),
          Math.round(z * 10)
        );
        // Keep the source type for trail detection. Raised pavements and
        // town squares are always urban, even right next to a wood.
        const path = { p, t: band || area.square ? undefined : r.t, s: r.s, n: r.n };
        const cum = sys._cum(path);
        out.push({ id, ...area, x, z, span: cum[cum.length - 1], path });
      }
    }
    run = [];
    length = 0;
  };
  const bay = {};
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.01) continue;
    const dx = (b[0] - a[0]) / len,
      dz = (b[1] - a[1]) / len;
    const n = Math.ceil(len / SAMPLE);
    for (let k = 0; k < n; k++) {
      const along = ((k + 0.5) * len) / n,
        s = station + along;
      let x = a[0] + dx * along,
        z = a[1] + dz * along;
      let width = r.t === 'pedestrian' ? 1.32 : 1.05;
      if (band) {
        const v = vergeAt(r, s, side);
        if (!v.u || v.t !== 1 || v.w < 1.45 || inZone(r, s)) {
          finish();
          continue;
        }
        const offset = (r.w ?? 3) / 2 + bayAt(r, s, sign) + Math.min(1.56, v.w * 0.6);
        x += dz * sign * offset;
        z -= dx * sign * offset;
        width = Math.min(0.86, v.w * 0.4 - 0.32);
      }
      const walls = wallsFor(x, z);
      if (!walls || (!band && sys.drive.layby(x, z, 0, 0.62, bay))) {
        finish();
        continue;
      }
      // First reserve enough room for two people abreast. A narrow point
      // squeezes the formation into single file, a wall ends this walk.
      while (
        width >= 0.3 &&
        (blocked(walls, x, z, width) ||
          sys.drive.on(x - dz * width, z + dx * width, 0, 0.56) ||
          sys.drive.on(x + dz * width, z - dx * width, 0, 0.56))
      )
        width -= 0.29;
      if (width < 0.3 || sys.drive.on(x, z, 0, 0.65)) {
        finish();
        continue;
      }
      const prev = run[run.length - 1];
      if (prev) {
        const d = Math.hypot(x - prev[0], z - prev[1]);
        if (d < 0.1) continue;
        if (length >= MAX_RUN || d > SAMPLE * 1.35 || dx * prev[2] + dz * prev[3] < 0.8) finish();
        else length += d;
      }
      run.push([x, z, dx, dz, width]);
    }
    station += len;
  }
  finish();
  return out;
}

// Only roads around the current player are inspected. Neither the cache
// nor the routes hold a streamed tile alive once it has been released.
export class PavementIndex {
  constructor() {
    this.cache = new WeakMap();
    this.obstacles = new WeakMap();
    this.keys = new Set();
  }
  invalidate(index, touched) {
    // Streaming a far tile should never rebuild the block we are on.
    for (const key of this.keys) {
      if (touched?.has && !touched.has(key)) continue;
      const cell = index?.get(key);
      if (!cell) continue;
      this.obstacles.delete(cell);
      for (const r of cell.roads ?? []) this.cache.delete(r);
    }
  }
  nearby(sys, fx, fz, radius) {
    const index = sys.city.chunkIndex,
      seen = new Set(),
      routes = [];
    if (!index) return routes;
    this.keys.clear();
    const wallsFor = (x, z) => {
      const cell = index.get(cellKey(x, z));
      if (!cell) return null;
      let walls = this.obstacles.get(cell);
      if (!walls) this.obstacles.set(cell, (walls = outlines(cell, x, z)));
      return walls;
    };
    for (let i = Math.floor((fx - radius) / CHUNK); i <= Math.floor((fx + radius) / CHUNK); i++) {
      for (let j = Math.floor((fz - radius) / CHUNK); j <= Math.floor((fz + radius) / CHUNK); j++) {
        const key = i + ',' + j;
        this.keys.add(key);
        const cell = index.get(key);
        if (!cell) continue;
        for (const r of cell.roads ?? []) {
          if (seen.has(r) || r.br || r.l || r.tunnel || !r.p || r.p.length < 2) continue;
          seen.add(r);
          if (r.d) {
            if (!r._vg) continue;
          } else {
            if (r._pid == null || r._plen < MIN_RUN) continue;
            if (r.t !== 'footway' && r.t !== 'pedestrian' && !(r.t === 'path' && paved.has(r.s))) continue;
          }
          let cached = this.cache.get(r);
          if (!cached || cached.verge !== r._vg) {
            const paths = walks(sys, r, 0, wallsFor);
            if (r.d) paths.push(...walks(sys, r, 1, wallsFor));
            this.cache.set(r, (cached = { paths, verge: r._vg }));
          }
          for (const route of cached.paths) {
            if ((route.x - fx) ** 2 + (route.z - fz) ** 2 < (radius + route.span * 0.5 + 3) ** 2) routes.push(route);
          }
        }
      }
    }
    return routes;
  }
}
