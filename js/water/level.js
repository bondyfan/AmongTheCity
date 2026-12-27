import { WATER_Y } from '../config.js';
import { riverLevelAt } from '../riverpools.js';

// The surface height of one body of water, cached on the feature. DMR 5G is
// LiDAR and light does not go through water, so what the model records over a
// river IS the river's surface, which means the LOWEST ground the outline
// touches is the water, and the higher samples are the banks it is cut into.
// Cached because a river is one feature crossing dozens of chunks and every one
// of them must agree, or the Vltava gets a staircase at each cell border.
// ---- a river FLOWS, so its surface cannot be one number --------------------
// The level used to be a single global minimum over the whole outline, shared
// by every chunk the body touches, "or the Vltava gets a staircase at each cell
// border". That is right for a pond and badly wrong for a river: a watercourse
// mapped as ONE polygon runs downhill, and the minimum is its lowest point
// anywhere. Swept over all 342 shipped tiles, 95 bodies ended up with their
// surface more than 3 m under their own typical bank and the worst sat 29 m
// down, a canyon with a blue floor, which is exactly what the player
// photographed.
//
// So the level is a FIELD instead: a soft minimum of the ground along the
// nearby outline, weighted by distance. Soft, because a hard minimum over a
// moving window is a staircase again; it is smooth in x and z, so two chunks
// meeting at a border compute the same number from the same samples and no
// seam can open. It follows the water downhill, it stays flat across a lake,
// and it turns a weir into a ramp rather than a cliff.
const LEVEL_SIGMA = 95;      // m, how far along the bank a level looks
const LEVEL_TAU = 0.7;       // m, how sharply the soft minimum bites
const LEVEL_STEP = 28;       // m, spacing of the samples along the outline

/**
 * Ground samples along a body's outline, cached per feature and BUCKETED by
 * LEVEL_SIGMA. The bucketing is not an optimisation, it is the difference
 * between working and not: a query that scanned every sample cost O(vertices ×
 * samples), and the Labe carries ~1 400 outline vertices, so one chunk of it
 * measured 369 ms, a third of a second of frozen main thread, inside a single
 * un-yielded slice. Only the samples within a couple of windows can carry any
 * weight anyway, since the kernel is a Gaussian.
 */
function waterSamples(f, terrain) {
  // Cached until the ground CHANGES. A partial profile, the normal case while
  // a chunk is meshed ahead of its height map, used to be refused by the
  // cache, so the whole outline was re-walked on every single query, i.e. per
  // water vertex and per skirt piece. On the Labe that is 1 447 vertices
  // re-sampled tens of thousands of times for one chunk, and it is the stall
  // you feel driving into ground that has not landed yet. Keying on the
  // terrain's load counter keeps the incomplete answer for exactly as long as
  // it is the best one available, and recomputes once when a tile arrives.
  const loads = terrain._loads ?? 0;
  if (f._ws && (f._wsFull || f._wsLoads === loads)) return f._ws;
  const out = [];
  let missing = false;
  for (const ring of [f.o, ...(f.i ?? [])]) {
    if (!ring || ring.length < 2) continue;
    for (let i = 0; i < ring.length; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
      const L = Math.hypot(bx - ax, bz - az);
      const n = Math.max(1, Math.ceil(L / LEVEL_STEP));
      for (let k = 0; k < n; k++) {
        const x = ax + (bx - ax) * (k / n), z = az + (bz - az) * (k / n);
        // an unmeasurable sample must RAISE THE FLAG, skipping it silently
        // let a chunk finish "clean" and never rebuild, with the river's
        // level measured on half its outline
        if (terrain.ready && !terrain.ready(x, z)) {
          missing = true;
          terrain.missed = true;
          terrain._missTiles?.add(Math.floor(x / terrain.tile) + ',' + Math.floor(z / terrain.tile));
          continue;
        }
        out.push(x, z, terrain.heightAt(x, z));
      }
    }
  }
  // index them: cell key -> flat sample offsets that fall in it
  const grid = new Map();
  for (let i = 0; i < out.length; i += 3) {
    const k = Math.floor(out[i] / LEVEL_SIGMA) + ',' + Math.floor(out[i + 1] / LEVEL_SIGMA);
    let a = grid.get(k);
    if (!a) grid.set(k, a = []);
    a.push(i);
  }
  f._ws = { s: out, grid };
  f._wsLoads = loads;
  // …and a profile measured on half a river is still thrown away once the rest
  // of the ground arrives: `missing` is what makes the chunk rebuild, and the
  // load counter above is what makes this recompute when it does.
  f._wsFull = !missing;
  return f._ws;
}

/**
 * The surface height of one body of water AT A POINT. Callers that only need
 * one number for a whole body (the tree scatter's "is this wet") can pass the
 * body's own centre.
 */
const _wsHit = [];       // scratch: sample offsets in reach of one query
export function waterLevelAt(f, x, z, terrain) {
  if (!terrain) return WATER_Y;
  // the Prague Vltava is a staircase of weir-held pools, authored (riverpools.js)
  const pooled = riverLevelAt(f, x, z);
  if (pooled !== null) return pooled;
  const { s, grid } = waterSamples(f, terrain);
  if (!s.length) return 0 - 0.35;
  // widen until something is in reach, a chunk in the middle of a lake can be
  // further from the outline than one window
  for (let r = LEVEL_SIGMA; ; r *= 2) {
    const r2 = r * r, s2 = (r / 2) ** 2;
    const c = Math.ceil(r / LEVEL_SIGMA);
    const cx = Math.floor(x / LEVEL_SIGMA), cz = Math.floor(z / LEVEL_SIGMA);
    _wsHit.length = 0;
    let lo = Infinity;
    for (let dx2 = -c; dx2 <= c; dx2++) for (let dz2 = -c; dz2 <= c; dz2++) {
      const a = grid.get((cx + dx2) + ',' + (cz + dz2));
      if (!a) continue;
      for (const i of a) {
        const d2 = (s[i] - x) ** 2 + (s[i + 1] - z) ** 2;
        if (d2 > r2) continue;
        _wsHit.push(i, d2);
        if (s[i + 2] < lo) lo = s[i + 2];
      }
    }
    if (!Number.isFinite(lo)) {
      if (r > 40000) return 0 - 0.35;
      continue;
    }
    // log-sum-exp soft minimum, offset by `lo` so the exponentials cannot
    // overflow; weights fall off with distance so the field is smooth
    let wsum = 0, esum = 0;
    for (let k = 0; k < _wsHit.length; k += 2) {
      const w = Math.exp(-_wsHit[k + 1] / s2);
      wsum += w;
      esum += w * Math.exp(-(s[_wsHit[k] + 2] - lo) / LEVEL_TAU);
    }
    return lo - LEVEL_TAU * Math.log(esum / wsum) - 0.35;
  }
}
