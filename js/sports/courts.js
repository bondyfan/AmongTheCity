import { white, steel, dark } from './kit.js';

function net(k, d, h, bottom, beach) {
  const N = Math.ceil((d * 2) / 0.16);
  k.anchor(0, 0);
  for (const s of [-1, 1]) {
    const v = s * d;
    k.anchor(0, v);
    k.post(0, v, h + 0.04, 0.083, steel);
    if (beach) k.box(0, 0.82, v, 0.19, 1.77, 0.19, 0xf59325);
  }
  k.anchor(0, 0);
  const mid = k.yAt(0, 0);
  const edge = (v) => k.yAt(0, v) - mid;
  const left = edge(-d),
    right = edge(d);
  const slope = (v) => left + (right - left) * (0.5 + v / (2 * d));
  for (let i = 1; i < N; i++) {
    const v = d * ((2 * i) / N - 1),
      y = slope(v);
    k.cord([0, bottom + y, v], [0, h + y, v], [0, 0, 0.022], dark);
  }
  for (let y = bottom; y < h; y += 0.125) k.cord([0, y + left, -d], [0, y + right, d], [0, 0.023, 0], dark);
  k.beam([0, h + left, -d], [0, h + right, d], 0.037, white, 0.078);
}

function hoop(k, x, s) {
  const red = 0xe4491b;
  k.anchor(x, 0);
  k.post(x, 0, 3.54, 0.15, steel);
  k.box(x, 0.94, 0, 0.29, 1.98, 0.29, 0x235085);
  k.beam([x, 2.4, 0], [x - s * 1.36, 3.36, 0], 0.118, steel);
  k.box(x - s * 0.69, 3.48, 0, 1.38, 0.13, 0.115, steel);
  const p = x - s * 1.35;
  k.box(p, 3.45, 0, 0.083, 1.06, 1.8, white);
  for (const v of [-1, 1]) {
    k.box(p - s * 0.05, 3.285, v * 0.29, 0.027, 0.47, 0.045, red);
    k.box(p - s * 0.05, 3.285 + v * 0.214, 0, 0.027, 0.044, 0.6, red);
  }
  k.box(p - s * 0.135, 3.05, 0, 0.21, 0.057, 0.16, red);
  const ring = (i, h, r) => [p - s * 0.42 + r * Math.cos((i * Math.PI) / 7), h, r * Math.sin((i * Math.PI) / 7)];
  for (let i = 0; i < 14; i++) {
    k.beam(ring(i, 3.05, 0.23), ring(i + 1, 3.05, 0.23), 0.034, red);
    k.cord(ring(i, 3.05, 0.23), ring(i + 2, 2.62, 0.147), [0.019, 0, 0.019], white);
    k.cord(ring(i, 3.05, 0.23), ring(i - 2, 2.62, 0.147), [-0.019, 0, 0.019], white);
  }
}

function basketball(k, b) {
  const a = Math.min(14, b.a - 0.66),
    d = Math.min(7.5, b.d),
    pi = Math.PI;
  const scale = Math.min(1, d / 7.5, a / 14);
  const w = 0.092;
  k.rect(a, d, w);
  k.stroke(0, -d, 0, d, w);
  k.arc(0, 0, 1.8 * scale, 0, 2 * pi, w);
  for (const s of [-1, 1]) {
    const x = s * a,
      free = s * (a - 5.8 * scale),
      g = 2.45 * scale;
    hoop(k, x + s * 0.54, s);
    k.stroke(free, -g, free, g, w);
    k.arc(free, 0, 1.8 * scale, 0, 2 * pi, w);
    const mid = s > 0 ? pi : 0;
    for (const v of [-1, 1]) {
      k.stroke(x, v * g, free, v * g, w);
      k.stroke(x, v * 6.75 * scale, x - s * 1.23, v * 6.75 * scale, w);
    }
    k.arc(x - s * 1.23, 0, 6.75 * scale, mid - pi / 2, mid + pi / 2, w);
  }
}

export function court(k, b, kind) {
  if (kind === 'basketball') return basketball(k, b);
  if (kind === 'table_tennis') {
    k.anchor(0, 0);
    k.box(0, 0.73, 0, 2.74, 0.07, 1.525, 0x29648c);
    k.box(0, 0.842, 0, 0.032, 0.15, 1.585, white);
    for (const s of [-1, 1]) k.box(s * 0.85, 0.31, 0, 0.18, 0.84, 1.1, steel);
    k.solid(0, 0, 0.75, 0.9);
    return;
  }
  const tennis = kind === 'tennis',
    bad = kind === 'badminton',
    beach = kind === 'beachvolleyball';
  const a = Math.min(b.a, tennis ? 11.885 : bad ? 6.7 : beach ? 8 : 9);
  const d = Math.min(b.d, tennis ? 5.485 : bad ? 3.05 : beach ? 4 : 4.5);
  const w = beach ? 0.105 : 0.087,
    c = beach ? 0x1d63bb : white;
  k.rect(a, d, w, c);
  if (tennis || bad) {
    const box = d * (tennis ? 0.75 : 0.85),
      line = a * (tennis ? 0.538 : 0.296);
    for (const s of [-1, 1]) {
      k.stroke(-a, s * box, a, s * box, w);
      k.stroke(s * line, -box, s * line, box, w);
      if (bad) k.stroke(s * a * 0.884, -d, s * a * 0.884, d, w);
      else k.stroke(s * a, 0, s * (a - 0.23), 0, w);
    }
    if (tennis) k.stroke(-line, 0, line, 0, w);
    else for (const s of [-1, 1]) k.stroke(s * line, 0, s * a, 0, w);
  } else if (!beach) {
    for (const s of [-1, 0, 1]) k.stroke((s * a) / 3, -d, (s * a) / 3, d, w);
  }
  net(k, Math.min(d + 0.86, b.d), tennis ? 1.02 : bad ? 1.55 : 2.38, tennis ? 0.04 : bad ? 0.8 : 1.4, beach);
}
