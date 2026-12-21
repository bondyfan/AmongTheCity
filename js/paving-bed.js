// The two classifiers describe areas in 2 m and 4 m cells. Drawing their
// rectangles literally exposes both grids, particularly along diagonal lawns.
// Reconstruct continuous material weights and cut their contours on the
// actual bed triangles, after the road cuts and water holes.
import { CHUNK, LAYER_Y } from './config.js';
import { SEAL_RES } from './sealed.js';

const N = CHUNK / SEAL_RES;
const clamp = i => Math.max(0, Math.min(N - 1, i));
// Matching edge cells should produce the same contour regardless of
// the second row of cells inside either chunk.
const neighbour = (i, offset) => clamp(i === 0 || i === N ? i : i + offset);

function coverage(patches, x0, z0) {
  // One channel per batch (paving, setts, asphalt), plus the bare bed.
  const outputs = [null], layers = [0], cells = new Uint8Array(N * N);
  for (const {rect:r, layer, out} of patches) {
    let id = outputs.indexOf(out);
    if (id < 0) {
      id = outputs.push(out) - 1;
      layers.push(layer);
    }
    const left = (r.x0 - x0) / SEAL_RES, right = (r.x1 - x0) / SEAL_RES;
    for (let j = (r.z0 - z0) / SEAL_RES; j < (r.z1 - z0) / SEAL_RES; j++)
      cells.fill(id, j*N + left, j*N + right);
  }

  // At each grid intersection average the four adjacent cells, with a
  // smaller contribution from their neighbours. Extend the edge cells so
  // a continuous square doesn't acquire a bare border at every chunk.
  const stride = N + 1, count = outputs.length;
  const weights = new Uint8Array(stride * stride * count);
  const tap = [1, 3, 3, 1];
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const k = (j*stride + i) * count;
    for (let v = 0; v < 4; v++) {
      const row = neighbour(j, v-2) * N;
      for (let u = 0; u < 4; u++)
        weights[k + cells[row + neighbour(i, u-2)]] += tap[u] * tap[v];
    }
  }

  function sample(x, y, z) {
    const u = Math.max(0, Math.min(N, (x-x0)/SEAL_RES));
    const v = Math.max(0, Math.min(N, (z-z0)/SEAL_RES));
    const i = clamp(Math.floor(u)), j = clamp(Math.floor(v));
    const dx = u-i, dz = v-j;
    const p = [x, y, z];
    let best = -1;
    for (let id = 0; id < count; id++) {
      const a = (j*stride+i)*count + id, b = a + stride*count;
      // Batch order varies by chunk. Break ties with the stable surface
      // number so both sides of a seam choose the same material.
      const w = (weights[a]*(1-dx) + weights[a+count]*dx)*(1-dz)
        + (weights[b]*(1-dx) + weights[b+count]*dx)*dz - layers[id]*.001;
      p.push(w);
      if (w > best) { best = w; p.id = id; }
    }
    return p;
  }
  return { outputs, sample };
}

// Clip against w[id] >= w[other]. Interpolate the height and all weights
// with the same t, including where three materials meet.
function clip(poly, id, other) {
  const out = [];
  let a = poly[poly.length-1], da = a[3+id] - a[3+other];
  for (const b of poly) {
    const db = b[3+id] - b[3+other];
    if (da * db < 0) {
      const t = da / (da - db), v = [];
      for (let k = 0; k < a.length; k++) v.push(a[k] + (b[k]-a[k])*t);
      out.push(v);
    }
    if (db >= 0) out.push(b);
    a = b; da = db;
  }
  return out;
}

function emit(out, a, b, c) {
  if (out) out.push(a[0],a[1],a[2], b[0],b[1],b[2], c[0],c[1],c[2]);
}

function contour(outputs, a, b, c) {
  if (a.id === b.id && a.id === c.id) return emit(outputs[a.id], a, b, c);
  for (let id = 1; id < outputs.length; id++) {
    let poly = [a,b,c];
    for (let k = 0; k < outputs.length && poly.length; k++)
      if (id !== k) poly = clip(poly, id, k);
    for (let i = 2; i < poly.length; i++) emit(outputs[id], poly[0], poly[i-1], poly[i]);
  }
}

export function* pavingBed(base, ox, oz, x0, z0, patches) {
  if (!base || !patches.length) return;
  const { outputs, sample } = coverage(patches, x0, z0);
  const p = base.attributes.position, idx = base.index?.array;
  const vertices = new Array(p.count);
  function vertex(k) {
    const i = idx ? idx[k] : k;
    return vertices[i] ??= sample(p.getX(i)+ox, p.getY(i)+LAYER_Y.inferred, p.getZ(i)+oz);
  }
  const size = idx?.length ?? p.count;
  for (let k = 0; k < size; k += 3) {
    if (k % 768 === 0) yield;
    const a = vertex(k), b = vertex(k+1), c = vertex(k+2);
    // Ignore any vertical wall or folded back face along a quay.
    if ((b[2]-a[2])*(c[0]-a[0]) - (b[0]-a[0])*(c[2]-a[2]) <= 1e-8) continue;
    contour(outputs, a, b, c);
  }
}
