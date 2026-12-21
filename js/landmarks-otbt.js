// Staroměstská mostecká věž. The stonework is part of the tower's own
// LandmarkSink, in metres in its fitted frame. No separate objects or lights.
import { K, hash2 } from './landmarkskit.js';
import { floorAt } from './landmarks-passage.js';

const LIGHT = 0xb29b78, CUT = 0x978064, AGED = 0x70604f, SHADE = 0x463b32;

// A two-centred arch. Concentric orders meet on the axis even at the
// outermost drip mould. The first segment is the straight jamb.
function lancet(radius, spring, tip, foot, n) {
  const rise = tip - spring;
  const R = (radius * radius + rise * rise) / (2 * radius), centre = R - radius;
  return (d) => {
    const r = R + d, stop = Math.acos(centre / r);
    const path = [[radius + d, foot], [radius + d, spring]];
    for (let i = 1; i <= n; i++) {
      const t = stop * i / n;
      path.push([i === n ? 0 : r * Math.cos(t) - centre, spring + r * Math.sin(t)]);
    }
    return path;
  };
}

// A section swept round both halves of a lancet. Each step is [radial
// offset, projection from the wall, stone on the strip leading to it].
// The same sweep, running from the town to the bridge, lines the vault.
function orders(F, arch, section, seed = 0) {
  const k = F.k;
  let [d, v] = section[0], row = arch(d);
  for (const [next, depth, hex] of section.slice(1)) {
    const other = next === d ? row : arch(next);
    for (const sign of [-1, 1]) {
      const p = ([x, y], z) => F.P(x * sign, z, y);
      for (let i = 1; i < row.length; i++) {
        const a = row[i - 1], b = row[i], normal = Math.sign(v - depth);
        const [nx, nz] = F.dir(sign * (b[1] - a[1]) * normal, Math.sign(next - d));
        k.set(hex, K.stone);
        if (seed && i > 1) {
          const tone = 0.79 + 0.39 * hash2(i, sign, seed);
          k.r *= tone; k.g *= tone; k.b *= tone;
        }
        k.quad(p(a, v), p(b, v), p(other[i], depth), p(other[i - 1], depth),
          nx, (a[0] - b[0]) * normal, nz);
      }
    }
    d = next; v = depth; row = other;
  }
}

// Spandrels between the exact two-centred opening and the rectangular
// masonry above. No second, narrower opening from wallGrid's bay inset.
function spandrels(F, path, width, top, depth, hex) {
  F.k.set(hex, K.stone);
  for (const sign of [-1, 1]) {
    const point = ([x, y]) => F.P(sign * x, depth, y);
    const corner = point([width, top]);
    for (let i = 2; i < path.length; i++)
      F.k.tri(corner, point(path[i - 1]), point(path[i]), F.nx, 0, F.nz);
    F.k.tri(corner, point(path.at(-1)), point([0, top]), F.nx, 0, F.nz);
  }
}

// Bands return into the wall at both ends.
function ledge(F, x0, x1, y, height, depth, hex = CUT) {
  F.k.set(hex, K.stone);
  F.box(x0, x1, 0, depth, y, y + height, { b: false }, true, true);
}

function portal(F, arch, radius, spring, ph, stone) {
  spandrels(F, arch(0), radius, ph, 0, stone);
  orders(F, arch, [
    [0, 0], [0, 0.12, AGED], [0.12, 0.24, CUT], [0.21, 0.24, LIGHT],
    [0.24, 0.1, SHADE], [0.35, 0.1, SHADE], [0.39, 0.35, AGED],
    [0.48, 0.44, LIGHT], [0.56, 0.42, CUT], [0.63, 0.22, AGED],
    [0.73, 0.22, SHADE], [0.8, 0.5, AGED], [0.92, 0.56, LIGHT],
    [1.12, 0.56, CUT], [1.19, 0.41, LIGHT], [1.19, 0, AGED],
  ], 43);
  for (const side of [-1, 1]) {
    const J = F.sub(side * (radius + 0.65), 0);
    // Moulded impost and stepped plinth, entirely outside the clear span.
    ledge(J, -0.65, 0.65, spring - 0.28, 0.23, 0.61, CUT);
    ledge(J, -0.65, 0.65, spring - 0.05, 0.11, 0.68, LIGHT);
    ledge(J, -0.65, 0.65, 0, 2.45, 0.61, AGED);
    ledge(J, -0.65, 0.65, 2.45, 0.19, 0.65);
  }
}

