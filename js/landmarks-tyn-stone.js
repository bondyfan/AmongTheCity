// The masonry of Týn. All frames face OUT of a wall. Heights are measured
// from the church floor, including the sills of the upper storeys.
import { K, hash2 } from './landmarkskit.js';

const ROCK = 0xb49675, TRIM = 0xe7bf8e, SOOT = 0x453731;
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
          if (j && stone === TRIM) k.set(j === segments ? 0xf3d2a3 :
            (j % 2 ? 0xb99974 : TRIM), K.stone);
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
    k.set(i % 3 === 1 ? 0x674430 : 0x573824, K.wood);
    k.quad(F.P(-.94, -.81, y), F.P(.94, -.81, y),
      F.P(.94, -1.19, top), F.P(-.94, -1.19, top), F.nx, 1, F.nz);
    if (!full) continue;
    k.set(0x211715, K.wood);
    panel(F, -.94, .94, y - .084, y, -.81);
  }
  if (!full) return;
  k.set(0xba9468, K.stone);
  F.box(-.085, .085, -.5, -.27, 42.57, 43.68, null, false, true);
  quatrefoil(F, 44.02, .54, -.37);
  for (const s of SIDES)
    rib(F.sub(s * .47, 0), 42.86, .47, .77, .086, -.39, 0xb3936b);
}

