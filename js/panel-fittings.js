import { lobbyStructure } from './panel-lobby.js';
import { box } from './panel-view.js';

const brass = 0xc6a160,
  chrome = 0xc2cbca,
  black = 0x262727,
  cream = 0xf5ebd6;
const sofa = [0x476774, 0xb46a44, 0x597154, 0x834340, 0x825c48];
const wood = [0xab6942, 0x9d613e, 0x754533, 0xbb8657, 0x965c42];
const pi = Math.PI;

// Furniture offsets are measured inwards from the door. Keep a clear
// route from it to the window and from there into the sleeping alcove.
function furnish(unit, add) {
  const { door, depth: d, span, variation: k, side, split } = unit;
  const r = span * 0.5,
    l = -r,
    oak = wood[k % 5],
    textile = sofa[k % 5];
  const put = (x, y, z, w, h, b, col, solid = false, style = 'paint') =>
    add(door.u + x, y, door.v + side * z, w, h, b, col, solid, style);
  put(0, 0.009, d / 2, span - 0.16, 0.015, d - 0.18, 0xc89969, false, 'parquet');
  // Bed with a headboard, two pillows and a folded cover.
  const bw = Math.min(1.54, r - 0.82);
  if (bw > 0.65) {
    const x = l + bw * 0.5 + 0.23;
    put(x, 0.19, d - 1.23, bw + 0.12, 0.35, 2.08, oak, true, 'oak');
    put(x, 0.55, d - 0.2, bw + 0.1, 1, 0.1, oak, true, 'oak');
    put(x, 0.425, d - 1.23, bw, 0.17, 2, cream, false, 'fabric');
    put(x, 0.54, d - 1.54, bw + 0.03, 0.09, 1.43, textile, false, 'fabric');
    put(x, 0.595, d - 0.98, bw + 0.04, 0.05, 0.22, 0xc9bca6, false, 'fabric');
    for (const s of [-1, 1]) put(x + s * bw * 0.24, 0.575, d - 0.52, bw * 0.43, 0.14, 0.42, 0xfff6e5, false, 'fabric');
    if (unit.bath) {
      const size = split - unit.u0;
      put(l + size / 2, 0.029, 1.12, size - 0.17, 0.028, 2, 0xc0ccce, false, 'terrazzo');
      put(l + 0.65, 0.139, 0.71, 1, 0.21, 1, cream, true);
      put(l + 0.65, 1.09, 1.2, 1, 1.84, 0.045, 0x84a8ae, true, 'glass');
      put(l + 0.65, 2.01, 1.2, 1, 0.048, 0.045, chrome);
      put(l + 0.25, 1.45, 0.62, 0.045, 0.93, 0.045, chrome);
      put(l + 0.32, 1.86, 0.62, 0.22, 0.07, 0.155, chrome);
      put(l + size - 0.53, 0.51, 0.5, 0.68, 0.89, 0.54, cream, true);
      put(l + size - 0.53, 1.42, 0.155, 0.62, 0.74, 0.075, 0x91abb3);
      put(l + size - 0.53, 0.974, 0.5, 0.57, 0.047, 0.38, 0xd3dadb);
    } else if (d > 3.32) {
      put(x, 1.02, 0.47, bw, 2, 0.56, oak, true, 'oak');
      for (const s of [-1, 1]) put(x + s * 0.07, 1.1, 0.77, 0.024, 0.2, 0.04, brass);
    }
  }
  if (r < 1.6) {
    put(0, 0.42, d - 0.42, Math.min(span - 0.32, 1.56), 0.83, 0.56, oak, true, 'oak');
    put(0, 0.87, d - 0.42, Math.min(span - 0.3, 1.6), 0.07, 0.59, cream);
    return;
  }
  // Kitchen unit, enamel oven, hotplates, sink, wall cupboards and fridge.
  const count = Math.max(1, Math.floor((r - 0.94) / 0.59));
  for (let i = 0; i < count; i++) {
    const x = r - 0.46 - i * 0.59;
    put(x, 0.46, 0.49, 0.575, 0.87, 0.61, i === 1 ? cream : oak, true, 'oak');
    put(x, 0.918, 0.49, 0.59, 0.056, 0.65, 0xd7d0bc);
    put(x, 1.8, 0.345, 0.57, 0.53, 0.32, [cream, 0xe9e5d7, 0x9caea1, 0x847461][k % 4], true);
    put(x, 1.6, 0.52, 0.24, 0.026, 0.034, chrome);
    put(x, 0.78, 0.812, 0.3, 0.03, 0.046, chrome);
    if (i === 1) {
      put(x, 0.47, 0.806, 0.47, 0.42, 0.028, black);
      for (const s of [-1, 1]) put(x + s * 0.12, 0.96, 0.46, 0.18, 0.018, 0.26, black);
    } else if (!i) {
      put(x, 0.955, 0.48, 0.42, 0.024, 0.35, chrome);
      put(x, 1.06, 0.27, 0.045, 0.24, 0.045, chrome);
      put(x, 1.16, 0.33, 0.045, 0.045, 0.15, chrome);
    }
  }
  if (d > 3.6 && r > 2.1) {
    put(r - 0.47, 0.94, 1.2, 0.64, 1.86, 0.65, 0xe9e6d9, true);
    put(r - 0.81, 0.67, 1.2, 0.035, 0.03, 0.65, black);
    put(r - 0.83, 1.2, 1.45, 0.04, 0.45, 0.04, chrome);
  }
  if (r > 2.32 && d > 2.8) {
    const width = Math.min(2.32, r - 1),
      x = r - width / 2 - 0.45;
    put(x, 0.03, d - 1.58, width + 0.25, 0.022, 2.36, textile);
    put(x, 0.05, d - 1.58, width + 0.04, 0.023, 2.1, [0xdbc39f, 0xf0d4b8, 0xd6c6b7][k % 3], false, k % 2 ? 'rug' : 'fabric');
    put(x, 0.217, d - 0.7, width, 0.256, 0.85, textile, true, 'fabric');
    for (let i = -1; i <= 1; i++)
      put(x + i * (width - 0.22) / 3, 0.383, d - 0.785, (width - 0.235) / 3, 0.142, 0.67, textile, false, 'fabric');
    put(x, 0.63, d - 0.34, width, 0.66, 0.23, textile, true, 'fabric');
    for (const s of [-1, 1]) {
      put(x + s * width * 0.47, 0.45, d - 0.7, 0.15, 0.43, 0.85, textile, true, 'fabric');
      put(x + s * width * 0.29, 0.61, d - 0.55, 0.365, 0.37, 0.21, s === 1 ? cream : 0xe4ac52, false, 'fabric').pitch = side * 0.27;
    }
    if (d > 3.45) {
      put(x, 0.42, d - 1.83, width * 0.6, 0.08, 0.54, oak, true, 'oak');
      for (const s of [-1, 1]) put(x + s * width * 0.24, 0.22, d - 1.83, 0.08, 0.42, 0.42, black);
      put(x, 0.49, d - 1.83, 0.31, 0.045, 0.22, 0x354854);
    }
  }
  if (split && r > 3.45 && (!unit.bath || d > 6.25)) {
    put(split - door.u + 0.12, 1.28, d * 0.79, 0.09, 0.59, 0.91, black, true);
    put(split - door.u + 0.17, 1.28, d * 0.79, 0.015, 0.52, 0.84, 0x263e50);
  }
  // Radiator under a window. A pot and a few leaves on the sill.
  put(0.14, 0.41, d - 0.16, 1.25, 0.63, 0.17, cream, true);
  for (let j = 0; j < 10; j++) put(-0.42 + j * 0.12, 0.41, d - 0.26, 0.065, 0.59, 0.04, 0xd9d8cb);
  put(0.14, 0.79, d - 0.17, 1.38, 0.05, 0.32, 0xc3b89f);
}

