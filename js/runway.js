// Each 4 m panel belongs to the cell under its centre. Paint is cut on the
// very same chords as the asphalt, even where an OSM way or a chunk ends.
import { CHUNK, COLORS, LAYER_Y } from './config.js';
import { roadGradeY, bridgeDeckHeight } from './geo.js';
import { SURF } from './surfaces.js';
import { Color } from 'three';

const tar = new Color(COLORS.road.runway), white = new Color(COLORS.runwayPaint);
const lift = LAYER_Y.marking - LAYER_Y.road;
const mix = (a, b, t) => a + (b - a) * t;
const clamp = t => Math.max(0, Math.min(1, t));

// Stencil strokes for the tall, narrow designators. Units are metres,
// measured from the bottom of the digit in the direction of approach.
const strokes = [
  [0, 1.4, -2.7, 2.7], [1.4, 8.2, -2.7, -1.35], [1.4, 8.2, 1.35, 2.7],
  [8.2, 9.6, -2.7, 2.7], [9.6, 16.6, -2.7, -1.35], [9.6, 16.6, 1.35, 2.7],
  [16.6, 18, -2.7, 2.7],
];
const digits = ['012456', '', '01356', '02356', '2345', '02346', '012346', '', '0123456', '023456'];

function designation(label, paint) {
  for (let i = 0; i < label.length; i++) {
    const x = i ? 4.3 : -4.3;
    const bar = (a, b, l, r, shift = 0) => paint(53 + a, 53 + b, x + l, x + r, shift);
    const digit = Number(label[i]);
    if (digit === 1) {
      bar(0, 18, -.65, .75);
      bar(14, 15.8, -2.5, -1.1, 1.85);
    } else if (digit === 7) {
      bar(16.6, 18, -2.7, 2.7);
      bar(0, 16.6, -2, -.5, 3.2);
    } else {
      for (const k of digits[digit]) bar(...strokes[k]);
      if (digit === 0) {
        bar(8.2, 9.6, -2.7, -1.35);
        bar(8.2, 9.6, 1.35, 2.7);
      }
    }
  }
}

// All lengths here are in the joined strip's frame. Only return paint that
// intersects the panel, so neither the asphalt nor paint needs a decal pass.
export function runwayPaint(a, b, half, strip, rect) {
  const { length, near, far } = strip;
  if (length < 100 || half < 4) return;
  for (const side of [-1, 1]) {
    const e = side * (half - 1.1);
    rect(0, length, e - .42, e + .42);
  }
  const inset = length < 220 ? 34 : 80;
  const count = Math.max(1, Math.round((length - 2 * inset) / 60));
  const period = (length - 2 * inset) / count;
  const dash = Math.min(36, period * .6);
  const mid = inset + period * (Math.floor((a - inset) / period) + .5);
  if (mid > inset && mid < length - inset) rect(mid - dash / 2, mid + dash / 2, -.45, .45);

  for (const end of [false, true]) {
    const lo = end ? length - b : a, hi = end ? length - a : b;
    if (lo > 940 || lo > length / 2) continue;
    const mark = end ? (s, t, l, r, dx = 0) => rect(length - t, length - s, -r - dx, -l - dx, dx) : rect;
    if (lo < 38) {
      const pairs = half >= 30 ? 8 : half >= 22 ? 6 : half >= 15 ? 4 : 2;
      const gap = Math.min(3.6, (half - 2) / (pairs + .5));
      for (let i = 0; i < pairs; i++) for (const side of [-1, 1]) {
        const c = side * (i + 1) * gap;
        mark(6, Math.min(inset - 6, 36), c - gap * .25, c + gap * .25);
      }
    }
    if (hi > 53 && lo < 71 && half >= 10 && length >= 220) designation(end ? far : near, mark);
    if (half < 13 || length < 800) continue;
    const target = length > 2200 ? 300 : 150;
    const offset = Math.min(11.5, half * .6);
    for (const side of [-1, 1]) {
      const c = side * offset;
      if (hi > target && lo < target + 45) mark(target, target + 45, c - 2.8, c + 2.8);
      const zone = Math.floor(hi / 150);
      if (zone < 1 || zone > 6 || zone * 150 === target || zone * 150 + 30 >= length / 2) continue;
      for (let j = 0; j < 4 - Math.ceil(zone / 2); j++) {
        const e = c + side * (j - 1) * 2.5;
        mark(zone * 150, zone * 150 + 23, e - .8, e + .8);
      }
    }
  }
}

