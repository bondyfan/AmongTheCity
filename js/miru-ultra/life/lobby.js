import { batch, edge } from './batch.js';

const iron = 0x343737,
  black = 0x202323,
  bronze = 0xb99c71;

export function plant(b, x, y, z, size, indoor = false) {
  const { round, rod, leaf } = b,
    k = indoor ? 0.38 : 0.14;
  round(x, y + 0.21 * size, z, 0.42 * size, 0.42 * size, 0.42 * size, 0x574438, k);
  round(x, y + 0.4 * size, z, 0.46 * size, 0.064 * size, 0.46 * size, 0x937861, k);
  round(x, y + 0.435 * size, z, 0.405 * size, 0.012, 0.405 * size, 0x231e14, k);
  const height = (indoor ? 1.18 : 0.97) * size;
  rod([x, y + 0.42 * size, z], [x, y + height, z], 0.05 * size, 0x62412d, k);
  const palette = [0x819447, 0x435b2a, 0x647732, 0x8c994e, 0x52632d];
  for (let i = 0; i < 102; i++) {
    const t = ((i * 43) % 103) / 103,
      a = 2.4 * i + x;
    const r = (indoor ? 0.18 : 0.244) * Math.sqrt(1 - (2 * t - 1) ** 2) * size;
    const px = x + r * Math.sin(a),
      pz = z + r * Math.cos(a);
    const py = y + height + (t - 0.5) * size * (indoor ? 0.74 : 0.6);
    leaf(px, py, pz, 0.106 * size, 0.083 * size, (indoor ? 0.41 : 0.23) * size, palette[i % 5], k, [
      0.67 - t * 1.1,
      a,
      i,
    ]);
  }
}

// The doors stay fully open. Leaves park behind the sidelights, flush with
// the jambs. Nothing projects into the two metre opening of the live plan.
export function portal(b, u, h) {
  const { box, pane } = b;
  for (const s of [-1, 1]) {
    const a = u + s * 1.065;
    box(a, h * 0.5, 0.056, 0.127, h, 0.29, black, 0.16);
    box(a, h * 0.5, -0.096, 0.036, h, 0.024, bronze, 0.33);
    box(u + s * 1.18, 1.44, 0.023, 0.052, 0.77, 0.06, 0xcac8bc, 0.33);
    box(u + s * 1.5, 0.41, 0.073, 0.92, 0.13, 0.057, iron);
    box(u + s * 1.5, 1.35, 0.082, 0.92, 0.035, 0.038, 0xd4caae, 0.55);
  }
  box(u, h + 0.025, 0.081, 2.38, 0.13, 0.32, iron);
  box(u, h - 0.05, -0.03, 1.81, 0.018, 0.065, 0xffe6be, 2);
  if (h < 2.91) pane(u, (h + 3.03) * 0.5, 0.15, 2, 3.03 - h);
  box(u, 0.306, 0.49, 1.98, 0.024, 1.25, 0x363735);
}

// Economy LOD only. The real desks and internal partitions take over at
// the same instant the building's room batch becomes visible.
function distantOffice(b, e) {
  const { box } = b;
  b.use(e);
  box(18.9, 0.26, 3.5, 37.8, 0.08, 6.6, 0xc9bca6, 0.48);
  box(19, 1.79, 6.7, 38, 2.99, 0.1, 0x928373, 0.42);
  for (let k = 0; k < 7; k++) {
    const start = 5.21 * k - 0.05;
    box(start + 5.21, 1.76, 3.49, 0.14, 2.97, 6, 0xb7ae9e, 0.4);
    if (k === 5) continue;
    for (const a of [1.66, 3.54]) {
      const u = start + a;
      box(u, 1.011, 1.73, 1.36, 0.08, 0.68, 0xb38b5e, 0.47);
      box(u, 1.255, 1.73, 0.54, 0.39, 0.089, 0x2a2927);
      box(u, 0.67, 1.51, 0.51, 0.73, 0.47, 0x464546);
      for (const s of [-1, 1]) box(u + s * 0.53, 0.67, 1.75, 0.066, 0.7, 0.51, iron);
    }
  }
}

