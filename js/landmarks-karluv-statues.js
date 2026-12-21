// Charles Bridge carvings. One right-handed frame per plinth, +z towards the
// pavement. All dimensions in metres. Only the landmark batch owns the mesh.
import { K } from './landmarkskit.js';

const TAU = Math.PI * 2;
const ring = (n, fn) => Array.from({ length: n }, (_, j) => fn(j * TAU / n, j));
const unit = ([x, y, z]) => {
  const d = Math.hypot(x, y, z) || 1;
  return [x / d, y / d, z / d];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// Join closed sections from foot to crown. The fourth coordinate is the
// local patina (dark hollows, worn ridges). Share some of the adjacent face
// normals within a carving, never across its edge or onto the plinth.
function loft(kit, point, rows, soft = 0) {
  const { col, nrm } = kit.s;
  const start = col.length, corners = [];
  const sections = rows.map(row => row.map(([x, y, z, shade = 1]) => ({
    p: point(x, y, z), shade, sum: [0, 0, 0],
  })));
  function face(a, b, c) {
    if (a === b || b === c || a === c) return;
    const k = col.length;
    kit.tri(a.p, b.p, c.p, 0, 0, 0);
    if (col.length === k) return;
    let j = k;
    for (const v of [a, b, c]) {
      for (let d = 0; d < 3; d++) {
        col[j] *= v.shade;
        v.sum[d] += nrm[j++];
      }
      if (soft) corners.push(v);
    }
  }
  for (let h = 1; h < sections.length; h++) {
    const a = sections[h - 1], b = sections[h];
    const n = Math.max(a.length, b.length);
    for (let j = 0; j < n; j++) {
      const l = (j + 1) % n, p = a[j % a.length], q = b[l % b.length];
      face(p, a[l % a.length], q);
      face(p, q, b[j % b.length]);
    }
  }
  if (!soft) return;
  for (const row of sections) for (const v of row) v.sum = unit(v.sum);
  for (let i = 0; i < corners.length; i++) {
    const j = start + i * 3;
    const normal = unit(corners[i].sum.map((x, d) => nrm[j + d] * (1 - soft) + soft * x));
    for (let d = 0; d < 3; d++) nrm[j + d] = normal[d];
  }
}

// A sleeve or a staff follows a bent centre line. Transport the section
// through the elbow so the seam cannot flip when the forearm points up.
function sweep(kit, point, path, n = 4, soft = 0.53) {
  let side;
  const rows = path.map(([x, y, z, r, shade], i) => {
    if (!r) return [[x, y, z, shade]];
    const a = path[i - 1] || path[i], b = path[i + 1] || path[i];
    const t = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    side ??= Math.abs(t[0]) > 0.85 ? [0, 1, 0] : [1, 0, 0];
    const front = unit(cross(side, t));
    side = cross(t, front);
    return ring(n, ang => {
      const s = r * Math.sin(ang), c = r * Math.cos(ang);
      return [x + side[0] * s + front[0] * c, y + side[1] * s + front[1] * c,
        z + side[2] * s + front[2] * c, shade];
    });
  });
  loft(kit, point, rows, soft);
}

const rect = (y, w, d, k = 1) => [[-w, y, d, k], [w, y, d, k], [w, y, -d, k], [-w, y, -d, k]];
function plinth(kit, P, dark, ornate) {
  // The foot stays inside the original 1.70 x 1.30 m footprint.
  kit.set(0xb9a584, K.stone);
  const profile = ornate ? [
    [[0, -0.2, 0]], rect(-0.2, 0.85, 0.65, 0.58), rect(0.1, 0.85, 0.65, 0.76),
    rect(0.22, 0.76, 0.56), rect(1.38, 0.73, 0.54, 0.53), rect(1.52, 0.87, 0.65, 0.36),
    rect(1.62, 0.87, 0.65), rect(1.68, 0.79, 0.59, 0.9),
  ] : [
    [[0, -0.2, 0]], rect(-0.2, 0.85, 0.65, 0.58), rect(0.22, 0.76, 0.56),
    rect(1.38, 0.73, 0.54, 0.53), rect(1.52, 0.87, 0.65, 0.36), rect(1.68, 0.79, 0.59),
  ];
  loft(kit, P, profile);
  kit.set(dark, K.metal);
  const steps = [rect(1.68, 0.79, 0.59), rect(1.94, 0.76, 0.55, 1.3), [[0, 1.94, 0]]];
  if (ornate) steps.splice(1, 0, rect(1.77, 0.79, 0.59, 1.65), rect(1.82, 0.76, 0.55, 0.68));
  loft(kit, P, steps);
  if (!ornate) return;
  kit.set(0x958365, K.stone);
  loft(kit, P, [rect(0.27, 0.75, 0.55, 0.6), rect(0.32, 0.79, 0.59),
    rect(0.4, 0.76, 0.58, 1.3), rect(0.44, 0.73, 0.54)]);
  loft(kit, P, [rect(1.21, 0.72, 0.53), rect(1.27, 0.78, 0.59, 0.56),
    rect(1.32, 0.78, 0.59, 1.25), rect(1.36, 0.72, 0.53)]);
  // Recessed oval bronze cartouche on the path side.
  const oval = (r, z, k) => ring(10, a => [r * 0.46 * Math.sin(a), 0.83 - r * 0.34 * Math.cos(a), z, k]);
  kit.set(0x76604a, K.metal);
  loft(kit, P, [oval(1, 0.53, 0.36), oval(0.91, 0.613, 1.6), oval(0.78, 0.58, 0.43), [[0, 0.83, 0.586]]]);
  kit.set(0xac8e56, K.metal);
  const rays = ring(16, (a, j) => {
    const r = j % 2 ? 0.073 : 0.192;
    return [r * Math.sin(a), 0.83 - r * Math.cos(a), 0.594, j % 2 ? 0.55 : 1.1];
  });
  loft(kit, P, [[[0, 0.83, 0.566]], rays, [[0, 0.83, 0.638]]]);
}

// A weight-bearing leg, bent knee and counter-rotated shoulders. The ridges
// spiral with the garment and die away at the waist. Tone the valleys at
// the vertices so even a crease thinner than a texel will filter smoothly.
function robes(kit, P, lean, fine, tone) {
  kit.set(tone, K.metal);
  const section = (y, x, w, d, twist, fold, shade) => ring(fine ? 16 : 8, (a, j) => {
    const angle = a + lean * twist, s = Math.sin(angle), c = Math.cos(angle);
    const ridge = (j % 2 ? -1 : 1) * (0.82 + 0.18 * Math.sin(a * 3));
    const radius = 1 + fold * ridge;
    const knee = Math.max(0, -s * lean) * Math.max(c, 0) * (y < 1.15 ? 0.22 : 0);
    const hem = y === 0 ? (fine ? Math.max(0, c * 0.14 - s * lean * 0.06) : 0) - 0.02 : 0;
    return [lean * x + w * s * radius, y + hem + (y > 1.7 ? s * lean * 0.04 : 0),
      d * c * radius + knee, shade * (1 + ridge * fold * 2.2)];
  });
  const robe = [
    section(0, 0, 0.326, 0.28, -0.29, 0.18, 0.52),
    section(0.82, -0.04, 0.304, 0.22, 0.12, 0.16, 1),
    section(1.56, 0.04, 0.226, 0.19, 0.28, 0.06, 0.59),
    section(2.035, -0.04, 0.35, 0.213, -0.14, 0.06, 1.06),
    section(2.23, -0.05, 0.127, 0.13, -0.06, 0, 0.62),
  ];
  if (fine) {
    robe.splice(1, 0, section(0.3, 0.018, 0.326, 0.24, -0.18, 0.24, 1.08));
    robe.splice(3, 0, section(1.33, 0.055, 0.26, 0.214, 0.39, 0.13, 0.78));
    robe.splice(5, 0, section(1.77, -0.016, 0.272, 0.218, 0, 0.1, 1.03));
    robe.splice(7, 0, section(2.145, -0.05, 0.27, 0.18, -0.1, 0.08, 0.73));
  }
  loft(kit, P, robe, 0.38);
  if (!fine) return;
  for (const s of [-1, 1]) {
    const z = s === lean ? 0.18 : 0.33;
    sweep(kit, P, [[s * 0.13, 0.08, 0.04, 0.105, 0.42], [s * 0.17, 0.078, z, 0.09],
      [s * 0.2, 0.05, z + 0.082, 0]], 6);
  }
  // The mantle hangs on one shoulder and catches under the opposite arm.
  // Joined around the back, it has a separate scalloped lip below the belt.
  kit.set(0x736957, K.metal);
  const wrap = (lift, width, shade) => ring(14, (a, j) => {
    const s = Math.sin(a), c = Math.cos(a);
    const y = 1.32 + lean * s * 0.43 + 0.23 * Math.abs(s) - 0.1 * c;
    const r = width + (j % 2 ? -0.017 : 0.008);
    return [(0.285 + r) * s, y + lift, (0.26 + r) * c, shade * (j % 2 ? 0.75 : 1.08)];
  });
  loft(kit, P, [wrap(-0.035, -0.11, 0.32), wrap(0, 0.036, 0.96),
    wrap(0.077, 0.025, 1.28), wrap(0.22, -0.11, 0.45)], 0.4);
  sweep(kit, P, [[lean * 0.24, 2.03, -0.08, 0.117], [lean * 0.23, 2.11, 0.15, 0.093],
    [-lean * 0.02, 1.91, 0.224, 0.064], [-lean * 0.25, 1.86, 0.12, 0.079],
    [-lean * 0.28, 1.77, -0.04, 0]], 5);
}

function head(kit, P, lean, turn, bow, beard, fine) {
  const H = (x, y, z) => {
    const v = y - 2.23, d = z * Math.cos(bow) + v * Math.sin(bow);
    return P(-lean * 0.05 + x * Math.cos(turn) + d * Math.sin(turn),
      2.23 + v * Math.cos(bow) - z * Math.sin(bow), 0.03 + d * Math.cos(turn) - x * Math.sin(turn));
  };
  kit.set(0x827862, K.metal);
  // Concentrate the profile samples either side of the nose. The eye
  // sockets recede under the brow, with a much narrower ridge at the lips.
  const angles = fine ? [0, 0.2, 0.54, 1, 1.57, 2.29, Math.PI] : [0, 1.02, 2.16, Math.PI];
  const n = 2 * (angles.length - 1);
  const row = (y, w, d, z, k, bridge = 0, socket = 0) => ring(n, (_, j) => {
    const side = Math.min(j, n - j), a = angles[side] * (j > n / 2 ? -1 : 1);
    const c = Math.cos(a), eye = side === 2 && socket;
    return [w * Math.sin(a), y, z + d * c + (side === 0 ? bridge : eye ? -socket : 0),
      k * (0.46 + Math.max(0, c) * 0.86) * (eye ? 0.16 : 1)];
  });
  const face = [row(2.13, 0.116, 0.116, 0, 0.43), row(2.312, 0.12, 0.166, 0.025, 0.91)];
  if (fine) face.push(row(2.366, 0.135, 0.175, 0.021, 0.71, 0.017),
    row(2.381, 0.14, 0.171, 0.018, 0.48), row(2.419, 0.15, 0.176, 0.013, 0.96, 0.013));
  face.push(row(2.451, 0.158, 0.183, 0.012, 1.1, 0.061));
  if (fine) face.push(row(2.498, 0.155, 0.172, 0.013, 0.82, 0.042, 0.034),
    row(2.536, 0.164, 0.193, 0.013, 1.19, 0.009));
  face.push(row(2.613, 0.16, 0.173, -0.018, 0.56), [[0, 2.736, -0.038, 0.73]]);
  loft(kit, H, face, 0.64);
  if (!fine) return;
  kit.set(0x534c3e, K.metal);
  const locks = (w, y, t) => ring(12, (a, j) => {
    const c = Math.cos(a), r = w * (j % 2 ? 0.94 : 1.09);
    return [r * Math.sin(a), y - t * (1 - c) + 0.027 * Math.sin(a * 3),
      r * c * 1.18 - 0.028, j % 2 ? 0.61 : 1.44];
  });
  loft(kit, H, [locks(0.103, 2.584, 0.21), locks(0.196, 2.612, 0.17),
    locks(0.172, 2.714, 0.058), [[-0.037, 2.76, -0.036]]], 0.66);
  for (const s of [-1, 1]) {
    sweep(kit, H, [[0.04 * s, 2.683, 0.109, 0.046], [0.133 * s, 2.608, 0.112, 0.072, 1.55],
      [0.168 * s, 2.476, 0.052, 0.047, 0.82], [0.164 * s, 2.352, 0.087, 0.052, 1.28],
      [0.128 * s, 2.27, 0.071, 0]], 5);
  }
  if (beard) {
    for (const s of [-1, 1]) {
      sweep(kit, H, [[0.092 * s, 2.397, 0.118, 0.06, 0.64], [0.055 * s, 2.312, 0.174, 0.093, 1.37],
        [0.046 * s, 2.216, 0.19, 0.068, 0.9], [0.03 + 0.055 * s, 2.129 + 0.023 * s, 0.219, 0]], 6);
    }
  }
}

// Elbow, wrist and fingertips, in the figure's frame.
const GESTURES = {
  offer: [[-0.56, 1.615, 0.1], [-0.835, 1.921, 0.245], [-0.972, 2.094, 0.31]],
  bless: [[0.59, 1.72, 0.142], [0.74, 2.084, 0.36], [0.78, 2.32, 0.425]],
  staff: [[0.41, 1.58, 0.06], [0.466, 1.82, 0.25], [0.525, 1.92, 0.404]],
  breast: [[-0.48, 1.58, 0.17], [-0.168, 1.819, 0.34], [0.035, 1.915, 0.3]],
  book: [[0.464, 1.542, 0.11], [0.226, 1.602, 0.436], [0.045, 1.64, 0.446]],
  belt: [[-0.41, 1.59, 0.1], [-0.111, 1.49, 0.314], [0.093, 1.453, 0.301]],
  rest: [[0.463, 1.597, 0.032], [0.39, 1.19, 0.136], [0.31, 1.005, 0.167]],
  point: [[-0.68, 1.762, 0.087], [-0.865, 2.09, 0.29], [-0.949, 2.3, 0.37]],
};

function arm(kit, P, s, gesture, fine, tone) {
  const [elbow, wrist, tips] = GESTURES[gesture];
  const shoulder = [s * 0.253, 2.014, -0.003];
  const mix = (a, b, t) => a.map((v, j) => v + (b[j] - v) * t);
  kit.set(tone, K.metal);
  if (!fine) {
    sweep(kit, P, [[s * 0.202, 2.023, 0, 0.146], [...elbow, 0.159, 0.68],
      [...wrist, 0.115, 1.28], [...tips, 0]], 4);
    return;
  }
  sweep(kit, P, [[s * 0.115, 2.092, 0, 0], [...shoulder, 0.169],
    [...mix(shoulder, elbow, 0.48), 0.159, 1.19], [...mix(shoulder, elbow, 0.79), 0.132, 0.62],
    [...elbow, 0.16, 1.07], [...mix(elbow, wrist, 0.43), 0.116, 0.58],
    [...mix(elbow, wrist, 0.77), 0.135, 1.37], [...wrist, 0.08, 0.51]], 7, 0.66);
  kit.set(0x867c6c, K.metal);
  const mid = mix(wrist, tips, 0.47);
  const open = gesture === 'bless' || gesture === 'offer';
  sweep(kit, P, [[...mix(wrist, tips, -0.3), 0.074, 0.6], [...mid, 0.084],
    [...mix(wrist, tips, open ? 0.61 : 0.91), 0.062], [...mix(wrist, tips, open ? 0.72 : 1), 0]], 6);
  sweep(kit, P, [[...mid, 0.048], [mid[0] - s * 0.07, mid[1] + 0.048, mid[2] + 0.022, 0.035],
    [mid[0] - s * 0.094, mid[1] + 0.094, mid[2] + 0.047, 0]], 4);
  if (open) {
    for (let j = -1; j <= 1; j++) {
      const tip = mix(wrist, tips, j === 0 ? 1.09 : 1);
      tip[0] += s * j * 0.031;
      sweep(kit, P, [[mid[0], mid[1], mid[2] + j * 0.032, 0.032],
        [tip[0], tip[1] - 0.03, tip[2] + j * 0.056, 0.022], [tip[0], tip[1], tip[2] + j * 0.05, 0]], 4);
    }
  }
}

function attributes(kit, P, pose, fine, gold) {
  if (pose === 'reader') {
    // A codex tilted into the palm, lighter cut pages between the boards.
    const book = (x, y, z) => P(x + 0.141, y + 1.67 + 0.37 * z, 0.357 + z - 0.37 * y);
    kit.set(0x493d32, K.metal);
    loft(kit, book, [[[0, -0.048, 0]], rect(-0.048, 0.208, 0.163),
      rect(0.048, 0.208, 0.163, 2.1), [[0, 0.048, 0]]]);
    if (fine) {
      kit.set(0xb69b69, K.metal);
      loft(kit, book, [rect(-0.024, 0.183, 0.171), rect(0.024, 0.183, 0.171)]);
    }
  }
  if (pose === 'cross' || pose === 'john' || pose === 'pilgrim') {
    const staff = (x, y, z) => {
      const tilt = pose === 'pilgrim' ? (y - 1.87) * 0.19 : 0;
      return P(x + 0.5 + tilt, y, z + 0.329 + tilt * 0.36);
    };
    const top = pose === 'pilgrim' ? 2.42 : 3.41;
    kit.set(0x735331, K.metal);
    loft(kit, staff, [rect(-0.018, 0.046, 0.045), rect(top, 0.046, 0.045), [[0, top, 0]]]);
    if (pose !== 'pilgrim') {
      loft(kit, staff, [[[0, 3.003, 0]], rect(3.003, 0.314, 0.038), rect(3.12, 0.314, 0.038), [[0, 3.12, 0]]]);
    }
    if (fine) {
      kit.set(0xc2a46d, K.metal);
      sweep(kit, staff, [[0, top - 0.068, 0, 0.065], [0, top, 0, 0.074], [0, top + 0.072, 0, 0]], 6);
    }
  }
  if (pose !== 'john') return;
  const halo = a => [Math.sin(a) * 0.352 - 0.032, 2.561 + Math.cos(a) * 0.384, 0.018];
  if (fine) {
    kit.set(0xa38850, K.metal);
    sweep(kit, P, Array.from({ length: 15 }, (_, j) => [...halo((j - 7) * 0.436), 0.015]), 3);
  }
  kit.set(gold, K.metal);
  for (let j = -2; j <= 2; j++) {
    const [x, y, z] = halo(j * 0.872);
    const rays = ring(fine ? 10 : 4, (a, k) => {
      const r = fine && k % 2 === 0 ? 0.036 : 0.084;
      return [x + r * Math.sin(a), y - r * Math.cos(a), z];
    });
    loft(kit, P, [[[x, y, z - 0.038]], rays, [[x, y, z + 0.038]]]);
  }
}

// Posture, turn and inclination of the head, gestures, mantle and beard.
const POSES = {
  cross:   [1, -0.42, 0.04, 'offer', 'staff', 0x6d6456, true],
  john:    [1, 0.18, 0.31, 'breast', 'staff', 0x534f45, true],
  pilgrim: [-1, 0.46, 0.13, 'belt', 'staff', 0x60594d, true],
  reader:  [-1, 0.13, 0.51, 'breast', 'book', 0x595348, false],
  apostle: [1, 0.59, -0.12, 'breast', 'bless', 0x706759, true],
  witness: [-1, -0.55, -0.21, 'point', 'rest', 0x655f52, false],
};

export function bridgeSculpture(kit, centre, ux, uz, i, e, dark, gold) {
  const P = (x, y, z) => [centre[0] + ux * x - uz * z, centre[1] + y, centre[2] + uz * x + ux * z];
  plinth(kit, P, dark, i < 3);
  // Landmarks are baked once into static chunks, without a camera. Keep
  // the intricate folds on the two large groups, simpler cuts elsewhere.
  function saint(pose, x, z, scale, yaw) {
    const [lean, turn, bow, left, right, tone, beard] = POSES[pose];
    const c = Math.cos(yaw) * scale, s = Math.sin(yaw) * scale;
    const stance = i === 2 && e < 0 ? x * 0.097 : 0;
    const local = (u, h, v) => P(x + c * u + s * v + stance * h, 1.94 + scale * h, z + c * v - s * u);
    const fine = i === 2 || (i === 1 && pose === 'john');
    robes(kit, local, lean, i === 2, tone);
    head(kit, local, lean, turn, bow, beard, fine);
    arm(kit, local, -1, left, fine, tone);
    arm(kit, local, 1, right, fine, tone);
    attributes(kit, local, pose, fine, gold);
  }
  const kind = (i * 2 + (e > 0 ? 1 : 0)) % 5;
  if (i === 2 && e < 0) {
    saint('reader', -0.396, 0.076, 0.93, -0.81);
    saint('apostle', 0.4, -0.055, 1, 0.69);
  } else if (kind === 0 || kind === 3) {
    saint(kind === 0 ? 'cross' : 'witness', -0.399, -0.154, 0.936, -0.36);
    saint(kind === 0 ? 'reader' : 'pilgrim', 0.398, 0.133, 1, kind === 0 ? 0.26 : 0.54);
  } else {
    const solo = kind === 2 ? 'john' : kind === 1 ? 'apostle' : 'witness';
    saint(solo, 0, 0, kind === 1 ? 0.9 : 1, 0.48 * Math.sin(i * 1.67 + e));
  }
}
