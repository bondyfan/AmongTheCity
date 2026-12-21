import { paint, pos, shift, streetPoint } from './geometry.js';

// The generated pavement has a sloping skirt beyond its walking edge.
// Follow the surveyed outside edge, including the two changes of bearing.
export function edge(x, side) {
  if (side < 0) return -5.951 - 0.00086 * x;
  if (x < 39.43) return 5.949 - 0.00086 * x;
  if (x < 50.25) return 5.915 - 0.1027 * (x - 39.43);
  if (x < 54.63) return 4.804 - 0.2155 * (x - 50.25);
  return 3.862 - 0.24 * (x - 54.63);
}

function sidewalk(lot, x, side) {
  return lot.ground(x, edge(x, side) - 0.19 * side, true);
}

// The Ultra portal (houses/front.js) caps the stock step to .262 m and
// adds a .13 m threshold strip. Its trim has no foot support of its own.
export function approach(lot, plan, sillDepth = 0.61) {
  const d = plan.entrance,
    top = plan.y0 + 0.262;
  const door = streetPoint(d.x, d.z, top);
  const nose = streetPoint(d.x + d.nx * 0.644, d.z + d.nz * 0.644, top);
  const side = Math.sign(door.z);
  const norm = nose.clone().sub(door).normalize();
  const across = pos(-norm.z * side, 0, norm.x * side);
  const end = (p, u) => p.clone().addScaledVector(across, u);
  const half = d.w / 2;
  const step = half + 0.085;
  lot.support(end(nose, -step), end(nose, step), end(door, step), end(door, -step));
  const lip = door.clone().addScaledVector(norm, 0.01);
  lip.y = plan.y0 + 0.295;
  const outer = lip.clone().addScaledVector(norm, -0.13);
  lot.support(end(lip, -half), end(lip, half), end(outer, half), end(outer, -half));
  // The cut edge of the tiled interior starts 0.52–0.81 m inside the
  // reveal. Overlap the first intact floor tile in both directions.
  const inside = door.clone().addScaledVector(norm, -sillDepth);
  inside.y = plan.floors[0].y + 0.004;
  const width = side * (half - 0.022);
  const A = end(outer, width),
    B = end(outer, -width),
    C = end(inside, -width),
    D = end(inside, width);
  lot.stone.slab(A, B, C, D, 0.115, paint(0x9b8973));
  lot.support(A, B, C, D);
  const x = nose.x + norm.x * Math.abs(nose.z - edge(nose.x, side));
  path(lot, x, side, end(nose, -0.782), end(nose, 0.782));
  return x;
}

export function wicketPath(lot, x, side) {
  const end = (u) => pos(u, lot.ground(u, 9.12 * side) + 0.026, 9.12 * side);
  path(lot, x, side, end(x - 0.58), end(x + 0.58));
}

function path(lot, x, side, l, r) {
  const start = (u) => pos(u, sidewalk(lot, u, side) + 0.006, edge(u, side) - 0.026 * side);
  const a = start(x - (r.x - l.x) / 2),
    b = start(x + (r.x - l.x) / 2);
  const count = Math.round(a.distanceTo(l) / 0.5);
  // Keep the lip under the walker's snap tolerance even on the short
  // descending frontage. Don't bury the first row in the verge batter.
  const drop = Math.max(0, Math.min(0.018, a.y - l.y - 0.115 * a.distanceTo(l)));
  const point = (t, u) => {
    const p = a.clone().lerp(b, u).lerp(l.clone().lerp(r, u), t);
    p.y -= drop * (1 - t);
    return p;
  };
  for (let i = 0; i < count; ++i) {
    const row = (u, t) => point((i + t) / count, u);
    const cols = r.x - l.x > 1.4 ? 3 : 2;
    for (let j = 0; j < cols; j++) {
      const u = (j + (side > 0 ? 1 : 0)) / cols,
        v = (j + (side > 0 ? 0 : 1)) / cols;
      const A = row(u, 0),
        B = row(v, 0),
        C = row(v, 1),
        D = row(u, 1);
      lot.support(A, B, C, D);
      lot.stone.slab(
        A,
        B,
        C,
        D,
        0.45,
        paint(side < 0 ? 0xada394 : 0xbdb6a9, 0.84 + lot.rand() * 0.23),
        1,
        0.59,
        true,
      );
    }
  }
}