export function runwayInto(sink, r, cx, cz, terrain) {
  const strip = r._runway;
  const half = r.w / 2;
  const mark = sink.mark();
  const height = (d, x, z) => LAYER_Y.road + (terrain
    ? r.br ? bridgeDeckHeight(r, d, terrain) : roadGradeY(r, d, terrain) ?? terrain.heightAt(x, z)
    : 0);
  const wear = s => {
    const d = Math.min(s, strip.length - s);
    return clamp((d - 80) / 140) * clamp((820 - d) / 390);
  };
  let walked = 0;
  for (let i = 1; i < r.p.length; i++) {
    const [x, z] = r.p[i - 1], [ex, ez] = r.p[i];
    const len = Math.hypot(ex - x, ez - z);
    if (!len) continue;
    const start = walked;
    walked += len;
    const n = Math.ceil(len / 4);
    const sign = strip.reverse ? -1 : 1;
    const rx = -strip.dz, rz = strip.dx;
    // Intersect this segment with the owner cell before sampling elevations.
    let low = 0, high = 1;
    for (const [v, delta, cell] of [[x, ex - x, cx], [z, ez - z, cz]]) {
      if (!delta) { if (Math.floor(v / CHUNK) !== cell) high = -1; continue; }
      const l = (cell * CHUNK - v) / delta, h = ((cell + 1) * CHUNK - v) / delta;
      low = Math.max(low, Math.min(l, h));
      high = Math.min(high, Math.max(l, h));
    }
    for (let j = Math.floor(low * n); j < Math.ceil(high * n); j++) {
      const m = (j + .5) / n;
      if (Math.floor(mix(x, ex, m) / CHUNK) !== cx || Math.floor(mix(z, ez, m) / CHUNK) !== cz) continue;
      const u = (strip.reverse ? j + 1 : j) / n, v = (strip.reverse ? j : j + 1) / n;
      const x0 = mix(x, ex, u), z0 = mix(z, ez, u), x1 = mix(x, ex, v), z1 = mix(z, ez, v);
      const d0 = start + len * u, d1 = start + len * v;
      const a = strip.offset + sign * d0, b = strip.offset + sign * d1;
      const y0 = height(d0, x0, z0), y1 = height(d1, x1, z1);
      const patch = (s, t, left, right, shift = 0, deck = false) => {
        if (s >= b || t <= a) return;
        const from = Math.max(a, s), to = Math.min(b, t);
        const k = (from - a) / (b - a), l = (to - a) / (b - a);
        const c = deck ? tar : white;
        const ax = mix(x0, x1, k), az = mix(z0, z1, k), ay = mix(y0, y1, k) + (deck ? 0 : lift);
        const bx = mix(x0, x1, l), bz = mix(z0, z1, l), by = mix(y0, y1, l) + (deck ? 0 : lift);
        const da = shift * (from - s) / (t - s), db = shift * (to - s) / (t - s);
        sink.quad(ax + rx*(right+da), ay, az + rz*(right+da), bx + rx*(right+db), by, bz + rz*(right+db),
          bx + rx*(left+db), by, bz + rz*(left+db), ax + rx*(left+da), ay, az + rz*(left+da), c.r, c.g, c.b);
      };
      sink.at(SURF.asphalt);
      patch(a, b, -half, half, 0, true);
      // Negative wear reserves the existing lane UVs for cleared asphalt.
      // X is lateral metres and -Y-1 the strength of touchdown rubber.
      const uv = sink.ln, o = uv.length - 12, va = -1 - wear(a), vb = -1 - wear(b);
      uv[o] = uv[o+2] = uv[o+6] = half;
      uv[o+4] = uv[o+8] = uv[o+10] = -half;
      uv[o+1] = uv[o+7] = uv[o+11] = va;
      uv[o+3] = uv[o+5] = uv[o+9] = vb;
      sink.at(SURF.paint);
      runwayPaint(a, b, half, strip, patch);
    }
  }
  sink.fixFrom(mark);
}
