// The masonry of Týn. All frames face OUT of a wall. Heights are measured
// from the church floor, including the sills of the upper storeys.
import { K, hash2 } from './landmarkskit.js';

const ROCK = 0xb9a68b, TRIM = 0xd4c09c, SOOT = 0x594d41;
const SIDES = [-1, 1];

function panel(F, a, b, y0, y1, depth = 0) {
  F.k.wall(F.xz(a, depth), F.xz(b, depth), y0, y1, F.nx, F.nz);
}

// Two arcs meeting at a cusp, with a vertical tangent at the spring.
// The exact same chords close the spandrels, returns and recessed back.
function arc(F, sign, r, y, rise, v, t) {
  return F.P(sign * r * (1 - t * t), v, y + rise * t * (1.34 - .34 * t));
}

// Draw a lancet IN a rectangular opening. Each profile step is a distance
// into the opening, depth relative to the wall face and stone colour.
function lancet(F, sill, spring, tip, radius, profile, back, segments = 4) {
  const k = F.k;
  const [cut, depth] = profile.at(-1), inner = radius - cut;
  const rise = tip - spring;
  for (const sign of SIDES) {
    let rim;
    for (const [inset, v, stone] of profile) {
      const points = [F.P(sign * (radius - inset), v, sill)];
      for (let i = 0; i <= segments; i++)
        points.push(arc(F, sign, radius - inset, spring, rise - inset * 1.28, v, i / segments));
      if (!rim) {
        k.set(ROCK, K.stone);
        const corner = F.P(sign * radius, 0, tip);
        for (let j = 1; j <= segments; j++)
          k.tri(corner, points[j], points[j + 1], F.nx, 0, F.nz);
      } else {
        k.set(stone, K.stone);
        for (let j = 0; j <= segments; j++) {
          // Travel up the jamb, then in to the point. Keep the winding
          // through the whole moulding, even the lip facing outwards.
          const a = rim[j], b = rim[j + 1], c = points[j + 1], d = points[j];
          if (sign > 0) k.quad(a, b, c, d, 0, 0, 0);
          else k.quad(b, a, d, c, 0, 0, 0);
        }
      }
      rim = points;
    }
    k.set(back, K.wood);
    const foot = F.P(0, depth, spring);
    for (let j = 1; j <= segments; j++)
      k.tri(foot, rim[j], rim[j + 1], F.nx, 0, F.nz);
  }
  panel(F, -inner, inner, sill, spring, depth);
  k.set(SOOT, K.stone);
  F.flat(-radius, radius, depth, 0, sill);
}

// Small free-standing ribs in front of the shutters or glass. The section
// comes to a ridge so each half picks up a different part of the light.
export function rib(F, y, r, rise, thick, v, stone) {
  const k = F.k.set(stone, K.stone);
  const [nx, nz] = F.dir(0, 1);
  for (const sign of SIDES) {
    const point = (t, offset) => arc(F, sign, r + offset, y, rise + offset * 1.25, v, t);
    const ridge = (t) => arc(F, sign, r, y, rise, v + thick, t);
    for (let j = 0; j < 3; j++) {
      const a = j / 3, b = (j + 1) / 3;
      for (const edge of [-thick, thick])
        k.quad(point(a, edge), point(b, edge), ridge(b), ridge(a), nx, 0, nz);
    }
  }
}

// A drip lip, the darker throat under it and the stone supporting it.
function course(T, hu, hv, y, d) {
  for (const [lo, hi, reach, colour] of [
    [-1.25, -.63, .09, SOOT], [-.63, -.25, .48, 0x95836e], [-.25, .25, 1, TRIM],
  ]) {
    const u = hu + d * reach, v = hv + d * reach;
    T.k.set(colour, K.stone);
    T.box(-u, u, -v, v, y + lo * d, y + hi * d, null, hi > 0, true);
  }
}

function shutters(F, full) {
  const k = F.k;
  const count = full ? 15 : 10;
  for (let i = 0; i < count; i++) {
    const y = 36.5 + 6.7 * i / count, top = y + 5.4 / count;
    k.set(i % 3 === 1 ? 0x524439 : 0x483a30, K.wood);
    k.quad(F.P(-.94, -.69, y), F.P(.94, -.69, y),
      F.P(.94, -1.05, top), F.P(-.94, -1.05, top), F.nx, 1, F.nz);
    if (!full) continue;
    k.set(0x261e1b, K.wood);
    panel(F, -.94, .94, y - .075, y, -.69);
  }
  if (!full) return;
  k.set(0x786651, K.stone);
  F.box(-.085, .085, -.5, -.27, 42.57, 43.68, null, false, true);
  quatrefoil(F, 44.02, .54, -.37);
  for (const s of SIDES)
    rib(F.sub(s * .47, 0), 42.86, .47, .77, .086, -.39, 0x95816a);
}

