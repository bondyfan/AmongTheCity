// Plan during tile indexing. Workers get plain numbers and the same
// placements as the main thread, independent of detail level and load order.
import { CHUNK } from '../config.js';
import { pointInPolygon, polygonArea } from '../geo.js';

export function worldPoint(b, u, v) {
  return [b.x + b.dx * u - b.dz * v, b.z + b.dz * u + b.dx * v];
}
function local(b, x, z) {
  x -= b.x;
  z -= b.z;
  return [x * b.dx + z * b.dz, z * b.dx - x * b.dz];
}
function frame(o) {
  let best = Infinity,
    box = null;
  for (let i = 0; i < o.length; i++) {
    const [x, z] = o[i],
      [a, c] = o[(i + 1) % o.length],
      len = Math.hypot(a - x, c - z);
    if (len < 0.2) continue;
    const dx = (a - x) / len,
      dz = (c - z) / len;
    let u0 = Infinity,
      u1 = -Infinity,
      v0 = Infinity,
      v1 = -Infinity;
    for (const [px, pz] of o) {
      const u = px * dx + pz * dz,
        v = pz * dx - px * dz;
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      v0 = Math.min(v0, v);
      v1 = Math.max(v1, v);
    }
    const l = u1 - u0,
      w = v1 - v0;
    if (l * w >= best - 1e-6) continue;
    best = l * w;
    const u = (u0 + u1) / 2,
      v = (v0 + v1) / 2;
    box = {
      x: u * dx - v * dz,
      z: u * dz + v * dx,
      dx: l >= w ? dx : -dz,
      dz: l >= w ? dz : dx,
      L: Math.max(l, w),
      W: Math.min(l, w),
    };
  }
  return box;
}

// Segment vs axis-aligned footprint in the pitch frame. Also catches a
// notch between two corners, a line spanning the entire box, or a tiny hole.
function cuts(path, u, v, a, b, closed) {
  let [x, z] = path[closed ? path.length - 1 : 0];
  for (const [p, q] of path) {
    if (Math.max(x, p) >= u - a && Math.min(x, p) <= u + a && Math.max(z, q) >= v - b && Math.min(z, q) <= v + b) {
      const dx = p - x,
        dz = q - z;
      if (Math.abs((x - u) * dz - (z - v) * dx) <= a * Math.abs(dz) + b * Math.abs(dx)) return true;
    }
    x = p;
    z = q;
  }
  return false;
}
function clearance(f, b, index) {
  const shape = (ring) => ring.map((p) => local(b, p[0], p[1]));
  const outer = shape(f.o),
    holes = (f.i || []).map(shape),
    obstacles = [],
    seen = new Set();
  const width = (b.L * Math.abs(b.dx) + b.W * Math.abs(b.dz)) / 2;
  const depth = (b.L * Math.abs(b.dz) + b.W * Math.abs(b.dx)) / 2;
  const near = (g, pad, polygon = false) => {
    if (seen.has(g)) return;
    seen.add(g);
    const path = polygon ? g.o : g.p;
    if (!path?.length) return;
    if (
      path.every((p) => p[0] < b.x - width - pad) ||
      path.every((p) => p[0] > b.x + width + pad) ||
      path.every((p) => p[1] < b.z - depth - pad) ||
      path.every((p) => p[1] > b.z + depth + pad)
    )
      return;
    const points = shape(path);
    if (
      points.every(([x]) => x > b.L / 2 + pad) ||
      points.every(([x]) => x < -b.L / 2 - pad) ||
      points.every(([, z]) => z > b.W / 2 + pad) ||
      points.every(([, z]) => z < -b.W / 2 - pad)
    )
      return;
    obstacles.push({ path: points, pad, polygon, voids: g.i?.map(shape) });
  };
  const x = width + 9,
    z = depth + 9;
  for (let i = Math.floor((b.x - x) / CHUNK); i <= Math.floor((b.x + x) / CHUNK); i++)
    for (let j = Math.floor((b.z - z) / CHUNK); j <= Math.floor((b.z + z) / CHUNK); j++) {
      const cell = index.get(i + ',' + j);
      if (!cell) continue;
      for (const r of cell.roads ?? []) if (!r.br && !r.tunnel) near(r, (r.w ?? 3) / 2 + 0.35);
      for (const r of cell.rails ?? []) if (!r.br) near(r, 2.7);
      for (const w of cell.barriers ?? []) near(w, 0.28);
      for (const g of cell.buildings ?? []) if (!(g.y > 4)) near(g, 0.35, true);
      for (const g of cell.water ?? []) near(g, 0.35, true);
      for (const t of cell.furniture ?? []) near(t, 1);
      if (f.game === 'playground') {
        for (const t of cell.trees ?? []) near(t, 1.3);
        for (const t of cell.green ?? [])
          if (t !== f && t.t === 'pitch' && !t.point && t.game !== 'stadium') near(t, 0.2, true);
      }
    }
  return (u, v, a, b) => {
    if (!pointInPolygon(u, v, outer) || cuts(outer, u, v, a, b, true)) return false;
    for (const h of holes) if (pointInPolygon(u, v, h) || cuts(h, u, v, a, b, true)) return false;
    for (const { path, pad, polygon, voids } of obstacles) {
      if (polygon && pointInPolygon(u, v, path)) {
        if (!voids?.some((h) => pointInPolygon(u, v, h) && !cuts(h, u, v, a + pad, b + pad, true))) return false;
      } else if (cuts(path, u, v, a + pad, b + pad, polygon)) return false;
    }
    return true;
  };
}

