import { box } from './panel-view.js';
import { local } from './panel-plan.js';

const ivory = 0xfff3d9, dark = 0x302d2c, brass = 0xc49b54;
const books = [0x9b4537, 0x4c6769, 0xd4b075, 0x49506a, 0xc9bd93, 0x5a7246, 0x984d25];

// Choose the room before crossing the threshold. Only small surface details
// live here. Walkable space and solid furniture never depend on the camera.
export function nearbyFlat(house, position) {
  if (!house.detail || house.m.damaged || house.inTransit || house.ride || !house.fi) return;
  const { u, v } = local(house.p.fr, position.x, position.z);
  let nearest, distance = 2.45;
  for (const unit of house.floor.units) {
    if (u >= unit.u0 && u <= unit.u1 && v >= unit.v0 && v <= unit.v1) return unit;
    const d = unit.door;
    const score = Math.hypot(u - d.u, v - d.v) - (house.read(d).open ? 0.65 : 0);
    if (score < distance) {
      nearest = unit;
      distance = score;
    }
  }
  return nearest;
}

export function homeDetails(house, unit) {
  const { p, floor } = house, items = [];
  const { door, depth, span, variation: k, side } = unit;
  const r = span / 2, oak = [0x9a5837, 0x855837, 0x673e2f, 0xb47c49][k % 4];
  const accent = [0x426369, 0xc47144, 0x456146, 0x865356, 0x806340][k % 5];
  const shade = (x, y, z, w, d) => {
    const b = box(p, door.u + x, floor.y + y, door.v + side * z, w, 0.002, d, 0x281e17, 0, 'contact');
    items.push(b);
  };
  const put = (x, y, z, w, h, d, colour, style, a = 0, pitch = 0) => {
    const b = box(p, door.u + x, floor.y + y, door.v + side * z, w, h, d, colour, a, style);
    b.pitch = pitch;
    items.push(b);
  };
  const pot = (x, y, z, scale) => {
    put(x, y + 0.09 * scale, z, 0.18 * scale, 0.18 * scale, 0.18 * scale, k % 2 ? ivory : 0xa65534, 'round');
    put(x, y + 0.18 * scale, z, 0.15 * scale, 0.018 * scale, 0.15 * scale, 0x352c21, 'round');
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4, angle = 0.22 + 1.14 * i / 13;
      const len = scale * (0.25 + 0.065 * Math.cos(i * 4.1)), rad = len * Math.sin(angle) / 2;
      put(x + Math.sin(a) * rad, y + 0.19 * scale + len * Math.cos(angle) / 2, z - side * Math.cos(a) * rad,
        scale * 0.082, len, scale * 0.032, [0x44662b, 0x719144, 0x304c22][i % 3], 'leaf', a, angle);
    }
  };
  const mug = (x, y, z, colour) => {
    put(x, y + 0.056, z, 0.087, 0.112, 0.087, colour, 'round');
    put(x, y + 0.113, z, 0.072, 0.005, 0.072, 0x43281c, 'round');
    put(x + 0.058, y + 0.062, z, 0.016, 0.057, 0.013, colour);
    for (const t of [0.034, 0.091]) put(x + 0.047, y + t, z, 0.031, 0.013, 0.013, colour);
  };
  // Match window reveals to the actual panes of this floor, including blank
  // bays and the two directions of the facade. Never span a party wall.
  const windows = [];
  for (const piece of house.m.pieces) {
    if (piece.kind !== 'glass' || piece.leaf !== 'ext' || piece.y <= floor.y || piece.y >= floor.y + floor.h) continue;
    const c = local(p.fr, piece.x, piece.z);
    const x = c.u - door.u, beyond = (c.v - door.v) * side - depth;
    if (beyond < -0.02 || beyond > 0.8 || Math.abs(x) > r + piece.hx) continue;
    if (Math.abs(Math.sin(piece.yaw - p.fr.yaw)) > 0.12) continue;
    const left = Math.max(-r + 0.085, x - piece.hx), right = Math.min(r - 0.085, x + piece.hx);
    if (right - left < 0.16) continue;
    const base = piece.y - floor.y - piece.hy, top = base + piece.hy * 2;
    windows.push({ left, right, base, top });
  }
  windows.sort((a, b) => a.left - b.left);
  const wall = (lo, hi, bottom, top) => {
    if (hi - lo > 0.01 && top > bottom)
      put((lo + hi) / 2, (top + bottom) / 2, depth - 0.012, hi - lo, top - bottom, 0.028, 0xf3eddd);
  };
  let at = -r + 0.08;
  for (const { left, right, base, top } of windows) {
    const x = (left + right) / 2, w = right - left;
    wall(at, left, 0, floor.h);
    wall(left, right, 0, base);
    wall(left, right, top, floor.h);
    at = right;
    for (const u of [left, right]) put(u, (top + base) / 2, depth - 0.025, 0.058, top - base, 0.09, ivory);
    put(x, base, depth - 0.05, w + 0.09, 0.044, 0.145, ivory);
    put(x, top, depth - 0.02, w + 0.05, 0.063, 0.073, ivory);
    if (w < 0.64) continue;
    const rail = Math.min(floor.h - 0.09, top + 0.127);
    put(x, rail, depth - 0.094, w + 0.135, 0.032, 0.035, brass);
    for (const sign of [-1, 1]) {
      const length = rail - Math.max(base + 0.035, 1.068);
      if (length <= 0.2) continue;
      for (let i = 0; i < 6; i++) {
        const u = x + sign * (w * 0.5 - i * 0.039);
        put(u, rail - length / 2, depth - 0.105 - (i % 2) * 0.017, 0.051, length, 0.042,
          i % 2 ? 0xe9dac4 : 0xfff7dc, 'fabric');
      }
    }
  }
  if (windows.length) wall(at, r - 0.08, 0, floor.h);
  for (const s of [-1, 1]) {
    put((r - 0.088) * s, 0.073, depth / 2, 0.035, 0.115, depth - 0.18, oak);
    put((r - 0.091) * s, floor.h - 0.051, depth / 2, 0.04, 0.094, depth - 0.17, ivory);
  }
  // Framed landscape on the side wall, above the sofa and clear of windows.
  if (r > 1.75) {
    const mid = depth - 1.14, size = Math.min(1.37, depth * 0.36);
    put(r - 0.1, 1.63, mid, 0.054, 0.85, size, dark);
    put(r - 0.132, 1.63, mid, 0.019, 0.785, size - 0.07, ivory);
    put(r - 0.146, 1.63, mid, 0.016, 0.66, size - 0.19, 0xffffff, k % 2 ? 'print' : 'lake');
  }
  const bw = Math.min(1.54, r - 0.82);
  if (bw > 0.65) shade(-r + 0.23 + bw / 2, 0.021, depth - 1.23, bw + 0.42, 2.34);
  if (r < 1.6) return items;
  pot(0.3, 0.82, depth - 0.199, 1.13);
  const count = Math.max(1, Math.floor((r - 0.94) / 0.59));
  const edge = r - 0.165, start = edge - 0.59 * count;
  shade((edge + start) / 2, 0.021, 0.55, edge - start + 0.36, 0.9);
  // Tiled splashback, continuous kickboard and the strip under the cabinets.
  put((edge + start) / 2, 1.24, 0.162, edge - start, 0.6, 0.075, 0x9e9c92);
  for (let i = 0; i < count * 3; i++) for (let j = 0; j < 3; j++)
    put(edge - 0.59 * (i + 0.5) / 3, 1.04 + j * 0.197, 0.207, 0.19, 0.19, 0.02,
      (i + j + k) % 8 ? 0xe6e1d3 : 0x9eb7af);
  put((edge + start) / 2, 0.081, 0.801, edge - start, 0.105, 0.021, 0x4f4136);
  put((edge + start) / 2, 1.522, 0.467, edge - start - 0.03, 0.022, 0.039, 0xffedc4, 'white');
  put(r - 0.46, 0.968, 0.48, 0.343, 0.009, 0.279, 0x454947);
  if (count > 1) {
    const x = r - 1.05;
    for (let i = 0; i < 4; i++) {
      put(x - 0.19 + i * 0.125, 0.859, 0.819, 0.054, 0.045, 0.054, dark, 'round', 0, Math.PI / 2);
      put(x + (i % 2 - 0.5) * 0.23, 0.972, 0.345 + Math.floor(i / 2) * 0.225,
        0.171, 0.01, 0.171, 0x404042, 'round');
    }
    put(x, 0.503, 0.824, 0.377, 0.271, 0.018, 0x1e2728, 'satin');
    put(x + 0.11, 0.575, 0.859, 0.165, 0.379, 0.035, accent, 'fabric');
    put(x + 0.11, 0.44, 0.88, 0.156, 0.025, 0.012, ivory);
  }
  if (count > 2) {
    const x = r - 1.67;
    put(x, 0.972, 0.51, 0.45, 0.042, 0.32, 0xae784b, 'oak', side * 0.13);
    for (let i = 0; i < 4; i++) put(x - 0.13 + i * 0.085, 1.04, 0.506 + Math.sin(i) * 0.045,
      0.099, 0.095, 0.094, i < 2 ? 0xb53c26 : 0xe7a235, 'leaf');
    for (let j = 0; j < 4; j++) put(x, 2.08 + 0.02 * j, 0.357, 0.24, 0.019, 0.24, ivory, 'round');
  }
  if (count > 3) {
    const x = start + 0.31;
    mug(x + 0.246, 0.95, 0.65, accent);
    put(x, 0.979, 0.48, 0.275, 0.063, 0.275, dark, 'round');
    put(x, 1.128, 0.48, 0.212, 0.254, 0.212, ivory, 'round');
    put(x, 1.259, 0.48, 0.204, 0.021, 0.204, dark, 'round');
    put(x - 0.133, 1.143, 0.48, 0.068, 0.18, 0.035, dark);
    if (count > 4) pot(x + 0.62, 0.947, 0.394, 0.94);
  }
  if (depth > 3.6 && r > 2.1) {
    shade(r - 0.47, 0.021, 1.2, 0.93, 0.95);
    for (const [j, colour] of [0xc64e33, 0x5c8799, 0xeab13f].entries())
      put(r - 0.801, 1.58 - 0.09 * j, 1.08 + 0.102 * j, 0.017, 0.064, 0.072, colour);
    put(r - 0.802, 1.34, 1.078, 0.013, 0.213, 0.16, ivory);
    for (let j = 0; j < 4; j++) put(r - 0.814, 1.405 - 0.029 * j, 1.08, 0.006, 0.005, 0.1, 0x604e40);
    pot(r - 0.47, 1.87, 1.15, 1.13);
  }
  if (r > 2.32 && depth > 3.45) {
    const w = Math.min(2.32, r - 1), x = r - w / 2 - 0.45;
    shade(x, 0.067, depth - 0.79, w + 0.37, 1.3);
    shade(x, 0.067, depth - 1.83, w * 0.6 + 0.2, 0.77);
    put(x, 0.518, depth - 1.83, 0.296, 0.011, 0.213, ivory);
    put(x, 0.532, depth - 1.83, 0.302, 0.017, 0.215, accent);
    put(x - 0.08, 0.545, depth - 1.83, 0.081, 0.012, 0.148, ivory);
    mug(x + 0.25, 0.466, depth - 1.79, ivory);
    if (w > 1.9) pot(x - 0.39, 0.461, depth - 1.88, 0.74);
  }
  if (unit.split) {
    const edge = unit.split - door.u, x = edge - 0.416;
    put(x, 0.264, depth - 0.46, 0.53, 0.485, 0.53, oak, 'oak');
    for (const y of [0.18, 0.387]) {
      put(x, y, depth - 0.732, 0.474, 0.183, 0.03, 0xc3946f);
      put(x, y, depth - 0.76, 0.078, 0.025, 0.027, brass);
    }
    put(x, 0.53, depth - 0.47, 0.22, 0.043, 0.22, brass, 'round');
    put(x, 0.692, depth - 0.47, 0.028, 0.324, 0.028, brass, 'round');
    put(x, 0.86, depth - 0.47, 0.285, 0.224, 0.285, ivory, 'round');
    // Keep shelves well behind the opening into the sleeping area.
    if (r > 3.45 && (!unit.bath || depth > 6.25)) {
      put(edge + 0.23, 0.59, depth * 0.79, 0.296, 0.058, 0.99, oak, 'oak');
      for (let i = 0; i < 11; i++) {
        const h = 0.159 + ((k + i * 3) % 7) * 0.013;
        put(edge + 0.209, 0.619 + h / 2, depth * 0.79 - 0.421 + i * 0.046, 0.169, h, 0.042, books[(i + k) % 7]);
      }
      pot(edge + 0.215, 0.62, depth * 0.79 + 0.316, 0.82);
    }
  }
  return items;
}