// A cusped stone eye ties the two ribs to the pointed head above.
function quatrefoil(F, y, r, v) {
  const k = F.k.set(0xa88e6b, K.stone);
  function circle(i, radius, depth) {
    const t = i * Math.PI / 6;
    return F.P(Math.sin(t) * radius * r, v + depth, y + Math.cos(t) * radius * r);
  }
  for (let i = 0; i < 12; i++) {
    const inner = j => circle(j, j % 3 ? .73 : .43, .025);
    const crest = j => circle(j, .88, .12);
    for (const edge of [inner, j => circle(j, 1.15, -.045)])
      k.quad(edge(i), edge(i + 1), crest(i + 1), crest(i), F.nx, 0, F.nz);
  }
}

// The shader supplies small joints. Larger stones are weathered in groups,
// alternating the quoins and letting rain darken courses below the drip.
function masonry(F, width, gap, low, high, seed, detailed) {
  const k = F.k, n = Math.round((high - low) / (detailed ? .64 : 1.07));
  // Match landmarksmat's 86 x 43 cm running bond and its packed wall normal.
  const dx = -Math.round(F.nz * 127), dz = Math.round(F.nx * 127);
  const x = (F.ox * dx + F.oz * dz) / Math.hypot(dx, dz);
  const courseAt = i => Math.round((low + k.ground + (high - low) * i / n) / .43);
  for (let i = 0; i < n; i++) {
    const y0 = i ? courseAt(i) * .43 - k.ground : low;
    const y1 = i === n - 1 ? high : courseAt(i + 1) * .43 - k.ground;
    const offset = x + (courseAt(i) % 2) * .43;
    for (const s of SIDES) {
      const snap = u => s * (offset - Math.round((offset - s * u) / .86) * .86);
      const random = hash2(i, s, seed);
      const joint = Math.max(gap + .16, snap(width - .61 - (i % 2) * .64 - .5 * random));
      const shade = random < .19 ? 0x7f7567 : random < .56 ? 0x9a8d7b : 0xb5a58e;
      k.set(shade, K.stone);
      panel(F, s * joint, s * width, y0, y1);
      const split = detailed && joint - gap > 1.6;
      const boundary = split ? snap(gap + (.34 + .32 * random) * (joint - gap)) : joint;
      for (let j = 0; j < (split ? 2 : 1); j++) {
        const stone = hash2(i, s, seed + 87 + j);
        k.set(stone < .1 ? 0x9c9081 : stone < .32 ? 0xab9d87 : stone < .67 ? ROCK : 0xcdbb9f, K.stone);
        const start = k.s.col.length;
        panel(F, s * (j ? boundary : gap), s * (j ? joint : boundary), y0, y1);
        for (let v = start; v < k.s.col.length; v += 3) {
          const y = k.s.pos[v + 1] - k.ground;
          const distance = Math.min(Math.abs(y - 36.06), Math.abs(y - 29.24));
          const wet = .73 + .38 * hash2(Math.round(k.s.pos[v + 2] * 5), Math.round(y * 4), seed);
          const patina = wet * (.59 + .41 * Math.min(1, distance / 1.45));
          for (let c = 0; c < 3; c++) k.s.col[v + c] *= patina;
        }
      }
    }
  }
}

const BELFRY = [
  [0, 0], [0, .13, SOOT], [.105, .21, TRIM], [.17, .11, 0x93806a],
  [.30, -.28, 0x796551], [.30, -1.22, 0x40362e],
];
const BACK = [[0, 0], [.12, .17, TRIM], [.30, -.28, 0x796551], [.30, -1.22, 0x40362e]];
const LOWER = [[0, 0], [.12, .17, TRIM], [.26, -.21, 0x8a7560], [.26, -.68, SOOT]];

function towerFace(F, w, base, top, seed, side, hidden) {
  const k = F.k;
  const full = !hidden && side !== 2;
  const band = (a, b, colour = ROCK) => {
    k.set(colour, K.stone);
    panel(F, -w, w, a, b);
  };
  // A dark inner skin under the stonework also closes fine seams after
  // chunk quantisation at the ends of the long, unbroken jambs.
  k.set(0x282320, K.stone);
  panel(F, -w, w, base, top, -1.32);
  if (hidden) band(base, 36.4);
  else {
    band(base, 21.3, 0xa5957e);
    masonry(F, w, 1.06, 21.3, 26.4, seed, full);
    lancet(F, 21.3, 24.7, 26.4, 1.06, LOWER, 0x211e1a);
    k.set(0x8c7963, K.stone);
    F.box(-.087, .087, -.5, -.12, 21.3, 25.72);
    F.box(-1.17, 1.17, -.08, .27, 21.09, 21.32, null, true, true);
    masonry(F, w, 0, 26.4, 31.7, seed + 2, full);
    masonry(F, w, .46, 31.7, 33.42, seed + 4, full);
    lancet(F, 31.7, 32.76, 33.42, .46, [[0, 0], [.11, -.37, 0x7d6953]], 0x302a25, 2);
    masonry(F, w, 0, 33.42, 36.4, seed + 7, full);
  }
  masonry(F, w, 2.48, 36.4, 45.53, seed + 17, full);
  for (const sign of SIDES) {
    const A = F.sub(sign * 1.24, 0);
    lancet(A, 36.4, 43.37, 45.53, 1.24, full ? BELFRY : BACK, 0x161417, full ? 4 : 3);
    shutters(A, full);
  }
  // The two arches spring from one narrow pier.
  k.set(TRIM, K.stone);
  F.box(-.105, .105, .05, .28, 36.4, 43.34, null, true);
  band(45.53, top, 0x776551);
  if (!full) return;
  for (const x of [-2.4, 0, 2.4]) {
    k.set(0x9c876b, K.stone);
    F.box(x - .22, x + .22, -.12, .36, 36.39, 36.87);
    k.set(TRIM, K.stone);
    F.box(x - .21, x + .21, -.09, .31, 43.08, 43.34, null, true, true);
  }
  // The shadows between corbels remain legible beyond the shadow map.
  for (let j = -3; j <= 3; j++) {
    const x = j * (w - 1.12) / 3;
    k.set(0xaf997b, K.stone);
    const a = F.P(x - .32, .32, top), b = F.P(x + .32, .32, top);
    const c = F.P(x + .19, .13, 46), d = F.P(x - .19, .13, 46);
    k.quad(a, b, c, d, F.nx, 0, F.nz);
    k.quad(d, c, F.P(x + .19, 0, 46), F.P(x - .19, 0, 46), 0, -1, 0);
    for (const s of SIDES) {
      const [nx, nz] = F.dir(s, 0);
      k.quad(s > 0 ? b : a, s > 0 ? c : d, F.P(x + s * .19, 0, 46), F.P(x + s * .32, 0, top), nx, 0, nz);
    }
  }
}