// The ground climbs to town, with a bank rising diagonally through the
// passage. Span it on short transverse courses. Limit the crossfall and
// blend into the existing walking surface at each threshold.
function gatePaving(G, r, hv) {
  const k = G.k, end = hv + 0.62, w = r + 0.17;
  const us = [-w, -r + 0.36, -r / 2, 0, r / 2, r - 0.36, w];
  const count = Math.ceil(2 * end / 0.75);
  const climb = floorAt(k, ...G.xz(0, -hv), 0) - floorAt(k, ...G.xz(0, hv), 0);
  const tri = (a, b, c) => k.tri(a.p, b.p, c.p, 0, 1, 0, a.uv, b.uv, c.uv);
  k.set(0x958c7d, K.flagstone);
  let prev;
  for (let j = 0; j <= count; j++) {
    const v = end * (2 * j / count - 1);
    const levels = us.map(u => floorAt(k, ...G.xz(u, v), 0.12));
    const high = Math.max(...levels);
    const rise = Math.min(1, Math.max(0, climb)) * Math.max(0, 1 - ((v + 0.9) / 2.8) ** 2);
    const row = us.map((u, i) => {
      // At the toe of the bank the coarse ground triangles crest above
      // interpolated terrain. Carry the high side over that short crown.
      const y = levels[i] + rise * Math.min(0.32, high - levels[i] + 0.14);
      return { p: G.P(u, v, y), uv: [0.5 + u / 512, 0.5 + v / 512] };
    });
    if (prev) for (let i = 1; i < row.length; i++) {
      tri(prev[i - 1], prev[i], row[i]);
      tri(prev[i - 1], row[i], row[i - 1]);
    }
    prev = row;
  }
}

/** Jambs and transverse ribs spring from the same clear cross-section.
 * The bays recede into the masonry, never into the path through the gate. */
export function gate(F, hv, { pu, pw, ph }, stone) {
  const G = F.sub(pu, 0), k = F.k, r = pw / 2, spring = ph - r * 1.48;
  const arch = lancet(r, spring, ph, 0, 9);
  portal(G.sub(0, hv), arch, r, spring, ph, stone);
  portal(G.sub(0, -hv, 0, Math.PI), arch, r, spring, ph, stone);

  const first = k.s.pos.length;
  const section = [[0, -hv]], bay = hv * 2 / 3;
  for (let i = 0; i < 3; i++) {
    const a = -hv + i * bay, b = a + bay;
    section.push([0, a + 0.17, 0xc3ac8a], [0.16, a + 0.3, AGED], [0.16, (a + b) / 2, 0x91806a],
      [0.16, b - 0.3, 0x91806a], [0, b - 0.17, AGED], [0, b, 0xc3ac8a]);
  }
  orders(G, arch, section);
  const floor = k.s.pos.length;
  if (k.terrain) gatePaving(G, r, hv);
  // Diffuse sky and the separate night wash fall off from both mouths.
  // Only vertices just emitted for the passage are affected.
  const { pos, col, uv1 } = k.s;
  for (let i = first; i < pos.length; i += 3) {
    const [u, v] = G.local(pos[i], pos[i + 2]);
    const sky = Math.min(1, (v / hv) ** 2);
    const light = i < floor ? 0.44 + 0.56 * sky
      : (0.25 + 0.75 * sky) * (1 - 0.53 * (Math.abs(u) / (r + 0.17)) ** 4);
    col[i] *= light; col[i + 1] *= light; col[i + 2] *= light;
    // Flagstones store their pattern coordinates here instead of floodlight.
    if (i < floor) uv1[2 * (i / 3)] *= 0.14 + 0.55 * sky;
  }
}