// Shared by the street view and the entrance of the occupied floor.
export function entranceTrim(at, { type, ink }, w, h) {
  const apron = type === 'tower' ? 3.8 : type === 'slab' ? 3.2 : 2.7;
  at(0, h + 0.16, 0.64, apron, 0.14, 1.6, ink);
  at(0, h + 0.11, 1.45, apron, 0.12, 0.08, 0xf2eddc);
  at(0, -0.076, 0.35, w + 0.24, 0.15, 1.03, 0x918b83);
  at(0, -0.198, 1, w + 0.37, 0.1, 0.38, 0x938e87);
  at(-1.22, 1.3, 0.05, 0.29, 0.47, 0.12, black);
  for (let j = 0; j < 5; j++) at(-1.22, 1.15 + j * 0.06, 0.119, 0.2, 0.033, 0.02, chrome);
}

export function fittings(p, fi, outside = false, lobby = null) {
  const f = p.floors[fi],
    items = [],
    solid = [],
    labels = [];
  const { b, front, hall, ink, paint, seed, wood: trim } = p.block;
  function add(u, y, v, w, h, d, col, hard = false, style = 'paint', a = 0) {
    const piece = box(p, u, f.y + y, v, w, h, d, col, a, style);
    items.push(piece);
    if (hard) solid.push(piece);
    return piece;
  }
  // The door leaves alone disappear into the wall when seen from a car.
  // Show the canopy and steps even before the lobby is furnished.
  if (outside) {
    for (const d of f.doors) {
      if (!d.entry) continue;
      const a = d.angle ?? 0, c = Math.cos(a), s = Math.sin(a);
      entranceTrim((x, y, z, w, h, depth, col) =>
        add(d.u + x * c + z * s, y, d.v + x * s - z * c, w, h, depth, col, false, 'paint', a),
        p.block, d.width, Math.min(2.36, f.h - 0.01));
    }
    return { items, solid, labels };
  }
  // A near street view shares all door frames and the landing with a visit.
  if (lobby === 'shell') lobbyStructure(p, add, items);
  // Painted dado and skirting follow the cuts in each wall, including
  // the landing. No trim or threshold crosses a flat's opening.
  for (const wall of f.walls) {
    if (wall.kind === 'partition') continue;
    const { u0, v0, u1, v1, gaps } = wall,
      along = u0 !== u1;
    const thickness = wall.kind === 'core' ? 0.226 : 0.152;
    for (const [a, z] of gaps.length
      ? [
          [0, gaps[0][0]],
          [gaps[0][1], 1],
        ]
      : [[0, 1]]) {
      const len = (z - a) * Math.hypot(u1 - u0, v1 - v0);
      if (len < 0.02) continue;
      const u = u0 + ((u1 - u0) * (a + z)) / 2,
        v = v0 + ((v1 - v0) * (a + z)) / 2;
      for (const [y, h, t, col] of [
        [0.644, 1.28, 0.012, paint],
        [1.29, 0.043, 0.022, ink],
        [0.067, 0.13, 0.032, 0x514f47],
      ]) {
        add(u, y, v, along ? len : thickness + t, h, along ? thickness + t : len, col);
      }
    }
  }
  const span = b.u1 - b.u0,
    n = Math.ceil(span / 2.5);
  for (let i = 0; i < n; i++) {
    add(
      b.u0 + (span * (i + 0.5)) / n,
      0.007,
      (front + hall) / 2,
      span / n,
      0.013,
      front - hall,
      0xc1bdb0,
      false,
      'terrazzo',
    );
  }
  for (const d of f.doors) {
    const { u, v, role, width: w, side, angle: a = 0 } = d,
      lift = role === 'lift',
      entry = role === 'entry';
    const h = Math.min(entry ? 2.36 : 2.1, f.h - 0.01);
    const at = (x, y, z, width, height, depth, col, style = 'paint') =>
      add(
        u + x * Math.cos(a) + z * Math.sin(a),
        y,
        v + x * Math.sin(a) - z * Math.cos(a),
        width,
        height,
        depth,
        col,
        false,
        style,
        a,
      );
    const edge = lift ? 0x555c60 : role === 'flat' ? trim : ink;
    for (const sign of [-1, 1]) at((sign * w) / 2, h / 2, 0, 0.085, h, lift ? 0.28 : 0.21, edge);
    at(0, h, 0, w + 0.09, 0.07, lift ? 0.28 : 0.21, edge);
    if (entry) {
      if (f.rooms.some((r) => r.entry === d.entry)) {
        for (const s of [-1, 1]) {
          at(1.37 * s, 1.01, -0.81, 0.06, 2.02, 0.68, 0x98b7bf, 'glass');
          at(1.37 * s, 1.01, -1.15, 0.077, 2.02, 0.07, ink);
          for (let j = 0; j < 5; j++)
            for (let i = 0; i < 2; i++) {
              const x = s * 1.25,
                z = -0.67 - i * 0.314,
                y = 0.68 + j * 0.201;
              at(x, y, z, 0.177, 0.192, 0.301, chrome);
              at(x - s * 0.092, y + 0.045, z, 0.018, 0.024, 0.218, black);
              at(x - s * 0.092, y - 0.029, z, 0.023, 0.042, 0.14, cream);
            }
        }
      }
      entranceTrim(at, p.block, w, h);
      labels.push({
        text: String(100 + (seed % 730) + p.block.entrances.indexOf(d.entry)),
        u: u + 1.27 * Math.cos(a) + 0.045 * Math.sin(a),
        v: v + 1.27 * Math.sin(a) - 0.045 * Math.cos(a),
        angle: a,
        w: 0.44,
        h: 0.26,
        y: f.y + 1.82,
        bg: '#a5281d',
      });
    } else if (lift) {
      for (const sign of [-1, 1]) at(sign * 0.822, 1.06, 0.126, 0.31, 2.1, 0.055, 0x899093);
      at(0.83, 1.19, 0.17, 0.17, 0.42, 0.05, black);
      at(0.83, 1.22, 0.21, 0.091, 0.092, 0.03, 0xffcb69, 'white');
      labels.push({
        text: fi ? fi + '. PATRO' : 'PŘÍZEMÍ',
        sub: 'VÝTAH',
        u,
        v: v - 0.133,
        y: f.y + Math.min(h + 0.21, f.h - 0.12),
        w: 0.86,
        h: 0.24,
        bg: '#23424b',
      });
    } else if (role === 'vestibule') {
      for (const s of [-1, 1]) {
        for (let i = 0; i < 5; i++)
          for (let j = 0; j < 4; j++) {
            const x = u + s * 1.436,
              y = 0.78 + j * 0.213,
              z = v - 0.44 - i * 0.318;
            add(x, y, z, 0.22, 0.202, 0.308, (i + j) % 3 ? 0xb7b9ac : 0xd9d8ca, true);
            add(x - s * 0.115, y + 0.04, z, 0.018, 0.026, 0.235, black);
            add(x - s * 0.115, y - 0.035, z, 0.022, 0.059, 0.137, cream);
            if (!lobby) add(x - s * 0.12, y - 0.04, z + 0.104, 0.023, 0.032, 0.031, 0x656558);
          }
      }
      at(0, 0.02, 0.56, 1.39, 0.025, 0.86, 0x584c41);
      labels.push({
        text: 'VCHOD',
        sub: 'Zavírejte dveře',
        u,
        v: v - 0.126,
        y: f.y + Math.min(h + 0.19, f.h - 0.11),
        w: 0.75,
        h: 0.23,
      });
    } else {
      const x = u + 0.99 * side;
      labels.push({
        text: d.num ? 'Byt ' + d.num : d.name,
        sub: d.num ? d.name : null,
        u: x,
        v: v - side * 0.104,
        angle: side === 1 ? 0 : pi,
        y: f.y + 1.54,
        w: 0.53,
        h: 0.224,
        bg: '#543727',
      });
      at(side * 0.83, 1.22, 0.102 * side, 0.107, 0.166, 0.056, chrome);
      at(side * 0.83, 1.22, 0.136 * side, 0.06, 0.062, 0.015, black);
      at(0, 0.024, 0.47 * side, 0.94, 0.023, 0.58, 0x724c33);
      if (d.num)
        furnish(
          f.units.find((unit) => unit.door === d),
          add,
        );
      else {
        if (lobby) continue;
        for (let i = 0; i < 3; i++) {
          const y = 0.42 + i * 0.55;
          at(0, y, -2.16 * side, 1.34, 0.075, 0.53, trim);
          at(0.2, y + 0.19, -2.16 * side, 0.52, 0.33, 0.41, i % 2 ? 0xa77148 : 0x9e9679);
        }
        for (const sign of [-1, 1]) at(sign * 0.63, 0.86, -2.16 * side, 0.06, 1.7, 0.53, ink);
      }
    }
  }
  for (const core of p.block.cores) {
    const u = core.stairU;
    // Both adjoining flights are visible from the landing. The cap follows
    // the slope between the noses of the treads instead of floating in steps.
    const run = core.shaft.v1 - 1.28 - front;
    for (const lower of [p.floors[fi - 1], f]) {
      if (!lower?.stair) continue;
      const rise = (lower.stair.y1 - lower.y) / 2;
      for (const side of [-1, 1]) {
        const y = lower.y + rise * (1 + side * 0.5) + rise / (2 * core.steps) + 0.91;
        const rail = box(p, u + side * 0.085, y, front + run / 2, 0.076, 0.064, Math.hypot(run, rise), trim, 0, 'oak');
        rail.pitch = -side * Math.atan2(rise, run);
        items.push(rail);
      }
    }
    labels.push({
      text: fi ? String(fi) : 'P',
      u: u - 0.71,
      v: p.block.back - 0.14,
      y: f.y + Math.min(2.02, f.h - 0.3),
      w: 0.62,
      h: 0.57,
      bg: '#305054',
    });
    if (!fi) {
      // Tenants' notices on the wall beside the lift.
      const x = core.liftU + core.lift.side * 1.85;
      if (f.doors.some((d) => Math.abs(d.u - x) < 1.2) || x < b.u0 + 0.7 || x > b.u1 - 0.7) continue;
      add(x, 1.52, front - 0.117, 1.14, 0.86, 0.06, trim);
      add(x, 1.52, front - 0.157, 1.04, 0.76, 0.03, 0xb28358);
      for (let j = 0; j < 3; j++)
        add(x - 0.31 + j * 0.31, 1.49 + (j % 2) * 0.08, front - 0.18, 0.26, 0.4, 0.018, j === 0 ? 0xffdf8c : cream);
      labels.push({ text: 'OZNÁMENÍ', u: x, v: front - 0.199, y: f.y + 1.82, w: 0.55, h: 0.11 });
    }
  }
  return { items, solid, labels };
}
