import { region } from './regions.js';
const MAHE = region().id === 'mahe';
const CZECH = region().id === 'cz';
import { addSprays } from './miru-trees.js';
import { climate } from './climate.js';
// ---- treemodels.js: the trees you stand under ---------------------------------
// The detailed model of each species, built once in code and instanced by
// js/trees.js round the camera. Main thread only.
//
// Every model is authored in CROWN SPACE (see js/treeshapes.js): the crown fills
// the unit sphere at the origin and the ground lies at y = -groundOf(species),
// so the very matrix that places a far crown blob places this model, trunk and
// all, and the two tiers swap without either moving.
//
// A crown is a handful of LOBES, each a geodesic sphere pushed out of round by
// a few waves and overlapping its neighbours. Three things are baked per vertex
// so the shader has nothing to work out:
//   normal   blended toward the crown's centre, so the lobes light as ONE
//            volume with a lit side and a shaded side, not as a bunch of balls
//   aGeoN    the lobe's own normal: where it turns from the eye is where the
//            shader thins the leaves into a ragged edge
//   color    foliage: how open to the sky the vertex is (dark in the creases
//            where lobes meet, dark underneath, dark toward the middle);
//            wood: the bark's own colour
//   uv       x: how much of the wind's sway the vertex takes (0 at the root),
//            y: 1 on foliage, 0 on wood

import * as THREE from 'three';
import { SP, SPECIES, groundOf, geoSphere, smoothNormals } from './treeshapes.js';

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const _col = new THREE.Color();
const lin = (hex) => { _col.setHex(hex); return [_col.r, _col.g, _col.b]; };

export class Soup {
  constructor(yg) {
    this.yg = yg;                       // the ground, in crown space
    this.pos = []; this.nor = []; this.geo = []; this.col = []; this.uv = []; this.idx = [];
    this.lobes = [];
  }
  /** Sway weight of a point at height y: nothing at the root, all of it in the crown. */
  sway(y) { return Math.pow(Math.min(1, Math.max(0, (y - this.yg) / (-0.35 - this.yg))), 1.6); }

  /** One mass of foliage: centre, radii, sphere frequency. Shaded in finish(). */
  lobe(cx, cy, cz, rx, ry, rz, freq, rand, rough = 0.13) {
    const s = geoSphere(freq), n = s.pos.length / 3, base = this.pos.length / 3;
    const k = [];
    for (let i = 0; i < 3; i++) k.push((rand() - 0.5) * 9, (rand() - 0.5) * 9, (rand() - 0.5) * 9, rand() * 6.283);
    for (let i = 0; i < n; i++) {
      const x = s.pos[i * 3], y = s.pos[i * 3 + 1], z = s.pos[i * 3 + 2];
      let d = 0;
      for (let j = 0; j < 12; j += 4) d += Math.sin(x * k[j] + y * k[j + 1] + z * k[j + 2] + k[j + 3]);
      const r = 1 + rough * d / 1.7;
      this.pos.push(cx + x * rx * r, cy + y * ry * r, cz + z * rz * r);
    }
    for (let i = 0; i < s.idx.length; i++) this.idx.push(base + s.idx[i]);
    this.lobes.push({ c: [cx, cy, cz], r: [rx, ry, rz], base, n, tris: s.idx });
  }