// Break up the broad faces with individual warm and smoke-darkened stones.
// Only the exposed plane is divided, without boxes behind it. The joint
// shader projects along the snapped wall tangent, measured in world metres.
function courses(F, x0, x1, y0, y1) {
  const k = F.k, ux = Math.round(F.ux * 127), uz = Math.round(F.uz * 127);
  const phase = (ux * F.ox + uz * F.oz) / Math.hypot(ux, uz);
  const stones = [0x5c534a, 0x6a5e50, 0x796c59, 0x867560, 0x837563, 0x8d7e6a, 0x94816b, 0xa78f74];
  // Mortar behind the staggered joints closes the hairline gaps caused
  // by vertex quantisation 96 km from the world origin.
  k.set(SHADE, K.stone);
  F.face('f', x0, x1, -0.06, -0.06, y0, y1);
  const first = k.s.pos.length;
  const row = Math.floor((k.ground + y0) / 0.43);
  for (let j = row; ; j++) {
    const y = j * 0.43 - k.ground;
    if (y >= y1) break;
    const offset = phase + 0.43 * (j & 1);
    for (let i = Math.floor((offset + x0) / 0.86); ; i++) {
      const x = i * 0.86 - offset;
      if (x >= x1) break;
      const tone = hash2(i, j, 17) * 0.68 + hash2(i >> 1, j >> 2, 31) * 0.32;
      k.set(stones[Math.floor(tone * stones.length)], K.stone);
      F.face('f', Math.max(x0, x), Math.min(x1, x + 0.86), 0, 0, Math.max(y0, y), Math.min(y1, y + 0.43));
    }
  }
  // Damp at the feet and soot in the shelter of the cornice. Vary colour
  // across a stone as well as between stones, keeping the joints legible.
  const { pos, col } = k.s;
  for (let i = first; i < pos.length; i += 3) {
    const u = F.local(pos[i], pos[i + 2])[0], y = pos[i + 1] - k.ground;
    const fleck = hash2(Math.round(5 * u), Math.round(7 * y), 51);
    const streak = hash2(Math.round(2 * u), 3);
    const top = Math.max(0, (y - 25.5) / 4.1);
    const drip = Math.max(0, 1 - Math.abs(y - 10.96) / 1.65);
    const factor = (0.68 + fleck * 0.42) * (1 - top * top * (0.42 + streak * 0.34))
      * (1 - 0.35 * drip) * (1 - Math.max(0, 1 - y / 4) * 0.37);
    col[i] *= factor; col[i + 1] *= factor; col[i + 2] *= factor;
  }
}

function windowBay(F, x0, x1, bottom, top, sills, grand = false) {
  const W = F.sub((x0 + x1) / 2, 0), k = W.k;
  const r = grand ? 0.63 : 0.39;
  for (const y of sills) {
    const peak = y + (grand ? 3.45 : 2.2);
    const arch = lancet(r, peak - r * 1.65, peak, y, 4);
    courses(F, x0, x1, bottom, y);
    courses(F, x0, (x0 + x1) / 2 - r, y, peak);
    courses(F, (x0 + x1) / 2 + r, x1, y, peak);
    spandrels(W, arch(0), r, peak, 0, CUT);
    orders(W, arch, [[0, -0.48], [0, 0.07, SHADE], [0.12, 0.18, CUT], [0.22, 0.18, LIGHT],
      [0.26, 0, AGED]], 7);
    k.set(0x171b1c, K.glassDark);
    k.gl = grand ? 0.38 : 0;
    k.pane(W.P(-r, -0.48, y), W.P(r, -0.48, y), W.P(r, -0.48, peak), W.P(-r, -0.48, peak),
      W.nx, W.nz, grand ? 2 : 1, 3);
    ledge(W.sub(0, -0.48), -r - 0.34, r + 0.34, y - 0.19, 0.19, 0.77, LIGHT);
    if (grand) {
      orders(W, arch, [[0.26, 0], [0.34, 0.29, SHADE], [0.45, 0.38, LIGHT], [0.57, 0.32, CUT], [0.57, 0, AGED]]);
      ledge(W, -0.06, 0.06, y, peak - y - 0.2, 0.16, CUT);
      for (const side of [-1, 1]) pinnacle(W.sub(side * 1.24, 0), y - 0.22, 3.5);
    }
    bottom = peak;
  }
  courses(F, x0, x1, bottom, top);
}

function pinnacle(F, y, h) {
  ledge(F, -0.17, 0.17, y, h, 0.35, AGED);
  ledge(F, -0.09, 0.09, y, h, 0.43, CUT);
  ledge(F, -0.23, 0.23, y + h, 0.16, 0.47, LIGHT);
  F.k.set(CUT, K.stone);
  F.pyramid(-0.2, 0.2, 0, 0.41, y + h + 0.16, y + h + 1.38);
}

