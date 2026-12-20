import { steel, dark, white } from './kit.js';

const wood = 0xb37945,
  light = 0xe1aa67,
  red = 0xe54627,
  yellow = 0xffbe24,
  blue = 0x187cac,
  jade = 0x10a08c;

function tower(k, colour, accent) {
  const { post, box, beam } = k;
  for (const u of [-1.57, -0.39])
    for (const v of [-0.61, 0.61]) {
      post(u, v, 2.88, 0.113, wood);
      box(u, 0.16, v, 0.127, 0.34, 0.127, steel);
      box(u, 2.64, v, 0.15, 0.23, 0.15, accent);
    }
  for (let i = 0; i < 8; i++) box(-1.54 + i * 0.16, 1.34, 0, 0.15, 0.12, 1.32, i % 2 ? wood : light);
  for (const s of [-1, 1]) {
    const v = s * 0.61;
    for (let i = 0; i < 6; i++) box(-1.43 + i * 0.18, 1.79, v, 0.159, 0.71, 0.068, i % 2 ? colour : accent);
    box(-0.98, 2.17, v, 1.24, 0.095, 0.105, light);
    // Pitched canopy, fascia and ridge cap.
    beam([-0.98, 3.38, 0], [-0.98, 2.87, s * 0.88], 1.8, colour, 0.094);
    beam([-1.91, 2.85, s * 0.88], [-0.06, 2.85, s * 0.88], 0.085, accent, 0.13);
    for (const u of [-1.89, -0.07]) beam([u, 3.4, 0], [u, 2.87, s * 0.89], 0.083, accent);
    // Angled ladder and grab rails.
    beam([-2.47, -0.15, v * 0.78], [-1.56, 1.42, v * 0.78], 0.092, wood);
    beam([-2.46, 0.44, v * 0.78], [-1.55, 2.02, v * 0.78], 0.059, accent);
    beam([-2.46, 0, v * 0.78], [-2.46, 0.44, v * 0.78], 0.059, accent);
    beam([-0.41, 2.13, v], [-0.16, 1.58, v * 0.69], 0.065, accent);
  }
  box(-0.98, 3.4, 0, 1.9, 0.1, 0.1, accent);
  for (let j = 0; j < 5; j++) box(-2.27 + j * 0.156, 0.19 + j * 0.265, 0, 0.17, 0.08, 0.91, light);
  // A rounded slide, high side lips tapering into a flat runout.
  const path = [
    [-0.39, 1.39],
    [-0.1, 1.39],
    [0.23, 1.3],
    [1.89, 0.34],
    [2.25, 0.214],
    [2.86, 0.18],
  ];
  for (let i = 1; i < path.length; i++) {
    const [u, h] = path[i - 1],
      [x, y] = path[i];
    beam([u, h, 0], [x, y, 0], 0.79, 0xc0dae4, 0.08);
    for (const v of [-0.405, 0.405]) beam([u, h + 0.087, v], [x, y + 0.087, v], 0.092, colour, i === 5 ? 0.15 : 0.236);
  }
  for (const v of [-0.31, 0.31]) post(2.42, v, 0.19, 0.085, steel);
  k.solid(-2.14, 0, 0.48, 1.27);
  k.solid(-1, 0, 0.64, 1.4);
  for (const u of [-0.21, 0.53, 1.24, 1.91, 2.55]) k.solid(u, 0, 0.41, 1.45 - 0.48 * u);
}