export function tynTower(T, hu, hv, base, gallery, tower) {
  const k = T.k;
  for (let side = 0; side < 4; side++) {
    const w = side % 2 ? hv : hu, d = side % 2 ? hu : hv;
    const wall = T.sub(0, 0, 0, side * Math.PI / 2).sub(0, d);
    // The inward faces meet the nave roof. Only the bell stage is exposed.
    const inward = side === (tower === 0 ? 1 : 3);
    towerFace(wall, w, base, gallery - .9, 41 * tower + 5 * side, side, inward);
  }
  course(T, hu, hv, 36.29, .43);
  course(T, hu, hv, 29.43, .29);
  for (const su of SIDES) for (const sv of SIDES) {
    const P = T.sub(su * (hu - .24), sv * (hv - .24));
    k.set(0x94816b, K.stone);
    P.box(-.96, .96, -.96, .96, 0, 27.1);
    k.set(0xb7a286, K.stone);
    P.pyramid(-1, 1, -1, 1, 27.1, 28.1, .73);
    k.set(0x837565, K.stone);
    P.box(-.69, .69, -.69, .69, 28.1, 30.1);
    k.set(TRIM, K.stone);
    P.box(-.79, .79, -.79, .79, 30.1, 30.34, null, true, true);
    k.set(0x766754, K.stone);
    // Centre the pinnacle on the exposed part of the buttress.
    P.pyramid(-.72, .72, sv > 0 ? .04 : -.72, .72, 30.34, 33.21);
    if (sv > 0) {
      k.set(0x655346, K.stone);
      P.slab([[-.39, 23], [.39, 23], [.39, 25.72], [0, 26.65], [-.39, 25.72]], .89, 1.02);
      rib(P, 25.8, .42, .94, .12, 1.01, TRIM);
      k.set(0xc0ad8e, K.stone);
      P.pyramid(-.18, .18, .84, 1.19, 22.14, 26.1, .52);
      const [x, z] = P.xz(0, .38);
      k.lathe(x, z, [[.13, 32.55], [.23, 33.05], [0, 33.82]], 5);
    }
  }
}

export function westLancets(F) {
  const k = F.k;
  const trim = [[0, 0], [.09, .25, SOOT], [.29, .34, TRIM],
    [.42, .04, 0x957e62], [.53, .13, TRIM], [.74, -.33, 0x8d755c], [.74, -1.17, SOOT]];
  lancet(F, 10, 19.65, 24.1, 2.95, trim, 0x211e22, 6);
  quatrefoil(F, 21.93, .97, -.45);
  for (const x of [-1.1, 0, 1.1]) {
    const h = x === 0 ? 21.02 : 19.93;
    k.set(0x826b54, K.stone);
    F.box(x - .105, x + .105, -.8, -.3, 10, h);
  }
  for (const s of SIDES) {
    quatrefoil(F.sub(s * 1.1, 0), 20.37, .49, -.48);
    rib(F.sub(s * 1.1, 0), 19.36, 1.1, 1.92, .13, -.45, ROCK);
    for (const x of [.55, 1.65])
      rib(F.sub(s * x, 0), 19.11, .55, .91, .095, -.47, ROCK);
    k.set(0x82705d, K.stone);
    panel(F, s * 2.95, s * 5.38, 10, 24.1);
  }
  k.set(ROCK, K.stone);
  panel(F, -5.38, 5.38, 24.1, 24.65);
  lancet(F, 24.65, 31.27, 34.93, 2.47, trim, 0x443832, 6);
  for (const s of SIDES) {
    k.set(ROCK, K.stone);
    panel(F, s * 2.47, s * 5.38, 24.65, 34.93);
  }
}