/** The centre of the passage and that of the tower differ by 25 cm. */
export function towerFront(F, half, centre, { pw, ph, H }, bridge) {
  const r = pw / 2;
  const top = H - 0.9;
  windowBay(F, -half, centre - r, 0, top, [16, 23]);
  windowBay(F, centre + r, half, 0, top, [16, 23]);
  windowBay(F, centre - r, centre + r, ph, top, [bridge ? 14.15 : 20.5], bridge);
  for (const sign of [-1, 1]) {
    const J = F.sub(sign * (half - 0.33), 0);
    ledge(J, -0.33, 0.33, 0, 10.96, 0.22, AGED);
    ledge(J, -0.36, 0.36, 4.12, 0.18, 0.32, LIGHT);
    pinnacle(J, 11.42, 3.13);
  }
  // An unpainted blind arcade on the river side. The shields only belong
  // on the returning face, with their own shorter frieze.
  ledge(F, -half, half, 10.96, 0.29, 0.43, AGED);
  ledge(F, -half, half, 11.25, 0.17, 0.53, LIGHT);
  if (!bridge) return;
  for (let i = -4; i <= 4; i++) {
    const S = F.sub(i * 1.08, 0);
    orders(S, lancet(0.39, 12.59, 13.26, 11.42, 3), [[0, 0], [0, 0.15, SHADE],
      [0.09, 0.23, LIGHT], [0.15, 0, AGED]], 91);
  }
  ledge(F, -half + 0.41, half - 0.41, 13.46, 0.26, 0.28, SHADE);
  ledge(F, -half + 0.41, half - 0.41, 13.72, 0.21, 0.45, CUT);
}

// A canted water spout. In profile the throat curves back into its console,
// leaving daylight below the upper jaw. The opening faces out over the wall.
function gargoyle(F) {
  const k = F.k;
  k.set(AGED, K.stone);
  F.slab([[0.16, -1.96], [0.83, -1.23], [1.32, -1.12], [1.34, -0.78],
    [0.54, -0.72], [0.21, -1.06]], -0.15, 0.15, true);
  k.set(CUT, K.stone);
  F.slab([[0.96, -1.14], [1.36, -1.28], [1.64, -1.3], [1.68, -1.22],
    [1.34, -1.11], [1.35, -1.03], [1.72, -1.04], [1.67, -0.88], [1.47, -0.84],
    [1.32, -0.65], [1.16, -0.68], [0.91, -0.93]], -0.2, 0.2, true);
  k.set(0x2d2623, K.stone);
  F.box(-0.15, 0.15, 1.32, 1.53, -1.16, -1, null, false);
  for (const sign of [-1, 1]) {
    const u = sign * 0.16;
    k.set(LIGHT, K.stone);
    F.pyramid(u - 0.08, u + 0.08, 1, 1.28, -0.83, -0.47);
    k.set(SHADE, K.stone);
    F.slab([[1.21, -0.88], [1.37, -0.91], [1.29, -0.82]], u - 0.065, u + 0.065, true);
  }
}

// Local y=0 is the floor of the walk. The pointed openings go all the way
// through the parapet into the recess under the eaves.
function arcade(F, half) {
  const k = F.k, span = half - 0.53, pitch = 2 * span / 7;
  const r = pitch / 2 - 0.15;
  ledge(F, -span, span, -0.74, 0.18, 0.49, AGED);
  ledge(F, -span, span, -0.34, 0.21, 0.66, CUT);
  ledge(F, -span, span, -0.13, 0.14, 0.74, LIGHT);
  ledge(F, -span, span, 0.01, 0.23, 0.62, AGED);
  ledge(F, -span, span, 0.24, 0.11, 0.7, CUT);
  ledge(F, -span, span, 1.52, 0.08, 0.63, SHADE);
  for (let i = 0; i <= 7; i++) {
    const C = F.sub(-span + i * pitch, 0);
    // Carved corbel with a narrow pendant at its foot and a broad abacus.
    k.set(i % 2 ? AGED : CUT, K.stone);
    C.slab([[0, -2.72], [0.17, -2.58], [0.22, -1.94], [0.44, -1.54],
      [0.48, -0.96], [0.12, -0.73], [0, -0.73]], -0.17, 0.17, true);
    ledge(C, -0.2, 0.2, -2.27, 0.16, 0.29);
    ledge(C, -0.26, 0.26, -1.17, 0.19, 0.58, LIGHT);
    ledge(C, -0.29, 0.29, -0.98, 0.24, 0.54, CUT);
    if (i === 1 || i === 6) gargoyle(C.sub(0, 0, 0, i === 1 ? -0.22 : 0.22));
    k.set(CUT, K.stone);
    C.box(-0.15, 0.15, 0.29, 0.61, 0.35, 1.52, null, false);
    ledge(C.sub(0, 0.25), -0.19, 0.19, 0.67, 0.12, 0.44, LIGHT);
    if (i === 7) continue;
    const B = C.sub(pitch / 2, 0);
    const arch = lancet(r, 0.75, 1.43, 0.35, 3);
    spandrels(B, arch(0), r, 1.52, 0.61, CUT);
    orders(B, arch, [[0, 0.29], [0, 0.61, SHADE], [0.07, 0.67, LIGHT], [0.13, 0.6, AGED]]);
    // Shallow relieving arch beneath the walk, springing from the corbels.
    const rib = lancet(r, -1.48, -0.86, -1.57, 2);
    orders(B, rib, [[0, 0], [0, 0.36, SHADE], [0.11, 0.42, CUT], [0.15, 0, AGED]]);
  }
}

