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

// Interpolate the filtered samples with a continuous tangent, including
// at the two metre cell boundaries. At integer t use the sample itself.
function cubic(a,b,c,d,t) {
  return b + .5*t*((c-a) + t*((2*a-5*b+4*c-d) + t*(3*(b-c)+d-a)));
}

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

  function row(a, i, dx) {
    if (!dx) return weights[a];
    if (dx === 1) return weights[a+count];
    return cubic(weights[i ? a-count : a], weights[a], weights[a+count],
      weights[a+(i<N-1 ? 2 : 1)*count], dx);
  }
  function sample(x, y, z) {
    const u = Math.max(0, Math.min(N, (x-x0)/SEAL_RES));
    const v = Math.max(0, Math.min(N, (z-z0)/SEAL_RES));
    const i = clamp(Math.floor(u)), j = clamp(Math.floor(v));
    const dx = u-i, dz = v-j;
    const p = [x, y, z];
    let best = -Infinity;
    for (let id = 0; id < count; id++) {
      const a = (j*stride+i)*count + id, b = a + stride*count;
      // Batch order varies by chunk. Break ties with the stable surface
      // number so both sides of a seam choose the same material.
      const w = (!dz ? row(a,i,dx) : dz === 1 ? row(b,i,dx) :
        cubic(row(j ? a-stride*count : a,i,dx), row(a,i,dx), row(b,i,dx),
          row(j<N-1 ? b+stride*count : b,i,dx), dz)) - layers[id]*.001;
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

function middle(sample,a,b) {
  const m = sample((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2);
  // The other triangle may be entirely uniform and remain unsplit.
  // Never introduce a second material on its shared edge.
  if (a.id === b.id && m.id !== a.id) {
    for (let k=3; k<m.length; k++) m[k] = (a[k]+b[k])/2;
    m.id = a.id;
  }
  return m;
}

// Two materials need just one curve. Bisect twice, like the two levels
// of the multi-material clipper, so shared edge hits match across chunks.
function crossing(sample,a,b) {
  let lo=a, hi=b, t=0;
  for (const step of [.5,.25]) {
    const m=middle(sample,lo,hi);
    if (m.id === a.id) { lo=m; t+=step; }
    else hi=m;
  }
  const left=lo[3]-lo[4], right=hi[3]-hi[4];
  t+=.25*left/(left-right);
  return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t,t];
}

// A is the isolated corner. P and Q lie on AB and AC. Split only if
// the measured boundary bends more than 3 cm away from the chord.
function curve(outputs,sample,a,b,c,p,q,depth) {
  const dx=q[0]-p[0], dz=q[2]-p[2], len2=dx*dx+dz*dz;
  if (depth && len2>.06) {
    // The ray from A through the chord midpoint hits BC at this ratio.
    const u=q[3]/(p[3]+q[3]);
    const v=sample(b[0]+(c[0]-b[0])*u,b[1]+(c[1]-b[1])*u,b[2]+(c[2]-b[2])*u);
    if (v.id!==a.id) {
      const m=crossing(sample,a,v);
      const area=dx*(m[2]-p[2])-dz*(m[0]-p[0]);
      if (area*area>.03*.03*len2) {
        curve(outputs,sample,a,b,v,p,m,depth-1);
        curve(outputs,sample,a,v,c,m,q,depth-1);
        return;
      }
    }
  }
  emit(outputs[a.id],a,p,q);
  emit(outputs[b.id],p,b,c);
  emit(outputs[b.id],p,c,q);
}

// A round corner can cross a long diagonal twice, leaving both ends
// on the bare side. Split that edge on BOTH incident triangles, even
// if all three original vertices had the same material.
function boundary(outputs,sample,a,b,c,edges=7) {
  for (let k=0; k<3; k++) {
    // Test only original edges with some other material in the filter.
    if ((edges & (1<<k)) && a.id===b.id && (a[3+a.id]<63 || b[3+b.id]<63) &&
        (b[0]-a[0])**2+(b[2]-a[2])**2>SEAL_RES*SEAL_RES) {
      const m=sample((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2);
      if (m.id!==a.id) {
        // The only remaining original edges are CA and BC respectively.
        boundary(outputs,sample,a,m,c,edges & (1<<((k+2)%3)) ? 4 : 0);
        boundary(outputs,sample,m,b,c,edges & (1<<((k+1)%3)) ? 2 : 0);
        return;
      }
    }
    const first=a; a=b; b=c; c=first;
  }
  contour(outputs,sample,a,b,c,2);
}

function contour(outputs, sample, a, b, c, depth) {
  if (a.id === b.id && a.id === c.id) return emit(outputs[a.id], a, b, c);
  if (outputs.length===2) {
    if (a.id===b.id) [a,b,c]=[c,a,b];
    else if (a.id===c.id) [a,b,c]=[b,c,a];
    return curve(outputs,sample,a,b,c,crossing(sample,a,b),crossing(sample,a,c),3);
  }
  // Refine boundaries only. Inherit the plane of the actual cut bed
  // rather than sampling terrain heights again on slopes.
  if (depth) {
    const ab=middle(sample,a,b), bc=middle(sample,b,c), ca=middle(sample,c,a);
    contour(outputs,sample,a,ab,ca,depth-1);
    contour(outputs,sample,ab,b,bc,depth-1);
    contour(outputs,sample,ca,bc,c,depth-1);
    contour(outputs,sample,ab,bc,ca,depth-1);
    return;
  }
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
    boundary(outputs,sample,a,b,c);
  }
  // The toe of a short road bank can land on these same slabs.
  return (x,z) => x >= x0 && x <= x0+CHUNK && z >= z0 && z <= z0+CHUNK && sample(x,0,z).id !== 0;
}
