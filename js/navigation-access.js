// A projection onto a road is a possible entry/exit, never a new graph edge.
// Check banks and open water axes even when the nearest street is on the
// opposite bank. Keep the boxes weak: the streamer owns the water features.
const bounds = new WeakMap();
const SECTORS = 32;
const sector = (x, z) => Math.floor(Math.atan2(z, x) * SECTORS / (2 * Math.PI));
function collect(bins, path, closed, x, z, radius) {
  let box = bounds.get(path);
  if (!box) {
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    for (const [u, v] of path) {
      l = Math.min(l, u); t = Math.min(t, v);
      r = Math.max(r, u); b = Math.max(b, v);
    }
    bounds.set(path, box = { l, t, r, b });
  }
  if (box.l > x + radius || box.r < x - radius || box.t > z + radius || box.b < z - radius) return;
  for (let i = closed ? 0 : 1, j = closed ? path.length - 1 : 0; i < path.length; j = i++) {
    const a = path[j][0] - x, b = path[j][1] - z;
    const c = path[i][0] - x, d = path[i][1] - z;
    if (Math.min(a, c) > radius || Math.max(a, c) < -radius ||
        Math.min(b, d) > radius || Math.max(b, d) < -radius) continue;
    // Rays from the pin only need edges spanning their own direction.
    let lo = sector(a, b), hi = sector(c, d);
    if (a * d < b * c) [lo, hi] = [hi, lo];
    if (hi < lo) hi += SECTORS;
    for (let k = lo; k <= hi; k++) bins[k & (SECTORS - 1)].push(a, b, c - a, d - b);
  }
}

// All candidate projections share the same origin. Clip the water features
// once per search, then test only local edges in coordinates relative to it.
export function waterTest(city, extra, x, z, radius) {
  const bins = Array.from({ length: SECTORS }, () => []);
  function add(data) {
    for (const w of data.water ?? []) if (w.o) collect(bins, w.o, true, x, z, radius);
    for (const w of data.waterways ?? []) {
      if (!w.culvert && w.p) collect(bins, w.p, false, x, z, radius);
    }
  }
  add(city);
  if (extra) for (const data of extra.values()) add(data);
  return (dx, dz) => {
    const edges = bins[sector(dx, dz) & (SECTORS - 1)];
    for (let i = 0; i < edges.length; i += 4) {
      const a = edges[i], b = edges[i + 1], u = edges[i + 2], v = edges[i + 3];
      const det = dx * v - dz * u;
      if (!det) continue;
      const s = (a * v - b * u) / det;
      if (s <= 0 || s >= 1) continue;
      const t = (a * dz - b * dx) / det;
      if (t >= 0 && t <= 1) return true;
    }
    return false;
  };
}

export const onRoad = (road, d) => d <= Math.max(3, (road.w ?? 6) / 2);
export const controlled = road => /^(motorway|trunk)(_link)?$/.test(road.t);
