import { white, line } from './kit.js';

const PI = Math.PI;
function goal(k, s, a, g, h, depth, stripes) {
  const { post, beam, cord, anchor, yAt } = k;
  const x = s * a,
    back = x + s * depth,
    roof = x + s * depth * 0.46;
  const net = 0xdad9c9,
    width = h > 2.2 ? 0.12 : 0.09;
  anchor(x, 0);
  const mid = yAt(x, 0);
  const foot = (v) => yAt(back, v) - mid;
  const N = Math.ceil((g * 2) / 0.145),
    M = Math.ceil(h / 0.145);
  for (const v of [-g, g]) {
    const front = yAt(x, v) - mid;
    post(x, v, h, width, white);
    if (stripes) for (let y = 0.22; y < h - 0.1; y += 0.42) beam([x, y, v], [x, y + 0.2, v], width + 0.007, 0xce3732);
    beam([x, h - 0.04, v], [roof, h - 0.04, v], 0.052, white);
    beam([roof, h - 0.04, v], [back, foot(v), v], 0.044, white);
    beam([x, yAt(x, v) - mid, v], [back, foot(v), v], 0.052, white);
    for (let j = 1; j < M; j++) {
      const t = j / M;
      cord(
        [x, h * t + front * (1 - t), v],
        [back + (roof - back) * t, h * t + foot(v) * (1 - t), v],
        [0, 0.016, 0],
        net,
      );
    }
    for (let j = 1; j < 10; j++) {
      const t = j / 10;
      cord([x + s * depth * t, foot(v) * t + front * (1 - t), v], [x + (roof - x) * t, h, v], [0.016, 0, 0], net);
    }
  }
  beam([x, h, -g - width / 2], [x, h, g + width / 2], width, white);
  beam([back, foot(-g), -g], [back, foot(g), g], 0.055, white);
  for (let i = 0; i <= N; i++) {
    const v = g * ((i / N) * 2 - 1);
    cord([back, foot(v), v], [roof, h, v], [0, 0, 0.017], net);
    cord([roof, h, v], [x, h, v], [0, 0, 0.017], net);
  }
  for (let j = 1; j <= M; j++) {
    const t = j / M,
      u = back + (roof - back) * t;
    cord([u, h * t + foot(-g) * (1 - t), -g], [u, h * t + foot(g) * (1 - t), g], [0, 0.017, 0], net);
  }
  for (let j = 1; j < 6; j++) {
    const u = x + ((roof - x) * j) / 6;
    cord([u, h, -g], [u, h, g], [0.017, 0, 0], net);
  }
}

export function football(k, b, kind) {
  const hand = kind === 'handball',
    field = kind === 'field_hockey';
  const small = hand || field || kind === 'futsal' || b.a < 26 || b.d < 14;
  const depth = small ? 0.95 : 1.75,
    a = b.a - depth,
    d = b.d;
  const scale = Math.min(1, a / 45, d / 28);
  const g = field ? 1.83 : small ? Math.min(1.5, d * 0.38) : Math.min(3.66, Math.max(2.4, scale * 4));
  const h = field ? 2.14 : small ? 2 : Math.min(2.44, g * 0.72 + 0.25);
  const w = Math.min(0.18, 0.105 + scale * 0.08);
  const { rect, stroke, arc } = k;
  rect(a, d, w);
  stroke(0, -d, 0, d, w);
  const spot = (x, z) => stroke(x - w, z, x + w, z, 2 * w, line, 0.14);
  if (!hand && !field) {
    arc(0, 0, small ? Math.min(3, a * 0.27) : 9.15 * scale, 0, 2 * PI, w);
    spot(0, 0);
  }
  for (const s of [-1, 1]) {
    const x = s * a;
    goal(k, s, a, g, h, depth, hand || kind === 'futsal');
    if (hand || field || kind === 'futsal') {
      const r = Math.min(field ? 14.63 : 6, a * 0.39, d - g - 0.3);
      stroke(x - s * r, -g, x - s * r, g, w);
      for (const v of [-1, 1]) {
        const angle = s < 0 ? (v === 1 ? 0 : -PI / 2) : v === 1 ? PI / 2 : PI;
        arc(x, v * g, r, angle, angle + PI / 2, w);
      }
      spot(x - s * (r + 0.75), 0);
      if (field) stroke(x * 0.5, -d, x * 0.5, d, w);
      continue;
    }
    const box = (l, t) => {
      const u = x - s * l;
      stroke(u, -t, u, t, w);
      for (const v of [-t, t]) stroke(x, v, u, v, w);
    };
    const r = small ? Math.min(a * 0.35, d * 0.52) : 16.5 * scale;
    box(r, Math.min(d * 0.85, g + r));
    if (!small) {
      box(5.5 * scale, g + 5.5 * scale);
      const half = Math.acos(5.5 / 9.15),
        start = s < 0 ? 0 : PI;
      arc(x - s * 11 * scale, 0, 9.15 * scale, start - half, start + half, w);
    }
    spot(x - (s * r * 2) / 3, 0);
    for (const v of [-1, 1]) {
      const angle = Math.atan2(-v, -s);
      arc(x, v * d, Math.min(1, a * 0.05), angle - PI / 4, angle + PI / 4, w);
      if (!small) {
        k.anchor(x, v * d);
        k.beam([x, -0.1, v * d], [x, 1.55, v * d], 0.04, white);
        k.cord([x, 1.39, v * d], [x + s * 0.4, 1.34, v * d], [0, 0.28, 0], 0xf29826);
      }
    }
  }
}