function playLayout(b, clear, point) {
  const pieces = [];
  // Half dimensions include free space at the ladder, slide exit and swings.
  const list = point
    ? []
    : [
        ['slide', 3.3, 1.55],
        ['swing', 2.2, 2.6],
        ['sand', 1.8, 1.6],
      ];
  list.push(['rider', 0.95, 0.75]);
  const flip = Math.round(b.x * 10 + b.z * 7) % 2 ? 1 : -1;
  for (const [kind, a, d] of list) {
    if (a * 2 > b.L || d * 2 > b.W) continue;
    let pick = null,
      score = -Infinity;
    const n = point ? 0 : 8;
    for (let i = -n; i <= n; i++)
      for (let j = -n; j <= n; j++) {
        const u = (i * (b.L / 2 - a)) / (n + 0.1),
          v = (j * (b.W / 2 - d)) / (n + 0.1);
        if (pieces.some((p) => Math.abs(p.u - u) < a + p.a + 0.6 && Math.abs(p.v - v) < d + p.d + 0.6)) continue;
        const rank = -Math.abs(u - (kind === 'slide' ? -1 : 1) * flip * Math.min(3, b.L * 0.18)) - Math.abs(v);
        if (rank > score && clear(u, v, a, d)) {
          score = rank;
          pick = { kind, u, v, a, d };
        }
      }
    if (pick) pieces.push(pick);
  }
  return pieces;
}

const limits = {
  soccer: [14, 8, 128, 92],
  futsal: [14, 8, 55, 33],
  beach_soccer: [15, 9, 65, 40],
  tennis: [14, 6, 42, 23],
  basketball: [12, 7, 40, 25],
  volleyball: [11, 5, 32, 20],
  beachvolleyball: [10, 5, 32, 20],
  handball: [18, 9, 53, 32],
  badminton: [9, 4, 22, 12],
  field_hockey: [15, 8, 110, 66],
  table_tennis: [2.6, 1.5, 12, 10],
};
export function planArea(f, index) {
  const play = f.game === 'playground',
    lim = limits[f.game];
  if ((!play && !lim) || f.o.length < 3 || f.o.length > 256) return null;
  const b = frame(f.o);
  if (!b || b.W < 1.6 || b.L > 200) return null;
  if (play) {
    b.pieces = playLayout(b, clearance(f, b, index), f.point);
    return b.pieces.length ? b : null;
  }
  const [minL, minW, maxL, maxW] = lim;
  if (
    b.L < minL ||
    b.W < minW ||
    b.L > maxL ||
    b.W > maxW ||
    b.L / b.W > 3.1 ||
    b.L / b.W < 1.12 ||
    Math.abs(polygonArea(f.o)) < b.L * b.W * 0.83
  )
    return null;
  const clear = clearance(f, b, index);
  // Keep the surveyed axes. Recover room independently on each side when
  // e.g. a widened walkway only clips the very end of a court.
  const l = b.L / 2 - 0.32,
    w = b.W / 2 - 0.32;
  if (clear(0, 0, l, w)) return { ...b, a: l, d: w };
  const edges = [l * 0.58, l * 0.58, w * 0.45, w * 0.45];
  const fits = ([left, right, top, bottom]) =>
    clear((right - left) / 2, (bottom - top) / 2, (right + left) / 2, (bottom + top) / 2);
  if (!fits(edges)) return null;
  for (let i = 0; i < 4; i++) {
    let lo = edges[i],
      hi = i < 2 ? l : w;
    for (let n = 0; n < 7; n++) {
      edges[i] = n ? (lo + hi) / 2 : hi;
      if (fits(edges)) {
        lo = edges[i];
        if (!n) break;
      } else hi = edges[i];
    }
    edges[i] = lo;
  }
  const [left, right, top, bottom] = edges,
    a = (left + right) / 2,
    d = (top + bottom) / 2;
  if (a < Math.max(l * 0.78, minL * 0.4) || d < Math.max(w * 0.7, minW * 0.39) || a < d) return null;
  const [x, z] = worldPoint(b, (right - left) / 2, (bottom - top) / 2);
  return { ...b, x, z, a, d };
}

export function* planSports(green, index, stage, touched) {
  const fields = new Set(green.filter((f) => f.t === 'pitch' && f.game));
  // A road or courtyard wall may be owned by the next tile. Refresh both
  // sides after a merge, whichever tile arrived first.
  for (const [key, added] of stage) {
    const cell = index.get(key);
    if (cell === added) continue;
    for (const f of cell.green)
      if (f.game && f.t === 'pitch' && !fields.has(f)) {
        fields.add(f);
        touched?.add(f._home);
      }
  }
  let count = 0;
  for (const f of fields) {
    f._sport = planArea(f, index);
    if (++count % 4 === 0) yield;
  }
}

export function clearOfTrees(f, x, z) {
  const b = f._sport;
  if (!b) return false;
  const [u, v] = local(b, x, z);
  if (b.pieces) return b.pieces.some((p) => Math.abs(u - p.u) < p.a + 1 && Math.abs(v - p.v) < p.d + 1);
  return Math.abs(u) <= b.a + 1 && Math.abs(v) <= b.d + 1 && pointInPolygon(x, z, f.o);
}