// A cusped stone eye ties the two ribs to the pointed head above.
function quatrefoil(F, y, r, v) {
  const k = F.k.set(0xc7a270, K.stone);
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

const ASHLAR = [0x99816d, 0xac9781, 0xb49170, 0xbc9e7e, 0xc5a782, 0xcfb394, 0xd3b896];
const QUOINS = [0x846956, 0x927c6a, 0xa78869, 0xb0967d, 0xc1a582];

// Work on the actual 86 x 43 cm shader grid, including its quantised
// normal and the foundation elevation. Alternate through stones at the
// corners. Darken under projecting courses and into the jambs by distance.
function masonry(F, width, gap, low, high, seed, detailed, fine) {
  const k = F.k, { pos, col } = k.s;
  const dx = -Math.round(F.nz * 127), dz = Math.round(F.nx * 127);
  const x = (F.ox * dx + F.oz * dz) / Math.hypot(dx, dz);
  const start = Math.round((low + k.ground) / .43), end = Math.round((high + k.ground) / .43);
  const n = Math.round((end - start) / (fine ? 1 : detailed ? 1.6 : 2.5));
  const row = i => start + Math.round((end - start) * i / n);
  for (let i = 0; i < n; i++) {
    const y0 = i ? row(i) * .43 - k.ground : low;
    const y1 = i === n - 1 ? high : row(i+1) * .43 - k.ground;
    const offset = x + (row(i) % 2) * .43;
    for (const s of SIDES) {
      const snap = u => s * (offset - Math.round((offset - s * u) / .86) * .86);
      const joint = Math.max(gap + .16, snap(width - .79 - (i % 2) * .58));
      let a = gap;
      for (let j = 0; a < width; j++) {
        const corner = a === joint, tone = hash2(row(i), s*(j+1), seed);
        const b = corner ? width : joint - a < 1.43 ? joint :
          Math.min(joint, snap(a + (fine && tone > .26 ? .86 : 1.72)));
        const palette = corner ? QUOINS : ASHLAR;
        k.set(palette[Math.floor(tone * palette.length)], K.stone);
        const begin = pos.length;
        // The long quoins have a raised, pitched centre. Leave the outer
        // four edges on the plane so two dressed faces meet without gaps.
        if (corner && fine && y0 >= 29 && i % 2 === 0) {
          const depth = .048 + tone * .068, lip = .057;
          const ring = (w, v) => [F.P(s*(a+w),v,y0+w), F.P(s*(b-w),v,y0+w),
            F.P(s*(b-w),v,y1-w), F.P(s*(a+w),v,y1-w)];
          const outer = ring(0,0), inner = ring(lip,depth);
          k.quad(...inner, F.nx, 0, F.nz);
          for (let e = 0; e < 4; e++) {
            const next = (e+1)%4;
            k.quad(outer[e], outer[next], inner[next], inner[e], F.nx, 0, F.nz);
          }
        } else panel(F, s*a, s*b, y0, y1);
        for (let v = begin; v < pos.length; v += 3) {
          const y = pos[v + 1] - k.ground;
          const u = Math.abs((pos[v]-F.ox) * F.ux + (pos[v+2]-F.oz) * F.uz);
          const rain = hash2(Math.round(u*8), Math.round(y*3), seed);
          const under = Math.min(Math.abs(y-36.09), Math.abs(y-29.23), Math.abs(y-46.2));
          const recess = gap ? Math.min(1, (u-gap)/.56) : 1;
          const shade = (.79 + .42*rain) * (.49 + .51*Math.min(1,under/1.1))
            * (.52 + .48*recess) * (y < y0+.02 ? .91 : 1.06);
          for (let c = 0; c < 3; c++) col[v+c] = Math.min(1, col[v+c] * shade);
        }
        a = b;
      }
    }
  }
}

const BELFRY = [
  [0, 0], [0, .21, SOOT], [.105, .32, TRIM], [.17, .14, 0x976f4d],
  [.30, -.43, 0xa28465], [.30, -1.38, 0x372a27],
];
const BACK = [[0, 0], [.12, .17, TRIM], [.30, -.43, 0xa28465], [.30, -1.38, 0x372a27]];
const LOWER = [[0, 0], [.12, .17, TRIM], [.26, -.21, 0x8a7560], [.26, -.68, SOOT]];

function towerFace(F, w, base, top, seed, side, hidden) {
  const k = F.k;
  const full = !hidden && side !== 2;
  const front = side === 0;
  const band = (a, b, colour = ROCK) => {
    k.set(colour, K.stone);
    panel(F, -w, w, a, b);
  };
  // A dark inner skin under the stonework also closes fine seams after
  // chunk quantisation at the ends of the long, unbroken jambs.
  k.set(0x282320, K.stone);
  panel(F, -w, w, base, top, -1.48);
  if (hidden) band(base, 36.4);
  else {
    masonry(F, w, 0, base, 21.3, seed + 24, false, false);
    masonry(F, w, 1.06, 21.3, 26.4, seed, full, front);
    lancet(F, 21.3, 24.7, 26.4, 1.06, LOWER, 0x211e1a);
    if (full) {
      k.set(0x594637, K.metal);
      for (const y of [22.57, 23.88, 24.72])
        F.box(-.83, .83, -.46, -.39, y, y+.059, { b:false, l:false, r:false }, true, true);
      for (const sign of SIDES) rib(F.sub(sign*.39,0),24.52,.39,.61,.077,-.23,0xba956a);
    }
    k.set(0xb39472, K.stone);
    F.box(-.087, .087, -.5, -.12, 21.3, 25.72);
    F.box(-1.17, 1.17, -.08, .27, 21.09, 21.32, null, true, true);
    masonry(F, w, 0, 26.4, 31.7, seed + 2, full, front);
    masonry(F, w, .46, 31.7, 33.42, seed + 4, full, front);
    lancet(F, 31.7, 32.76, 33.42, .46, [[0, 0], [.11, -.37, 0x7d6953]], 0x302a25, 2);
    masonry(F, w, 0, 33.42, 36.4, seed + 7, full, front);
  }
  masonry(F, w, 2.48, 36.4, 45.53, seed + 17, full, front);
  for (const sign of SIDES) {
    const A = F.sub(sign * 1.24, 0);
    lancet(A, 36.4, 43.37, 45.53, 1.24, full ? BELFRY : BACK, 0x161417, full ? 4 : 3);
    shutters(A, full);
  }
  // The two arches spring from one narrow pier.
  k.set(TRIM, K.stone);
  F.box(-.105, .105, .05, .28, 36.4, 43.34, null, true);
  band(45.53, top, 0x594331);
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
    k.set(0xcba376, K.stone);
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
  for (let i=0; i<5; i++) {
    k.set(0x615044, K.metal);
    const y = 11.6 + i*1.65;
    F.box(-2.21, 2.21, -.76, -.65, y, y+.08, { b:false, l:false, r:false }, true, true);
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