export function office(parent, plan, light) {
  const b = batch('Pošta • prosklené přízemí', parent, light);
  const { box, pane, round } = b;
  const front = edge(plan, 27),
    entry = plan.entrance,
    door = entry.t * front.len;
  // Finish on an existing mullion. The short chamfer at the corner and
  // both segments facing Míru follow the footprint, with no square shortcut.
  const sides = [front, edge(plan, 26), edge(plan, 25), edge(plan, 24)];
  const spans = [(front.len * 14) / 22, sides[1].len, sides[2].len, sides[3].len];
  sides.forEach((e, i) => {
    b.use(e);
    const w = spans[i],
      n = [14, 1, 4, 2][i];
    box(w / 2, 0.165, 0.211, w, 0.33, 0.43, 0x545450, 0.2);
    box(w / 2, 0.358, 0.158, w, 0.087, 0.33, iron);
    box(w / 2, 3.152, 0.206, w, 0.176, 0.47, 0x484742, 0.2);
    box(w / 2, 3.052, 0.128, w, 0.046, 0.33, black);
    for (let j = 0; j <= n; j++) {
      const u = (j * w) / n;
      if (!i && Math.abs(door - u) < 1) continue;
      box(u, 1.7, 0.117, 0.103, 2.87, 0.244, black, 0.16);
      box(u, 1.71, -0.012, 0.052, 2.84, 0.022, 0x5e625e, 0.24);
    }
    for (let j = 0; j < n; j++) {
      let left = (j * w) / n,
        right = ((j + 1) * w) / n;
      if (!i && Math.abs(left - door) < 1) left = door + 1;
      if (!i && Math.abs(right - door) < 1) right = door - 1;
      pane((left + right) / 2, 1.702, 0.112, right - left, 2.683);
      if (i === 0) {
        const u = ((j + 0.5) * w) / n;
        for (const depth of [1.25, 3.98]) {
          box(u, 2.954, depth, 1.84, 0.119, 0.46, 0x665e4e, 0.39);
          box(u, 2.876, depth, 1.69, 0.057, 0.38, 0xffebc3, 2.25);
        }
      }
    }
    if (i > 1) {
      box(w / 2, 2.99, 1.03, w - 0.7, 0.04, 0.15, 0xffecc7, 2);
      box(w / 2, 3.1, 1.42, w, 0.1, 2.25, 0xcfbfab, 0.45);
      if (i === 2) plant(b, w * 0.47, 0.304, 1.12, 1.15, true);
    }
  });
  b.use(front);
  portal(b, door, 2.68);
  box(18.96, 3.125, 3.29, 37.92, 0.1, 6.18, 0xe4d8c2, 0.68);
  for (let i = 1; i < 13; i++) box(i * 2.7, 3.063, 3.29, 0.025, 0.026, 6.18, 0x70695c, 0.34);
  for (let i = 0; i < 7; i++) {
    // At the ends of the building's actual 5.21 m office partitions.
    const u = 5.16 + i * 5.21;
    round(u, 1.69, 0.71, 0.39, 2.79, 0.39, 0xe8e3d3, 0.68);
    round(u, 0.424, 0.71, 0.421, 0.25, 0.421, 0x777777, 0.23);
    round(u, 3.01, 0.71, 0.44, 0.075, 0.44, 0xb4a799, 0.27);
    if (i !== 5) {
      box(u - 2.6, 0.74, 1.91, 4.59, 0.839, 0.08, 0x956132, 0.24);
      box(u - 2.6, 1.171, 1.91, 4.63, 0.042, 0.118, 0xf5dfbc, 0.37);
      for (let j = 1; j < 11; j++) box(u - 4.9 + j * 0.416, 0.736, 1.863, 0.022, 0.823, 0.019, 0x63442e, 0.22);
    }
  }
  // Amber dots across the fixed glass leave the true opening legible.
  for (let i = 0; i < 14; i++)
    for (let j = 0; j < 9; j++) {
      const u = ((i + 0.13 + j * 0.092) * front.len) / 22;
      if (Math.abs(door - u) > 1.86) box(u, 1.486, 0.102, 0.087, 0.031, 0.009, 0xe1d7bc, 0.24);
    }
  for (const u of [1.04, 9.12, 16.9, 27.56, 32.59]) plant(b, u, 0.301, 0.71, 1.23, true);
  b.finish();
  const far = batch('Pošta • vzdálené kanceláře', parent, light);
  distantOffice(far, front);
  return { far: far.finish(), sides, spans };
}
