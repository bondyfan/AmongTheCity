import { at, box, bar } from './propkit.js';

// Slatted steel waste station with separate, colour coded drop slots.
export function station(sink, x, y, z, h, col) {
  function block(u, v, b, w, d, t, c) {
    const [px, pz] = at(x, z, h, u, v);
    box(sink, px, y + b, pz, w, t, d, h, ...col(c), true);
  }
  block(0, 0, 0.01, 1.56, 0.52, 0.085, 0x202428);
  for (let i = -1; i <= 1; i++) {
    const u = i * 0.52;
    block(u, 0, 0.09, 0.496, 0.48, 0.86, 0x414646);
    block(u, 0, 0.95, 0.508, 0.51, 0.055, 0x626461);
    for (const sign of [-1, 1]) {
      block(u, 0.245 * sign, 0.74, 0.36, 0.016, 0.138, 0x11151a);
      block(u, 0.257 * sign, 0.705, 0.39, 0.025, 0.038, [0x548295, 0xcdab57, 0x5d805f][i + 1]);
      for (let j = -3; j <= 3; j++) block(u + j * 0.065, 0.247 * sign, 0.13, 0.047, 0.022, 0.52, 0x565b59);
    }
  }
}

// Park across the hoop, with the frame resting on its rail. Reuse the
// existing furniture sink so spokes and rims vanish at the prop LOD.
export function bicycle(sink, x, y, z, h, col, u, paint) {
  // The mapped footway sits over the stand field at the wheel contacts.
  y += 0.082;
  function tube(a, b, t, c) {
    const [ax, az] = at(x, z, h, u + (a[2] || 0), a[0]);
    const [bx, bz] = at(x, z, h, u + (b[2] || 0), b[0]);
    bar(sink, ax, y + a[1], az, bx, y + b[1], bz, t, ...col(c));
  }
  const front = [0.53, 0.34],
    rear = [-0.53, 0.34],
    seat = [-0.24, 0.84],
    crank = [-0.1, 0.31],
    fork = [0.39, 0.81];
  const tyre = 0x202124,
    steel = 0xa7a7a4;
  for (const hub of [front, rear]) {
    const point = (a, r) => [hub[0] + Math.cos(a) * r, 0.34 + Math.sin(a) * r];
    for (let i = 0; i < 18; i++) {
      const t = Math.PI / 9;
      tube(point(i * t, 0.326), point((i + 1) * t, 0.326), 0.036, tyre);
      tube(point(i * t, 0.301), point((i + 1) * t, 0.301), 0.014, steel);
      if (!(i % 2)) tube(hub, point(i * t, 0.3), 0.005, steel);
    }
  }
  for (const [a, b] of [
    [rear, seat],
    [rear, crank],
    [seat, crank],
    [seat, fork],
    [crank, fork],
    [fork, front],
  ])
    tube(a, b, 0.037, paint);
  tube(seat, [-0.27, 0.96], 0.029, steel);
  tube([-0.36, 0.96], [-0.16, 0.96], 0.068, tyre);
  tube(fork, [0.34, 1.05], 0.032, steel);
  tube([0.34, 1.05, -0.27], [0.34, 1.05, 0.27], 0.026, tyre);
  tube(crank, [0.04, 0.26], 0.03, steel);
}