// A small gabled dormer embedded in the slope, with a folded lead sill.
function dormer(F) {
  const k = F.k;
  k.set(0x262528, K.slate);
  F.box(-0.44, 0.44, -1.05, 0, 0, 0.88, { b: false }, false, true);
  k.set(0x151719, K.metal);
  F.roof(-0.51, 0.51, -1.06, 0.12, 0.88, 1.53, { alongV: true, gableHex: 0x494549, gableKind: K.metal });
  F.box(-0.29, 0.29, 0, 0.05, 0.08, 0.78);
  k.set(0x81786b, K.metal);
  F.box(-0.47, 0.47, -0.07, 0.09, 0, 0.1);
  F.box(-0.04, 0.04, 0.05, 0.08, 0.1, 0.78);
}

/** Match the eaves and turret axes of gothicHelmet with over=0.6,
 * turretR=0.75. Its roof and corner spires keep the original silhouette. */
export function walk(T, hu, hv, H, roofTop) {
  const k = T.k, eaves = H + 1.6;
  k.set(0x29272b, K.slate);
  T.flat(-hu - 0.66, hu + 0.66, -hv - 0.66, hv + 0.66, eaves, false);
  T.pyramid(-hu - 0.66, hu + 0.66, -hv - 0.66, hv + 0.66, eaves, eaves + 0.32, 0.89);
  for (let i = 0; i < 4; i++) {
    const half = i % 2 ? hv : hu, far = i % 2 ? hu : hv;
    const A = T.sub(0, 0, 0, i * Math.PI / 2);
    arcade(A.sub(0, far, H), half);
    const depth = far + 0.25;
    dormer(A.sub(0, depth * 0.816 + 0.09, eaves + (roofTop - eaves) * 0.2));
    // Folded seams from the flared eave to the lantern.
    for (const fraction of [-0.95, -0.48, 0.48, 0.95]) {
      const u = (half + 0.25) * fraction;
      const seam = (scale, y, d, offset) => A.P(u * scale + offset, depth * scale + d, y);
      for (const sign of [-1, 1]) {
        k.set(sign === 1 ? 0x5d5c58 : 0x28272a, K.metal);
        k.quad(seam(1, eaves, 0.065, 0), seam(1, eaves, -0.02, sign * 0.06),
          seam(0.08, roofTop, -0.02, sign * 0.06), seam(0.08, roofTop, 0.065, 0), A.nx, 1, A.nz);
      }
    }
    const [x, z] = A.xz(half + 0.0375, far + 0.0375);
    k.set(CUT, K.stone);
    k.lathe(x, z, [[0, H - 1.78], [0.29, H - 1.6], [0.88, H - 0.35],
      [0.92, H - 0.18], [0.88, H], [0.79, H + 0.16], [0.79, H + 2.24],
      [0.93, H + 2.41], [0.72, H + 2.55]], 8, Math.PI / 8);
    k.set(SHADE, K.stone);
    k.lathe(x, z, [[0.79, H + 1.45], [0.98, H + 1.6], [0.79, H + 1.88]], 8, Math.PI / 8);
  }
}