function swings(k, colour, accent) {
  for (const u of [-1.65, 1.65]) {
    for (const v of [-1.17, 1.17]) {
      k.beam([u, -0.18, v], [u, 2.47, 0], 0.14, wood);
      k.beam([u, -0.2, v], [u, 0.25, v * 0.84], 0.156, steel);
      k.solid(u, v, 0.11, 1.2);
    }
    k.box(u, 1.54, 0, 0.1, 0.1, 0.9, colour);
    k.box(u, 2.41, 0, 0.33, 0.31, 0.33, colour);
  }
  k.box(0, 2.47, 0, 3.88, 0.16, 0.17, accent);
  for (const u of [-0.79, 0.79]) {
    for (const s of [-1, 1]) {
      k.box(u + s * 0.39, 2.39, 0, 0.092, 0.17, 0.2, steel);
      k.beam([u + s * 0.27, 0.49, 0], [u + s * 0.39, 2.35, 0], 0.027, steel);
      for (const v of [-0.12, 0.12]) k.beam([u + s * 0.27, 0.49, v], [u + s * 0.3, 0.85, 0], 0.028, dark);
    }
    k.box(u, 0.47, 0, 0.61, 0.087, 0.29, dark);
    k.box(u, 0.52, 0, 0.62, 0.03, 0.3, colour);
  }
}
function sandpit(k) {
  k.box(0, 0.034, 0, 2.68, 0.22, 2.23, 0xe8c384);
  for (const s of [-1, 1]) {
    k.box(0, 0.04, s * 1.14, 2.84, 0.39, 0.165, wood);
    k.box(s * 1.36, 0.04, 0, 0.17, 0.39, 2.22, light);
    k.solid(0, s * 1.14, 0.13, 0.24);
    for (const v of [-1, 1]) k.box(s * 1.26, 0.251, v * 1.04, 0.47, 0.064, 0.47, s === v ? red : blue);
  }
  k.box(0.63, 0.26, 0.4, 0.23, 0.22, 0.23, red);
  k.box(0.63, 0.38, 0.4, 0.27, 0.039, 0.27, yellow);
}
function rider(k, colour) {
  k.post(0, 0, 0.47, 0.098, dark);
  for (let i = 0; i < 4; i++) k.box(0, 0.08 + i * 0.092, 0, 0.19, 0.05, 0.19, red);
  k.box(0, 0.49, 0, 0.57, 0.12, 0.27, dark);
  for (const v of [-0.158, 0.158]) {
    k.beam([-0.34, 0.51, v], [0.29, 0.49, v], 0.049, colour, 0.27);
    k.beam([0.19, 0.46, v], [0.36, 0.86, v], 0.049, colour, 0.21);
    k.box(0.435, 0.84, v, 0.34, 0.15, 0.049, colour);
    k.box(0.4, 0.86, v, 0.08, 0.08, 0.059, white);
    k.box(0.41, 0.86, v, 0.045, 0.045, 0.067, dark);
  }
  k.beam([0.25, 0.24, 0], [0.18, 0.5, 0], 0.06, steel);
  for (const y of [0.24, 0.76]) k.box(0.25, y, 0, 0.055, 0.055, 0.65, steel);
}

export function playground(k, b) {
  const palettes = [
    [blue, yellow],
    [red, yellow],
    [jade, 0xff842d],
    [0x754eb2, 0x82c946],
  ];
  const [colour, accent] = palettes[Math.abs(Math.round(b.x * 7 + b.z)) % palettes.length];
  for (const { kind, u, v, a, d } of b.pieces) {
    // Don't bridge a scarp with a rigid toy.
    const y = k.yAt(u, v);
    if ([-a, a].some((i) => [-d, d].some((j) => Math.abs(k.yAt(u + i, v + j) - y) > 0.29))) continue;
    k.anchor(u, v);
    const move = ([x, h, z]) => [x + u, h, z + v];
    const kit = {
      box: (x, h, z, ...rest) => k.box(u + x, h, v + z, ...rest),
      post: (x, z, ...rest) => k.post(u + x, v + z, ...rest),
      solid: (x, z, ...rest) => k.solid(u + x, v + z, ...rest),
      beam: (p, q, ...rest) => k.beam(move(p), move(q), ...rest),
    };
    if (kind === 'slide') tower(kit, colour, accent);
    if (kind === 'swing') {
      // Worn rubber mats below the two seats, clear of the legs.
      for (const x of [-0.79, 0.79]) k.stroke(u + x, v - 1.05, u + x, v + 1.05, 1.12, 0x514c46, 0.112);
      swings(kit, colour, accent);
    }
    if (kind === 'sand') sandpit(kit);
    if (kind === 'rider') rider(kit, accent);
  }
}
