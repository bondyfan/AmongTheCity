import { INTERIOR as I } from './config.js';
import { planToWorld } from './interiors.js';

// Split slab edges exactly on shaft boundaries. Even a 15 cm lip on the
// stairs catches the player's head on the way up. Keep the coarse tiles for
// demolition away from openings, and follow the real outline near the edge.
export function* panelSlab(out, p, top, holes, tile, colour, kind, t, push) {
  const { fr } = p,
    a = {},
    exact = !p.holes?.length && p.area / (4 * fr.hu * fr.hv) > 0.986;
  const cell = (x, y, w, d) => {
    if (w < 0.001 || d < 0.001) return;
    const u = x + w / 2,
      v = y + d / 2;
    planToWorld(fr, u, v, a);
    if (!exact && !p._foot(a.x, a.z, Math.hypot(w, d) * 0.5)) {
      if (Math.max(w, d) > 0.48) {
        if (w > d) {
          cell(x, y, w / 2, d);
          cell(x + w / 2, y, w / 2, d);
        } else {
          cell(x, y, w, d / 2);
          cell(x, y + d / 2, w, d / 2);
        }
        return;
      }
      if (!p._foot(a.x, a.z, 0)) return;
    }
    for (const r of holes) {
      if (x >= r.u1 - 0.001 || x + w <= r.u0 + 0.001 || y >= r.v1 - 0.001 || y + d <= r.v0 + 0.001) continue;
      const lo = Math.max(x, r.u0),
        hi = Math.min(x + w, r.u1);
      cell(x, y, lo - x, d);
      cell(hi, y, x + w - hi, d);
      cell(lo, y, hi - lo, r.v0 - y);
      cell(lo, r.v1, hi - lo, y + d - r.v1);
      return;
    }
    push(out, a.x, top - t / 2, a.z, w / 2, t / 2, d / 2, fr.yaw, colour, kind, false, 0.95, 1);
  };
  const n = Math.ceil((fr.hu * 2) / tile),
    m = Math.ceil((fr.hv * 2) / tile);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++)
      cell(-fr.hu + (i * 2 * fr.hu) / n, -fr.hv + (j * 2 * fr.hv) / m, (fr.hu * 2) / n, (fr.hv * 2) / m);
    yield;
  }
}

export function panelStairs(out, p, floor, push) {
  const { fr, block } = p,
    a = {};
  function box(u, v, y, w, h, d, col, kind = 'stair') {
    planToWorld(fr, u, v, a);
    push(out, a.x, y - h / 2, a.z, w / 2, h / 2, d / 2, fr.yaw, col, kind, kind === 'rail', 0.94, 1);
  }
  for (const { stairU: u, steps, shaft: s } of block.cores) {
    const { v0, v1 } = s;
    const end = v1 - 1.28,
      run = end - v0,
      step = run / steps;
    if (floor.stair) {
      const rise = (floor.stair.y1 - floor.y) / (2 * steps),
        mid = floor.y + steps * rise;
      box(u, end + 0.64, mid, 2.88, 0.18, 1.28, 0xbfb9a9);
      for (let i = 0; i < steps; i++) {
        const v = v0 + (i + 0.5) * step;
        // Thin self-supporting treads leave headroom on the flight below.
        for (const side of [-1, 1]) {
          const top = side < 0 ? floor.y + (i + 1) * rise : floor.stair.y1 - i * rise;
          box(u + side * 0.71, v, top, 1.4, rise + 0.016, step, 0xcac5b9);
          if (i % 2 === 0) box(u + side * 0.085, v, top + 0.89, 0.036, 0.91, 0.036, block.ink, 'rail');
        }
      }
    }
    // A continuous centre divider prevents cutting across the two flights.
    box(u, (v0 + end) / 2, floor.y + floor.h + I.slabT, 0.064, floor.h + I.slabT, run, block.paint, 'wall');
    if (!floor.stair) box(u - 0.72, v0, floor.y + 0.98, 1.38, 0.98, 0.08, block.ink, 'rail');
    if (floor === p.floors[0]) box(u + 0.72, v0, floor.y + 0.95, 1.38, 0.95, 0.08, block.ink, 'rail');
  }
}