export function boundary(lot, side, red = false) {
  const { stone, metal, wire, rand } = lot;
  const enamel = paint(red ? 0x643e32 : 0x355345);
  const dark = paint(red ? 0x412c27 : 0x24352b);
  const zinc = paint(0x818586),
    black = paint(0x37362e);
  const high = red ? 0.98 : 1.06;
  const seen = new Set();
  function anchor(x, inset = 0.21) {
    return pos(x, sidewalk(lot, x, side), edge(x, side) + side * inset);
  }
  function post(p, square) {
    const key = [p.x.toFixed(2), p.z.toFixed(2)].join();
    if (seen.has(key)) return;
    seen.add(key);
    const finish = lot.beginFence?.(p,p,'post');
    const h = high + (square ? 0.157 : 0.044),
      bottom = lot.ground(p.x, p.z) - 0.07;
    if (square) {
      metal.box(pos(p.x, (bottom + p.y + h) / 2, p.z), 0.089, p.y + h - bottom, 0.089, enamel);
      metal.box(shift(p, 0, h, 0), 0.104, 0.038, 0.104, dark);
      metal.box(shift(p, 0, h + 0.029, 0), 0.068, 0.022, 0.068, enamel, 1.5);
    } else {
      metal.rod(pos(p.x, bottom, p.z), shift(p, 0, h, 0), 0.032, 0.031, enamel, 8);
      metal.rod(shift(p, 0, h - 0.006, 0), shift(p, 0, h + 0.023, 0), 0.035, 0.03, dark, 8, true);
    }
    lot.post(p, square ? 0.056 : 0.032, bottom, p.y + h + 0.03);
    finish?.();
  }
  function panel(a, b) {
    const finish = lot.beginFence?.(a,b,red ? 'iron' : 'wire');
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const at = (u, h) => shift(a.clone().lerp(b, u / len), 0, h, 0);
    stone.beam(at(0, -0.176), at(len, -0.176), 0.165, 0.674, paint(red ? 0x897569 : 0xa59884), 1, 0.25);
    for (let i = 0, n = Math.ceil(len / 0.88); i < n; i++) {
      const lo = (len * i) / n + 0.004,
        hi = (len * (i + 1)) / n - 0.004;
      stone.beam(at(lo, 0.182), at(hi, 0.182), 0.199, 0.055, paint(red ? 0x947f6d : 0xc2b59f, 0.88 + rand() * 0.19));
      if (red) stone.beam(at(lo, 0.096), at(hi, 0.096), 0.176, 0.095, paint(0x955842, 0.71 + rand() * 0.41));
    }
    if (red) {
      for (const h of [0.3, high - 0.087]) metal.beam(at(0, h), at(len, h), 0.034, 0.036, dark);
      for (let i = 0.094; i < len - 0.05; i += 0.124)
        metal.box(at(i, (high + 0.24) / 2), 0.027, high - 0.24, 0.024, enamel);
    } else {
      wire.face(at(0, 0.224), at(len, 0.224), at(len, high), at(0, high), dark, 1, len, high - 0.224);
      for (const h of [0.224, 0.621, high]) metal.rod(at(0, h), at(len, h), 0.007, 0.007, dark, 4);
      for (const h of [0.224, high]) metal.rod(at(0, h - 0.014), at(0, h + 0.012), 0.036, 0.036, zinc, 7);
    }
    lot.segment(a, b, 0.099, Math.min(a.y, b.y) - 0.51, Math.max(a.y, b.y) + 0.21);
    lot.segment(a, b, 0.018, Math.min(a.y, b.y) + 0.21, Math.max(a.y, b.y) + high);
    finish?.();
  }
  function run(a, b) {
    const n = Math.ceil(a.distanceTo(b) / 2.23);
    let p = a;
    post(p);
    for (let j = 1; j <= n; j++) {
      const q = a.clone().lerp(b, j / n);
      panel(p, q);
      post(q);
      p = q;
    }
  }
  function gate(x, half, hinge, mail = false) {
    const p = anchor(x + hinge * half),
      q = anchor(x - hinge * half);
    post(p, true);
    post(q, true);
    const length = 2 * half - 0.14;
    const at = (u, h) => shift(p, hinge * (0.05 + u * 0.104), h, side * (0.056 + u * 0.9946));
    const finish = lot.beginFence?.(p,at(length,0),'gate');
    for (const h of [0.242, high - 0.128]) {
      metal.box(shift(p, hinge * 0.024, h, side * 0.056), 0.078, 0.041, 0.086, zinc);
      metal.rod(at(0, h - 0.048), at(0, h + 0.05), 0.026, 0.026, black, 8, true);
    }
    const bar = (u, h, r) => metal.rod(at(u, 0.103), at(u, h), r, r, enamel, 6, true);
    bar(0, high + 0.04, 0.025);
    bar(length, high + 0.04, 0.025);
    for (const h of [0.129, high + 0.029]) metal.beam(at(0, h), at(length, h), 0.043, 0.051, enamel);
    metal.rod(at(0, 0.151), at(length, high), 0.013, 0.013, dark, 5);
    const n = Math.ceil(length / 0.118);
    for (let i = 1; i < n; i++) bar((i * length) / n, high + 0.017, 0.011);
    metal.box(at(length, 0.851), 0.057, 0.162, 0.109, dark);
    for (const dir of [-1, 1]) {
      const root = shift(at(length, 0.887), dir * 0.075, 0, 0);
      metal.rod(at(length, 0.887), root, 0.012, 0.012, zinc);
      metal.rod(root, shift(root, 0, 0, -side * 0.12), 0.016, 0.016, zinc, 7, true);
    }
    const A = at(0, 0),
      B = at(length, 0);
    lot.segment(A, B, 0.027, p.y + 0.1, p.y + high + 0.055);
    if (mail) mailbox(lot, p, hinge, side, enamel);
    finish?.();
  }
  return { anchor, run, gate };
}