  /**
   * A limb: a tube through pts ([x, y, z, radius] each), `sides` round. col0 at
   * the first point, col1 at the last. Open ended: both ends are buried.
   */
  tube(pts, sides, col0, col1) {
    const base = this.pos.length / 3, m = pts.length;
    // ONE reference for the whole limb, picked from where it is going overall:
    // a reference chosen per ring would twist the tube where a limb bends
    const oy = pts[m - 1][1] - pts[0][1];
    const steep = Math.abs(oy) > 0.8 * Math.hypot(pts[m - 1][0] - pts[0][0], oy, pts[m - 1][2] - pts[0][2]);
    for (let i = 0; i < m; i++) {
      const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(m - 1, i + 1)];
      let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
      const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      // a frame round the limb: any reference not along it will do
      let ux, uy, uz;
      if (!steep) { ux = -tz; uy = 0; uz = tx; } else { ux = 0; uy = tz; uz = -ty; }
      const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
      const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux;
      const f = i / (m - 1), w = this.sway(p[1]);
      for (let s = 0; s < sides; s++) {
        const an = s / sides * Math.PI * 2, ca = Math.cos(an), sa = Math.sin(an);
        const nx = ux * ca + vx * sa, ny = uy * ca + vy * sa, nz = uz * ca + vz * sa;
        this.pos.push(p[0] + nx * p[3], p[1] + ny * p[3], p[2] + nz * p[3]);
        this.nor.push(nx, ny, nz); this.geo.push(nx, ny, nz);
        this.col.push(col0[0] + (col1[0] - col0[0]) * f, col0[1] + (col1[1] - col0[1]) * f, col0[2] + (col1[2] - col0[2]) * f);
        this.uv.push(w, 0);
      }
    }
    for (let i = 0; i < m - 1; i++) for (let s = 0; s < sides; s++) {
      const a = base + i * sides + s, b = base + i * sides + (s + 1) % sides, c = a + sides, d = b + sides;
      this.idx.push(a, b, c, b, d, c);
    }
  }

  /** Shade the lobes (they need to know about each other) and hand back a geometry. */
  finish(blend = 0.7) {
    const P = this.pos, wood = this.nor.length / 3;
    const nor = new Float32Array(P.length), geo = new Float32Array(P.length),
      col = new Float32Array(P.length), uv = new Float32Array(P.length / 3 * 2);
    // wood was appended to nor/geo/col/uv as it was built, in order, and every
    // tube is added AFTER the lobes (see the species builders), so it sits at
    // the tail of the position array
    const woodAt = P.length / 3 - wood;
    for (let i = 0; i < wood; i++) {
      const o = (woodAt + i) * 3;
      nor[o] = this.nor[i * 3]; nor[o + 1] = this.nor[i * 3 + 1]; nor[o + 2] = this.nor[i * 3 + 2];
      geo[o] = this.geo[i * 3]; geo[o + 1] = this.geo[i * 3 + 1]; geo[o + 2] = this.geo[i * 3 + 2];
      col[o] = this.col[i * 3]; col[o + 1] = this.col[i * 3 + 1]; col[o + 2] = this.col[i * 3 + 2];
      uv[(woodAt + i) * 2] = this.uv[i * 2]; uv[(woodAt + i) * 2 + 1] = 0;
    }
    for (const L of this.lobes) {
      const sub = new Float32Array(L.n * 3);
      for (let i = 0; i < L.n * 3; i++) sub[i] = P[L.base * 3 + i];
      const tn = smoothNormals(sub, L.tris);
      for (let i = 0; i < L.n; i++) {
        const o = (L.base + i) * 3, x = P[o], y = P[o + 1], z = P[o + 2];
        // how far outside every OTHER lobe this vertex is: the crease where
        // two masses of leaves meet sees no sky
        let open = 1;
        for (const M of this.lobes) {
          if (M === L) continue;
          const d = Math.hypot((x - M.c[0]) / M.r[0], (y - M.c[1]) / M.r[1], (z - M.c[2]) / M.r[2]) - 1;
          if (d < open) open = d;
        }
        const crease = smooth(-0.10, 0.32, open);
        const rad = Math.hypot(x, y, z), up = smooth(-1.0, 0.45, y);
        const ao = (0.54 + 0.46 * crease) * (0.72 + 0.28 * smooth(0.25, 0.95, rad)) * (0.66 + 0.34 * up);
        col[o] = ao * (0.93 + 0.07 * up); col[o + 1] = ao; col[o + 2] = ao * (0.98 - 0.10 * up);
        geo[o] = tn[i * 3]; geo[o + 1] = tn[i * 3 + 1]; geo[o + 2] = tn[i * 3 + 2];
        const rl = rad || 1;
        let nx = tn[i * 3] * (1 - blend) + x / rl * blend, ny = tn[i * 3 + 1] * (1 - blend) + y / rl * blend,
          nz = tn[i * 3 + 2] * (1 - blend) + z / rl * blend;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nor[o] = nx / nl; nor[o + 1] = ny / nl; nor[o + 2] = nz / nl;
        uv[(L.base + i) * 2] = 1; uv[(L.base + i) * 2 + 1] = 1;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('aGeoN', new THREE.BufferAttribute(geo, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(this.idx), 1));
    return g;
  }
}

// Fluted bases and receding buttress roots, inside the existing tree
// footprint. Use a separate stream so adding roots never moves a leaf.
function roots(S,tau,bark,dark,phase) {
  const rand=rng(317+Math.floor(phase*10000));
  for (let i=0;i<5;i++) {
    const a=phase+i*2.4+.34*rand(), c=Math.cos(a), s=Math.sin(a);
    const reach=tau*(1.9+1.23*rand());
    S.tube([[.46*tau*c,S.yg+.07+.09*rand(),.46*tau*s,.53*tau],
      [1.12*tau*c,S.yg+.015,1.12*tau*s,.46*tau],
      [reach*c-.26*s*tau,S.yg-.025,reach*s+.26*c*tau,.12*tau]],4,bark,dark);
  }
}

// ---- the trunk every broadleaf shares -----------------------------------------
// Root flare, a slight bend, a fork low in the crown and limbs out to the
// masses of leaves they carry. `tips` are the points the limbs reach for.
function woodInto(S, sp, rand, forkY, tips, leaderTo) {
  const yg = S.yg, tau = SPECIES[sp].tau;
  const bark = lin(SPECIES[sp].bark), dark = bark.map((c) => c * 0.8);
  const bx = (rand() - 0.5) * 0.14, bz = (rand() - 0.5) * 0.14, len = forkY - yg;
  S.tube([
    [0, yg - 0.06, 0, tau * 1.7], [0, yg + len * 0.07, 0, tau * 1.08],
    [bx * 0.6, yg + len * 0.45, bz * 0.6, tau * 0.94], [bx, forkY, bz, tau * 0.82],
  ], 8, bark, bark);
  S.tube([[bx, forkY - 0.02, bz, tau * 0.66], [bx * 0.6 + leaderTo[0] * 0.4, (forkY + leaderTo[1]) / 2, bz * 0.6 + leaderTo[2] * 0.4, tau * 0.46],
    [leaderTo[0], leaderTo[1], leaderTo[2], tau * 0.16]], 6, bark, dark);
  if (CZECH) roots(S,tau,bark,dark,11*bx+9*bz);
  for (const t of tips) {
    if (CZECH) {
      // Asymmetric leaders with a lateral fork below each leaf cluster.
      const ax=t[0]-bx, az=t[2]-bz, lift=t[1]-forkY;
      const side=rand()<.5?-1:1, bend=side*(.06+.23*rand());
      const mx=bx+ax*.62+az*bend, mz=bz+az*.62-ax*bend;
      const my=forkY+lift*(.14+.27*rand());
      S.tube([[bx,forkY-.025,bz,tau*.53],[mx,my,mz,tau*.32],
        [t[0],t[1],t[2],tau*.12]],5,bark,dark);
      const x=mx+ax*.46-az*side*.54, z=mz+az*.46+ax*side*.54;
      S.tube([[mx,my,mz,tau*.21],[x,my+.035,z,tau*.12],
        [x+ax*.48,my+.14+rand()*.16,z+az*.39,.002]],3,bark,dark);
      continue;
    }
    const mx = bx + (t[0] - bx) * 0.5, mz = bz + (t[2] - bz) * 0.5, my = forkY + (t[1] - forkY) * 0.36;
    S.tube([[bx, forkY - 0.03, bz, tau * 0.56], [mx, my, mz, tau * 0.38], [t[0], t[1], t[2], tau * 0.13]], 5, bark, dark);
  }
}

// A broadleaf crown by numbers. A: the wide lower ring of lobes, B: the upper
// ring, then a top and a skirt of small low ones. Every species below is this
// one function with a different table, which is how they stay one family while
// a chestnut still reads as a dome and a plane as an open, lighter tree.
const BROAD = {
  [SP.LINDEN]:   { core: [0.60, 0.70], A: [5, 0.50, -0.27, 0.46, 0.92], B: [4, 0.35, 0.40, 0.40, 1.0], top: [0.72, 0.30], low: [3, 0.54, -0.66, 0.30], fork: -0.74 },
  [SP.MAPLE]:    { core: [0.62, 0.64], A: [5, 0.52, -0.16, 0.45, 0.95], B: [4, 0.38, 0.40, 0.42, 0.95], top: [0.66, 0.34], low: [2, 0.50, -0.62, 0.30], fork: -0.72 },
  [SP.CHESTNUT]: { core: [0.66, 0.70], A: [4, 0.46, -0.24, 0.54, 0.95], B: [3, 0.34, 0.36, 0.48, 1.0], top: [0.64, 0.38], low: [3, 0.52, -0.64, 0.34], fork: -0.76 },
  [SP.PLANE]:    { core: [0.50, 0.62], A: [4, 0.54, -0.20, 0.40, 0.90], B: [3, 0.42, 0.34, 0.38, 0.95], top: [0.70, 0.30], low: [2, 0.50, -0.60, 0.26], fork: -0.80 },
  [SP.OAK]:      { core: [0.60, 0.62], A: [6, 0.56, -0.18, 0.42, 0.80], B: [4, 0.40, 0.34, 0.42, 0.85], top: [0.62, 0.36], low: [3, 0.60, -0.56, 0.30], fork: -0.78 },
  [SP.FRUIT]:    { core: [0.60, 0.62], A: [4, 0.46, -0.12, 0.46, 0.95], B: [0, 0, 0, 0, 1], top: [0.56, 0.40], low: [2, 0.46, -0.56, 0.32], fork: -0.82 },
  // an ash carries its leaf high and upswept, with little under it; a robinia
  // is a few separate masses on dark limbs with the sky between them (the
  // small core is the point); a cherry is a vase: nothing hangs below the fork
  [SP.ASH]:      { core: [0.52, 0.66], A: [4, 0.50, -0.10, 0.42, 1.05], B: [3, 0.36, 0.44, 0.38, 1.10], top: [0.74, 0.28], low: [2, 0.44, -0.58, 0.26], fork: -0.70 },
  [SP.ROBINIA]:  { core: [0.38, 0.50], A: [3, 0.56, -0.08, 0.40, 0.85], B: [3, 0.44, 0.42, 0.36, 0.90], top: [0.70, 0.26], low: [1, 0.52, -0.50, 0.24], fork: -0.62 },
  [SP.CHERRY]:   { core: [0.56, 0.58], A: [5, 0.48, -0.04, 0.42, 0.90], B: [3, 0.34, 0.42, 0.38, 0.90], top: [0.62, 0.34], low: [0, 0, 0, 0], fork: -0.86 },
};
const SMALL = new Set([SP.FRUIT, SP.CHERRY]);    // a 6 m tree: coarser lobes are enough
function broadleaf(sp, variant) {
  const T = BROAD[sp], rand = rng(977 * (sp + 1) + 131 * variant), S = new Soup(-groundOf(sp));
  const big = SMALL.has(sp) ? 2 : 3;
  S.lobe((rand() - 0.5) * 0.08, 0.04, (rand() - 0.5) * 0.08, T.core[0], T.core[1], T.core[0], 2, rand);
  const tips = [], a0 = rand() * 6.283;
  for (let i = 0; i < T.A[0]; i++) {
    const a = a0 + (i + (rand() - 0.5) * 0.5) / T.A[0] * 6.283, d = T.A[1] * (0.88 + 0.24 * rand());
    const y = T.A[2] + (rand() - 0.5) * 0.2, r = T.A[3] * (0.9 + 0.2 * rand());
    S.lobe(Math.cos(a) * d, y, Math.sin(a) * d, r, r * T.A[4], r, big, rand);
    if (tips.length < 4) tips.push([Math.cos(a) * d * 0.72, y - 0.05, Math.sin(a) * d * 0.72]);
  }
  const b0 = rand() * 6.283;
  for (let i = 0; i < T.B[0]; i++) {
    const a = b0 + (i + (rand() - 0.5) * 0.5) / T.B[0] * 6.283, d = T.B[1] * (0.85 + 0.3 * rand());
    const y = T.B[2] + (rand() - 0.5) * 0.16, r = T.B[3] * (0.9 + 0.2 * rand());
    S.lobe(Math.cos(a) * d, y, Math.sin(a) * d, r, r * T.B[4], r, 2, rand);
  }
  const tx = (rand() - 0.5) * 0.16, tz = (rand() - 0.5) * 0.16;
  S.lobe(tx, T.top[0], tz, T.top[1], T.top[1], T.top[1], 2, rand);
  const l0 = rand() * 6.283;
  for (let i = 0; i < T.low[0]; i++) {
    const a = l0 + (i + (rand() - 0.5) * 0.6) / T.low[0] * 6.283, r = T.low[3] * (0.9 + 0.2 * rand());
    S.lobe(Math.cos(a) * T.low[1], T.low[2] + (rand() - 0.5) * 0.1, Math.sin(a) * T.low[1], r, r * 0.78, r, 2, rand);
  }
  woodInto(S, sp, rand, T.fork, tips, [tx * 0.5, 0.25, tz * 0.5]);
  return S.finish();
}

// A Lombardy poplar: a column of lobes round a stem that runs to the top. The
// crown is five times taller than wide, so a lobe flat in crown space is a
// tall one in the world.
function poplar(variant) {
  const sp = SP.POPLAR, rand = rng(4421 + 77 * variant), S = new Soup(-groundOf(sp));
  for (let i = 0; i < 8; i++) {
    const t = i / 7, y = -0.84 + t * 1.62;
    const r = 0.80 * (1 - 0.52 * Math.pow(t, 1.6)) * (0.9 + 0.2 * rand()) * (i === 0 ? 0.8 : 1);
    S.lobe((rand() - 0.5) * 0.26, y, (rand() - 0.5) * 0.26, r, 0.19, r, 2, rand, 0.11);
  }
  const bark = lin(SPECIES[sp].bark), tau = SPECIES[sp].tau;
  S.tube([[0, S.yg - 0.02, 0, tau * 1.6], [0, S.yg + 0.05, 0, tau], [0.02, -0.5, 0.01, tau * 0.8], [0, 0.5, 0, tau * 0.25]], 7, bark, bark);
  return S.finish(0.7);
}

// A birch: small masses of leaf hung round a white stem, with air between them.
function birch(variant) {
  const sp = SP.BIRCH, rand = rng(8803 + 59 * variant), S = new Soup(-groundOf(sp));
  const tips = [];
  for (let i = 0; i < 10; i++) {
    const t = i / 9, y = -0.74 + t * 1.5, a = i * 2.39996 + rand() * 0.6;
    const d = (0.46 - 0.30 * Math.max(0, y)) * (0.8 + 0.4 * rand()) * (i === 9 ? 0.2 : 1);
    const r = 0.36 - 0.07 * t + 0.05 * rand();
    S.lobe(Math.cos(a) * d, y, Math.sin(a) * d, r, r * 1.12, r, 2, rand, 0.16);
    if (i % 3 === 1) tips.push([Math.cos(a) * d * 0.8, y + 0.05, Math.sin(a) * d * 0.8]);
  }
  const white = lin(SPECIES[sp].bark), foot = lin(0x5a534b), twig = lin(0x4d4238), tau = SPECIES[sp].tau;
  const bx = (rand() - 0.5) * 0.1;
  S.tube([[0, S.yg - 0.03, 0, tau * 1.5], [0, S.yg + 0.12, 0, tau * 1.05]], 7, foot, foot);
  S.tube([[0, S.yg + 0.12, 0, tau * 1.05], [bx, -0.9, 0, tau * 0.8], [bx * 0.5, 0, 0.02, tau * 0.5], [0, 0.72, 0, tau * 0.14]], 7, white, white);
  for (const t of tips) S.tube([[bx * 0.7, t[1] - 0.3, 0, tau * 0.3], [t[0], t[1], t[2], tau * 0.1]], 4, twig, twig);
  return S.finish(0.62);
}

// A spruce is not lobes but TIERS: skirts of branches, each drooping a little
// over the one below, drawn as one turned profile whose rim waves in and out.
function spruce(variant, buildStem) {
  const sp = SP.SPRUCE, rand = rng(1907 + 43 * variant), yg = -groundOf(sp);
  const TIERS = 8, SEG = 16, Y0 = -0.80, RISE = 1.80 / TIERS;
  const pos = [], nor = [], col = [], uv = [], idx = [];
  // An irregular drooping fringe, a rounded shoulder facing the sky and a
  // recess under the next set of boughs. All three follow the same fingers.
  // The authored pitch doubles as exposure in both the atlas and near mesh.
  const ring = (y, r, shade, pitch, wave, ph, wob) => {
    for (let s = 0; s < SEG; s++) {
      const a = s / SEG * 2 * Math.PI;
      const finger = Math.sin(6 * a + ph) * .64 + Math.sin(3 * a + ph * 1.7) * .36;
      const k = 1 + wave * finger;
      const x = Math.cos(a) * r * k, z = Math.sin(a) * r * k;
      pos.push(x, y + wob * (.48 * Math.sin(2 * a + ph) - .72 * finger), z);
      const up = pitch + wave * finger, side = Math.sqrt(1 - up * up);
      nor.push(Math.cos(a) * side, up, Math.sin(a) * side);
      const light = shade * (1 + wave * finger * .47);
      col.push(light * 0.96, light, light * 0.94); uv.push(1, 1);
    }
  };
  ring(Y0 - 0.03, 0.06, 0.34, -.65, 0, 0, 0);
  for (let i = 0; i < TIERS; i++) {
    const t = i / TIERS, y = Y0 + i * RISE, R = 1.38 * Math.pow(1 - t, 0.9) + 0.05, ph = rand() * 6.283;
    // the rim hangs below where the skirt starts, and the skirt climbs to ABOVE
    // the next rim: each tier overlaps the one over it, as drooping boughs do
    ring(y - .07, R, .59 + .18 * t, -.18, .21, ph, .053);
    ring(y + .005, R * .83, .83 + .09 * t, .56, .19, ph, .04);
    ring(y + RISE * 1.08, R * .34, .36 + .20 * t, -.11, .08, ph, .012);
  }
  ring(1.04, .012, 1., .82, 0, 0, 0);
  const rows = pos.length / 3 / SEG;
  for (let j = 0; j < rows - 1; j++) for (let s = 0; s < SEG; s++) {
    const a = j * SEG + s, b = j * SEG + (s + 1) % SEG, c = a + SEG, d = b + SEG;
    idx.push(a, c, b, b, c, d);
  }
  const P = new Float32Array(pos), geoN = smoothNormals(P, idx);
  // Area-weighted normals turn almost straight down at the rolled edge.
  // Retain a radial component there so the alpha test cannot cut off a tier.
  for (let i = 0; i < geoN.length; i += 3) {
    const x = geoN[i] + nor[i], y = geoN[i+1] + nor[i+1], z = geoN[i+2] + nor[i+2];
    const l = Math.hypot(x, y, z) || 1;
    geoN[i] = x/l; geoN[i+1] = y/l; geoN[i+2] = z/l;
  }
  // the stem, appended by hand: this model has no Soup
  const S = new Soup(yg), bark = lin(SPECIES[sp].bark), tau = SPECIES[sp].tau;
  if (buildStem) buildStem(S);
  else S.tube([[0, yg - 0.02, 0, tau * 1.7], [0, yg + 0.06, 0, tau], [0, 0.2, 0, tau * 0.35]], 7, bark, bark);
  const off = pos.length / 3;
  const g = new THREE.BufferGeometry();
  const cat = (a, b) => { const o = new Float32Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
  g.setAttribute('position', new THREE.BufferAttribute(cat(P, S.pos), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(cat(nor, S.nor), 3));
  g.setAttribute('aGeoN', new THREE.BufferAttribute(cat(geoN, S.geo), 3));
  g.setAttribute('color', new THREE.BufferAttribute(cat(col, S.col), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(cat(uv, S.uv), 2));
  const all = new Uint16Array(idx.length + S.idx.length);
  all.set(idx); for (let i = 0; i < S.idx.length; i++) all[idx.length + i] = S.idx[i] + off;
  g.userData.spruce = { variant, stem: off, firstIndex: idx.length };
  g.setIndex(new THREE.BufferAttribute(all, 1));
  return g;
}

// A Scots pine: a long bare stem, grey at the foot and fox-orange under the
// crown, and a flat-topped crown of a few broad cushions.
function pine(variant) {
  const sp = SP.PINE, rand = rng(6113 + 31 * variant), S = new Soup(-groundOf(sp));
  S.lobe(0.02, 0.22, 0, 0.58, 0.36, 0.58, 3, rand, 0.15);
  const tips = [], a0 = rand() * 6.283;
  for (let i = 0; i < 4; i++) {
    const a = a0 + (i + (rand() - 0.5) * 0.6) / 4 * 6.283, d = 0.52 * (0.85 + 0.3 * rand());
    const y = -0.22 + rand() * 0.42, r = 0.44 * (0.9 + 0.2 * rand());
    S.lobe(Math.cos(a) * d, y, Math.sin(a) * d, r, r * 0.66, r, 3, rand, 0.15);
    tips.push([Math.cos(a) * d * 0.7, y - 0.12, Math.sin(a) * d * 0.7]);
  }
  S.lobe((rand() - 0.5) * 0.3, 0.60, (rand() - 0.5) * 0.3, 0.40, 0.28, 0.40, 2, rand, 0.15);
  // Short needle fans on the outer forks break the flat canopy into shelves
  // visible from below. A separate seed leaves the existing wood in place.
  const fan = rng(739 + 201 * variant);
  for (const [x, y, z] of tips) {
    const side = fan() < .5 ? 1 : -1;
    S.lobe(1.47*x - .37*z*side, y - .12, 1.47*z + .37*x*side,
      .35, .141, .34, 2, fan, .19);
    S.lobe(1.04*x + .25*z*side, y - .28, 1.04*z - .25*x*side,
      .29, .132, .30, 2, fan, .19);
  }
  const foot = lin(0x6e6157), fox = lin(SPECIES[sp].bark), tau = SPECIES[sp].tau, yg = S.yg;
  const bx = (rand() - 0.5) * 0.3, bz = (rand() - 0.5) * 0.3;
  S.tube([[0, yg - 0.05, 0, tau * 1.5], [0, yg + 0.2, 0, tau * 1.05], [bx * 0.4, yg * 0.55, bz * 0.4, tau * 0.9],
    [bx, -0.95, bz, tau * 0.72], [bx * 0.6, 0.1, bz * 0.6, tau * 0.3]], 8, foot, fox);
  for (const t of tips) S.tube([[bx, -0.9, bz, tau * 0.42], [t[0] * 0.6 + bx * 0.4, (t[1] - 0.9) / 2 - 0.1, t[2] * 0.6 + bz * 0.4, tau * 0.3], [t[0], t[1], t[2], tau * 0.12]], 5, fox, fox);
  // the dead stubs every pine keeps below its crown
  for (let i = 0; i < 2; i++) {
    const a = rand() * 6.283, y = -1.25 - i * 0.55 - rand() * 0.3, l = 0.22 + rand() * 0.14;
    S.tube([[bx * 0.6, y, bz * 0.6, tau * 0.2], [bx * 0.6 + Math.cos(a) * l, y + 0.07, bz * 0.6 + Math.sin(a) * l, tau * 0.07]], 4, foot, foot);
  }
  return S.finish(0.62);
}

// A white willow: a low dome whose boughs arch over at the shoulder and hang
// in curtains most of the way to the ground. The curtains are tall thin lobes
// set round the rim, which is the one silhouette no other tree here has.
function willow(variant) {
  const sp = SP.WILLOW, rand = rng(5231 + 67 * variant), S = new Soup(-groundOf(sp));
  S.lobe((rand() - 0.5) * 0.06, 0.34, (rand() - 0.5) * 0.06, 0.60, 0.50, 0.60, 3, rand, 0.12);
  const tips = [], a0 = rand() * 6.283;
  for (let i = 0; i < 5; i++) {
    const a = a0 + (i + (rand() - 0.5) * 0.5) / 5 * 6.283, d = 0.50 * (0.9 + 0.2 * rand());
    const y = 0.14 + (rand() - 0.5) * 0.14, r = 0.40 * (0.9 + 0.2 * rand());
    S.lobe(Math.cos(a) * d, y, Math.sin(a) * d, r, r * 0.82, r, 3, rand, 0.12);
    if (tips.length < 4) tips.push([Math.cos(a) * d * 0.7, y + 0.08, Math.sin(a) * d * 0.7]);
  }
  const c0 = rand() * 6.283;
  for (let i = 0; i < 7; i++) {
    const a = c0 + (i + (rand() - 0.5) * 0.6) / 7 * 6.283, d = 0.66 * (0.92 + 0.16 * rand());
    const r = 0.21 * (0.85 + 0.3 * rand()), ry = 0.44 * (0.85 + 0.3 * rand());
    S.lobe(Math.cos(a) * d, -0.26 + (rand() - 0.5) * 0.12, Math.sin(a) * d, r, ry, r, 2, rand, 0.10);
  }
  woodInto(S, sp, rand, -0.56, tips, [0, 0.30, 0]);
  return S.finish(0.6);
}

// A shrub never becomes a near model (js/trees.js keeps it on the far tier at
// any distance), but the far tier paints every crown from a model
// (js/treeimpostor.js), so it gets one for that: a low cushion of overlapping
// lobes reaching down to the ground, no wood worth drawing.
export function shrubModel(variant) {
  const sp = SP.SHRUB, rand = rng(3301 + 53 * variant), S = new Soup(-groundOf(sp));
  S.lobe((rand() - 0.5) * 0.08, -0.16, (rand() - 0.5) * 0.08, 0.64, 0.76, 0.64, 2, rand, 0.15);
  const a0 = rand() * 6.283;
  for (let i = 0; i < 5; i++) {
    const a = a0 + (i + (rand() - 0.5) * 0.5) / 5 * 6.283, d = 0.44 * (0.85 + 0.3 * rand());
    const r = 0.42 * (0.85 + 0.3 * rand());
    S.lobe(Math.cos(a) * d, -0.42 + rand() * 0.3, Math.sin(a) * d, r, r * 0.9, r, 2, rand, 0.17);
  }
  S.lobe((rand() - 0.5) * 0.2, 0.42, (rand() - 0.5) * 0.2, 0.40, 0.34, 0.40, 2, rand, 0.15);
  return S.finish(0.6);
}

// A coconut palm (Mahé, js/regions.js): a long grey stem that bows as it
// climbs, a knot of green nuts under the crown, and a dozen pinnate fronds
// arching out and down from the top. The fronds are ribbons, not lobes: a V
// of leaflets hanging either side of the midrib, two-sided because a palm is
// mostly seen from under it. They are built on the wood path (Soup.tube's
// arrays) and handed to the shader as FOLIAGE afterwards, so they take the
// crown colour and the leaf lighting like any other leaves.
function islandCanopy(sp, variant) {
  const rand = rng(9305 + sp*139 + variant*97);
  const S = new Soup(-groundOf(sp)), yg = S.yg;
  const mangrove = sp === SP.WILLOW;
  const umbrella = sp === SP.PLANE || sp === SP.OAK;
  const bark = lin(SPECIES[sp].bark), dark = bark.map(c=>c*.6);
  // A spreading fork and layered, irregular masses of foliage. Tall
  // umbrella trees let the light reach the understory between branches.
  const tier = umbrella ? .23 : -.04;
  S.lobe(0,.52,0,.57,.45,.56,2,rand,.19);
  const arms = [];
  for(let i=0;i<10;i++) {
    const a = i*2.4+rand()*.45, r = .46 + rand()*.28;
    const x = Math.sin(a)*r, z = Math.cos(a)*r;
    const y = tier + (i%2 ? .22 : -.23) + rand()*.18;
    const w = .32 + rand()*.19;
    S.lobe(x,y,z,w,umbrella ? .3 : .47,w,2,rand,.24);
    S.lobe(x*.88,y+.2,z*.88,w*.95,.31,w*.84,1,rand,.23);
    const fork = -.52 - .55*rand(), elbow = .22 + rand()*.33;
    arms.push([[0,fork,0,.036],[x*elbow,.51*fork+.49*y,z*elbow,.025],[x,y,z,.008]]);
  }
  S.tube([[0,yg-.1,0,.108],[.025,yg+.42,0,.072],[0,-.8,0,.053],[0,.46,0,.019]],7,dark,bark);
  for(const a of arms) S.tube(a,4,bark,dark);
  if (!mangrove) for(let j=0;j<5;j++) {
    const a=j*2.4, x=Math.cos(a), z=Math.sin(a), r=.14+.11*rand();
    S.tube([[0,yg+.19+rand()*.16,0,.058],[x*r*.65,yg+.026,z*r*.65,.044],[x*r,yg-.13,z*r,.009]],4,bark,dark);
  }
  if (mangrove) for(let j=0;j<7;j++) {
    const a = j*.897, x = Math.cos(a)*.52, z = Math.sin(a)*.52;
    S.tube([[0,-.56,0,.044],[x*.78,yg+.47,z*.78,.028],[x,yg-.12,z,.019]],4,dark,bark);
  }
  return S.finish(.45);
}

function palm(variant) {
  const sp = SP.PALM, rand = rng(7717 + 41 * variant), S = new Soup(-groundOf(sp)), yg = S.yg;
  const bow = 0.18 + rand() * 0.16, ba = rand() * 6.283;       // where the stem leans
  const top = [Math.cos(ba) * bow, 0.02, Math.sin(ba) * bow];
  // the nuts first: they are lobes, and lobes come before anything on the wood path
  for (let i = 0; i < 5; i++) {
    const a = rand() * 6.283, d = 0.045 + rand() * 0.03;
    S.lobe(top[0] + Math.cos(a) * d, -0.16 - rand() * 0.06, top[2] + Math.sin(a) * d, 0.045, 0.10, 0.045, 1, rand, 0.04);
  }
  const frondFrom = S.nor.length / 3;
  const n = 14 + Math.floor(rand() * 3), a0 = rand() * 6.283;
  for (let f = 0; f < n; f++) {
    const a = a0 + (f + (rand() - 0.5) * 0.5) / n * 6.283, ca = Math.cos(a), sa = Math.sin(a);
    const len = 0.905 + rand() * 0.115, rise = 0.25 + rand() * 0.35;   // the young ones stand up
    const droop = 0.49 + rand() * 0.60, w = 0.122 + rand() * 0.039;
    const SEG = 13, rows = [];
    for (let k = 0; k <= SEG; k++) {
      const t = k / SEG, r = t * len;
      const y = top[1] + rise * Math.sin(Math.PI * t * 0.8) - droop * t * t;
      const hw = w * Math.sin(Math.PI * Math.pow(t,.8)) * (k%2 ? 1.13 : .52 + .4*rand());   // narrow at both ends
      const cx = top[0] + ca * r, cz = top[2] + sa * r;
      // leaflets hang either side of the rib: the edges sit lower than the middle
      rows.push([[cx - sa * hw, y - hw * 0.9, cz + ca * hw], [cx, y, cz], [cx + sa * hw, y - hw * 0.9, cz - ca * hw]]);
    }
    const base = S.pos.length / 3;
    for (let k = 0; k <= SEG; k++) {
      const p = rows[k], q = rows[Math.min(SEG, k + 1)], o = rows[Math.max(0, k - 1)];
      const tx = q[1][0] - o[1][0], ty = q[1][1] - o[1][1], tz = q[1][2] - o[1][2];
      for (let side = 0; side < 2; side++) {      // two faces, each with its own normal
        for (let c = 0; c < 3; c++) {
          const v = p[c];
          const row = rows[Math.max(1,Math.min(SEG-1,k))];
          const ax = row[2][0] - row[0][0], ay = row[2][1] - row[0][1], az = row[2][2] - row[0][2];
          let nx = ty * az - tz * ay, ny = tz * ax - tx * az, nz = tx * ay - ty * ax;
          const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
          if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
          if (side) { nx = -nx; ny = -ny; nz = -nz; }
          S.pos.push(v[0], v[1], v[2]);
          S.nor.push(nx, ny, nz); S.geo.push(nx, ny, nz);
          const shade = (side ? .69 : 1.02) * (c === 1 ? .87 : 1) * (1 - .24*k/SEG);
          S.col.push(shade, shade, shade);
          S.uv.push(Math.min(1, 0.35 + 0.65 * k / SEG), 1);
        }
      }
    }
    for (let k = 0; k < SEG; k++) for (let c = 0; c < 2; c++) {
      const A = base + k * 6 + c, B = A + 1, C = A + 6, D = C + 1;
      S.idx.push(A, C, B, B, C, D);                            // upper face
      S.idx.push(A + 3, B + 3, C + 3, B + 3, D + 3, C + 3);    // under face, the other winding
    }
  }
  const frondTo = S.nor.length / 3;
  // the stem: ringed grey, thickest at the foot, bowing out under the crown
  const bark = lin(SPECIES[sp].bark), foot = bark.map((c) => c * 0.82), tau = SPECIES[sp].tau;
  const pts = [];
  for (let k = 0; k <= 8; k++) {
    const t = k / 8, bend = t * t;
    pts.push([top[0] * bend, yg - 0.05 + (top[1] - 0.12 - yg + 0.05) * t, top[2] * bend,
      tau * (k === 0 ? 1.6 : 1.15 - 0.35 * t)]);
  }
  S.tube(pts, 7, foot, bark);
  const g = S.finish(0.55);
  // the fronds back to foliage: leaf lighting, the instance's crown colour
  const uv = g.getAttribute('uv'), woodAt = g.getAttribute('position').count - S.nor.length / 3;
  for (let i = frondFrom; i < frondTo; i++) uv.setY(woodAt + i, 1);
  return g;
}

function islandPalm(variant) {
  const sp = SP.PALM, rand = rng(7717 + 41 * variant), S = new Soup(-groundOf(sp)), yg = S.yg;
  const top = [0, .02, 0];
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4, d = .07;
    S.lobe(Math.cos(a)*d, -.11-rand()*.08, Math.sin(a)*d, .055,.12,.055, 1, rand,.05);
  }
  const frondFrom = S.nor.length / 3;
  // The youngest fronds fold up. Older, wider blades droop further each whorl.
  // Pairs of separated leaflets share a narrow continuous midrib.
  const a0 = rand()*6.283;
  for (let f=0; f<18; f++) {
    const age = (f+rand()*.78)/18, a = a0 + f*2.39996 + rand()*.28;
    const ca = Math.cos(a), sa = Math.sin(a);
    const reach = .41 + .61*Math.sin(age*2.45) + .09*rand();
    const rise = 1.25 - .91*age + .12*rand();
    const fall = .21 + 1.33*age + .28*rand(), bend = (rand()-.5)*.37;
    const span = .095 + .076*Math.sin(age*2.8) + .03*rand();
    function point(t, across, tip) {
      const curve = t*t, r = reach*t;
      const w = bend*curve + across;
      const y = .02 + rise*Math.sin(1.84*t) - fall*curve - tip;
      return [ca*r-sa*w, y, sa*r+ca*w];
    }
    const N=7;
    // The central rib has shared vertices. Each pinna has two tips with
    // different lengths. Two windings, with independent normals.
    const rib=[];
    function vertex(v,t,side,shade){
      const o=S.pos.length/3, dy=rise*1.84*Math.cos(1.84*t)-2*fall*t;
      const slope=.7*side;
      const norm=Math.hypot(dy, reach*2.6, slope);
      for(let face=0;face<2;face++) {
        const sign=(face?-1:1)/norm;
        const n=[(-dy*ca-sa*slope)*sign,reach*2.6*sign,(-dy*sa+ca*slope)*sign];
        S.pos.push(...v); S.geo.push(...n); S.nor.push(...n);
        const lum=shade*(face?.68:1.04)*(1-.18*age);
        S.col.push(lum,lum,lum); S.uv.push(.28+.7*t,1);
      }
      return o;
    }
    for(let i=0;i<=N;i++)rib.push(vertex(point(i/N,0,0),i/N,0,.94));
    for(let i=0;i<N;i++) {
      const t=i/N, u=(i+1)/N, w=span*Math.pow(Math.sin(Math.PI*(t+.052)),.66);
      for(const side of [-1,1]){
        const l=w*(.83+rand()*.32), d=l*(1.55+rand()*.88);
        const k=.74+.27*rand(), sweep=.45*l;
        const v=vertex(point(t+sweep+.013,l*side,d),t,side,k);
        const q=vertex(point(u+sweep-.021,l*side*.88,d*.89),u,side,k);
        const p=side>0?rib[i]:rib[i+1],b=side>0?rib[i+1]:rib[i];
        const e=side>0?v:q,f=side>0?q:v;
        S.idx.push(p,e,b,b,e,f,p+1,b+1,e+1,b+1,f+1,e+1);
      }
    }
  }
  const frondTo = S.nor.length / 3;
  // the stem: ringed grey, thickest at the foot, bowing out under the crown
  const bark = lin(SPECIES[sp].bark), foot = bark.map((c) => c * 0.82), tau = SPECIES[sp].tau;
  const pts = [];
  for (let k = 0; k <= 8; k++) {
    const t = k / 8, bend = 4*t*(1-t);
    pts.push([.135 * bend, yg - 0.05 + (top[1] - 0.055 - yg + 0.05) * t, .065 * bend,
      tau * (k === 0 ? 1.6 : 1.15 - 0.35 * t)]);
  }
  S.tube(pts, 7, foot, bark);
  const g = S.finish(0.55);
  // the fronds back to foliage: leaf lighting, the instance's crown colour
  const uv = g.getAttribute('uv'), woodAt = g.getAttribute('position').count - S.nor.length / 3;
  for (let i = frondFrom; i < frondTo; i++) uv.setY(woodAt + i, 1);
  return g;
}

// Woody forks are also baked into the distant billboards.
export function avenueLinden(variant, sp = SP.LINDEN) {
  return bareTree(sp, variant, !climate.bare);
}

function bareTree(sp, variant, foliage = false) {
  const tips = [];
  const rand = rng(4711 + 9367 * variant + 599 * sp);
  const S = new Soup(-groundOf(sp)), tau = SPECIES[sp].tau;
  const bark = lin(SPECIES[sp].bark).map(c => .64 * c);
  const dark = bark.map(c => c * .54);
  const start = sp === SP.POPLAR ? -.91 : -.69 - .11 * rand();
  const kink = (rand() - .5) * .14;
  const stem = [[0, S.yg - .05, 0, tau * 1.55], [0, S.yg + .08, 0, tau],
    [kink * .4, (S.yg + start) * .5, 0, tau * .89], [kink, start, 0, tau * .80],
    [.02, .06, .02, tau * .55], [-.05, .54, .06, tau * .26], [.06, .98, .015, .003]];
  if (foliage) {
    // Offset the lower forks in both axes while keeping the foot fixed.
    stem[2][2]=.04*(variant?1:-1);
    stem[3][2]=.07*(variant?1:-1);
    stem[3][1]-=.075;
  }
  S.tube(stem, 7, bark, dark);

  function branch(x, y, z, angle, span, lift, r, depth) {
    const a = angle + .24 * (rand() - .5), b = a + rand() * .8 - .4;
    const mx = x + span * .47 * Math.cos(a), mz = z + span * .47 * Math.sin(a);
    const my = y + lift * (foliage ? .10 + rand() * .48 : .33 + rand() * .24);
    const ex = mx + span * .53 * Math.cos(b), ez = mz + span * .53 * Math.sin(b), ey = y + lift;
    S.tube([[x, y, z, r], [mx, my, mz, r * .65], [ex, ey, ez, r * (depth ? .31 : .035)]],
      depth === 2 ? 4 : 3, bark, dark);
    if (!depth) {
      if (foliage) tips.push([ex,ey,ez], [mx,my,mz]);
      return;
    }
    const k = rand() < .5 ? 1 : -1;
    branch(mx, my, mz, b + k * (.5 + rand()), span * (.52 + rand() * .20), lift * (.63 + rand() * .30), r * .49, depth - 1);
    branch(ex, ey, ez, b - k * (.24 + rand()), span * (.25 + rand() * .26), lift * (.38 + rand() * .38), r * .39, depth - 1);
    if (depth > 1) branch(ex, ey, ez, b + k * .66, span * .32, lift * .56, r * .38, 0);
  }
  // Start every branch on the actual bent trunk, even the highest forks.
  const count = sp === SP.BIRCH ? 10 : sp === SP.OAK ? 15 : 12;
  for (let i = 0, j = 3; i < count; i++) {
    const k = i / count, y = start + 1.35 * k;
    while (stem[j + 1][1] < y) j++;
    const a = stem[j], b = stem[j + 1], f = (y - a[1]) / (b[1] - a[1]);
    const span = (.43 + rand() * .29) * (1 - .55 * k * k) * (sp === SP.WILLOW ? 1.12 : 1);
    const lift = sp === SP.WILLOW && i < 6 ? -.16 : .28 + rand() * .42;
    branch(a[0] + (b[0] - a[0]) * f, y, a[2] + (b[2] - a[2]) * f, i * 2.4 + variant * .92,
      span, Math.min(1 - y, lift * (1 - .3 * k)), tau * (.48 - .23 * k) * (foliage ? .76 : 1), 2);
  }
  if (foliage) roots(S,tau,bark,dark,variant*1.6+sp);
  const tree = S.finish();
  if (foliage) return addSprays(tree,tips,rand);
  // Align the atlas with the first fork, where it meets the far trunk.
  tree.userData.fork = { x: kink, y: start };
  return tree;
}

/** The near model of a species: 0 or 1 for the two builds of it. Cached by the caller. */
export function nearModel(sp, variant, buildSpruceStem) {
  if (climate.bare && (BROAD[sp] || sp === SP.WILLOW || sp === SP.POPLAR || sp === SP.BIRCH))
    return bareTree(sp, variant);
  if (MAHE && (BROAD[sp] || sp === SP.WILLOW)) return islandCanopy(sp, variant);
  if (BROAD[sp]) return broadleaf(sp, variant);
  if (sp === SP.PALM) return MAHE ? islandPalm(variant) : palm(variant);
  if (sp === SP.WILLOW) return willow(variant);
  if (sp === SP.POPLAR) return poplar(variant);
  if (sp === SP.BIRCH) return birch(variant);
  if (sp === SP.SPRUCE) return spruce(variant, buildSpruceStem);
  if (sp === SP.PINE) return pine(variant);
  return null;                 // a shrub is small enough to stay the far blob
}