function mailbox(lot, p, hinge, side, color) {
  const at = (u, h, t) => shift(p, hinge * (0.25 + u), h, -side * t);
  const m = lot.metal,
    trim = paint(0x95978c),
    bone = paint(0xebe6d3),
    dark = paint(0x141510);
  for (const height of [0.805, 1.021]) m.box(at(-0.173, height, 0), 0.22, 0.029, 0.056, trim);
  m.box(at(0, 0.89, 0.036), 0.369, 0.33, 0.138, color);
  m.box(at(0, 0.885, 0.11), 0.349, 0.303, 0.019, paint(0x4c6657));
  m.box(at(0, 1.064, 0.047), 0.395, 0.034, 0.174, color);
  m.box(at(0, 0.996, 0.121), 0.297, 0.03, 0.008, dark);
  m.box(at(0, 1.016, 0.13), 0.316, 0.015, 0.033, trim);
  m.box(at(0, 0.885, 0.122), 0.157, 0.056, 0.008, trim);
  m.box(at(0, 0.885, 0.127), 0.144, 0.041, 0.004, bone);
  m.rod(at(0, 0.785, 0.118), at(0, 0.785, 0.134), 0.015, 0.015, trim, 10, true);
  m.box(at(0, 0.785, 0.135), 0.005, 0.014, 0.003, dark);
  lot.segment(at(-0.185, 0, 0.045), at(0.185, 0, 0.045), 0.086, p.y + 0.725, p.y + 1.081);
}

export function wheelieBin(lot, x, z) {
  const y = lot.ground(x, z),
    m = lot.metal;
  const at = (u, h, t) => pos(x + u, y + h, z + t);
  const plastic = paint(0x485749),
    lid = paint(0x354734),
    tyre = paint(0x25231f),
    steel = paint(0x929787);
  m.box(at(0, 0.465, 0), 0.52, 0.849, 0.542, plastic, 0.78);
  m.box(at(0, 0.879, 0), 0.558, 0.049, 0.595, plastic);
  m.box(at(0, 0.92, 0), 0.572, 0.048, 0.604, lid);
  m.box(at(0, 0.955, 0.01), 0.439, 0.024, 0.37, lid, 1.12);
  for (const u of [-0.238, 0.238]) {
    for (const h of [0.52, 0.62, 0.72, 0.82]) m.box(at(u, h, 0.04), 0.038, 0.015, 0.361, plastic);
    m.box(at(u, 0.897, 0.31), 0.047, 0.082, 0.135, lid);
    const dir = Math.sign(u);
    m.rod(at(dir * 0.19, 0.103, 0.188), at(dir * 0.266, 0.103, 0.188), 0.103, 0.103, tyre, 14, true);
    m.rod(at(dir * 0.267, 0.103, 0.188), at(dir * 0.272, 0.103, 0.188), 0.041, 0.039, steel, 10, true);
  }
  m.rod(at(-0.266, 0.9, 0.366), at(0.266, 0.9, 0.366), 0.019, 0.019, plastic, 9, true);
  m.box(at(0, 0.91, -0.314), 0.208, 0.024, 0.047, lid);
  lot.segment(at(0, 0, -0.069), at(0, 0, 0.119), 0.26, y, y + 0.966);
}
