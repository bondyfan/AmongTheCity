// The clear walls are real windows, with the same door reveals as the
// permanent landmark. All decoration is relative to the raised hall floor.
import { airportKit } from './airport-kit.js';
import { COUNTERS, FRAME, MAHE_COUNTERS, QUEUE_DIVIDERS, PARTS } from './airport-plan.js';
import { seats } from './airport-concourse.js';

const red = 0xbb192d,
  silver = 0xb9c2c6,
  frame = 0x32424e;
const north = Math.PI;
function entrance(k) {
  k.windowRun(-35.95, -15.6, -22.6, 0, 8.73, 1.65);
  k.windowRun(14.2, 34.6, -22.6, 0, 8.73, 1.65);
  k.windowRun(-15.6, 14.2, -22.6, 3.98, 8.73, 1.65);
  k.windowRun(-35.95, 34.6, 23.2, 0, 8.73, 1.65);
  for (const z of [-25.3, -22.6]) {
    for (const [a, b] of [
      [-15.6, -6.2],
      [-3.8, 3.8],
      [6.2, 14.2],
    ])
      k.windowRun(a, b, z, 0, 2.96, 1.6);
    k.box(-0.7, 3.23, z, 29.8, 0.57, 0.26, frame);
  }
  // Slim projecting white entrance with two separate sets of sliders.
  k.box(-0.7, 4.04, -26.2, 31, 0.49, 2.75, 0xeeeae0);
  k.box(-0.7, 3.69, -27.5, 31, 0.84, 0.19, frame);
  k.box(-0.7, 3.22, -27.5, 31, 0.085, 0.23, red);
  k.light(-0.7, 3.76, -26.65, 29, 0.07, 0.17, 0xffefcf);
  k.sign(
    -0.7,
    3.71,
    -27.62,
    30,
    0.76,
    'LETIŠTĚ PARDUBICE   •   TERMINÁL JANA KAŠPARA',
    '#25333f',
    'white',
    north,
    2048
  );
  for (const u of [-5, 5]) {
    k.sign(
      u,
      2.84,
      -25.5,
      4.4,
      0.64,
      u < 0 ? '↑   Odlet   /   Departure' : '↑   Přílet   /   Arrival',
      '#ae1528',
      'white',
      north
    );
    for (const s of [-1, 1]) {
      k.box(u + s * 1.25, 1.47, -25.42, 0.14, 2.94, 0.25, silver);
      k.box(u + s * 2.35, 1.05, -25.44, 2, 0.095, 0.044, red);
    }
    k.atlas.light(u, 0, -26, 9, 7);
  }
  // Shadowed joints, structural fins and red coping continue round the back.
  for (const z of [-22.8, 23.4]) {
    for (let i = 0; i < 36; i++) k.box(-35.92 + i * 2.01, 9.52, z, 0.044, 1.41, 0.11, frame);
    k.box(-0.68, 8.78, z, 70.64, 0.16, 0.28, red);
    k.box(-0.68, 10.36, z, 70.64, 0.17, 0.28, frame);
  }
  for (const z of [-17, 17])
    for (const u of [-27, -15, -3, 9, 21]) {
      k.box(u, 10.68, z, 8, 0.35, 2.8, frame);
      for (let j = 0; j < 4; j++) k.box(u - 3 + 2 * j, 10.92, z, 1.88, 0.21, 2.62, 0x6a919d);
    }
  // Deep sun shades, alternating panel joints and roof seams on the wings.
  for (const [a, b] of [
    [-90.9, -35.95],
    [34.6, 68.55],
  ]) {
    const mid = (a + b) / 2;
    k.box(mid, 4.75, 20.86, b - a, 0.24, 2.02, frame);
    k.box(mid, 4.8, 21.92, b - a, 0.17, 0.12, red);
    for (let x = a + 1; x < b; x += 2) {
      k.box(x, 2.55, -10.78, 0.06, 5.18, 0.14, frame);
      k.box(x, 5.54, 4.6, 0.085, 0.11, 30.5, 0xa7adb2);
    }
  }
  k.sign(0, 6.9, 23.57, 25, 1.62, 'PARDUBICE    /    PED', '#25333f', 'white', 0, 1536);
  for (const [a, b] of [
    [-90.9, -64.6],
    [-62.2, -35.95],
    [34.6, 41],
    [43, 56.6],
    [58.6, 68.55],
  ])
    k.windowRun(a, b, 19.95, 0.22, 4.52, 1.85);
  for (const [u, label] of [
    [-63.4, 'PŘÍLETY   /   ARRIVALS'],
    [42, 'GATE   1'],
    [57.6, 'GATE   2'],
  ]) {
    const w = u < 0 ? 2.4 : 2;
    k.windowRun(u - w / 2, u + w / 2, 19.95, 2.41, 4.52, 2.5);
    k.box(u, 3.36, 21.5, 6.8, 0.23, 3.55, frame);
    k.sign(u, 3.34, 23.31, 6.8, 0.74, label, '#273842', 'white');
    k.light(u, 3.19, 22, 5.9, 0.09, 0.13, 0xffeed9);
    k.sign(u, 2.92, 19.75, 3.9, 0.64, label, '#273842', '#ffdc56', north);
  }
}

function interior(k) {
  const { hall, west, east } = PARTS;
  for (const p of [hall, west, east]) {
    k.floor(
      (p.u0 + p.u1) / 2,
      (p.v0 + p.v1) / 2,
      p.u1 - p.u0,
      p.v1 - p.v0,
      (c, shade) => {
        if (p === hall) {
          c.fillStyle = '#626970';
          for (const z of [-18, -4, 12.95]) c.fillRect(-36, z, 71, 0.34);
          for (const u of [-7, 7]) c.fillRect(u, -23, 0.28, 19);
          c.fillStyle = '#ad2735';
          c.fillRect(-31.8, 0.43, 31.7, 0.1);
          for (const { u, v } of COUNTERS) shade(u, v, 2.45, 1.75);
          for (const x of [-25, 24]) shade(x, -13, 4, 1.3);
          for (const v of [15.5, 18.5]) for (const x of [-23, -5]) shade(x, v, 10, 1.15);
        } else if (p === east) {
          for (const u of [43, 59]) for (const v of [6, 8, 10, 12]) shade(u, v, 8, 0.92);
        } else shade(-74, 4, 8, 4);
      },
      '#b7babc',
      0.6
    );
  }
  for (const x of [-25, 24]) seats(k, x, -13, 0x667882);
  // Exposed steel lattice, light rails, suspended wayfinding and services.
  for (let i = 0; i < 13; i++) {
    const x = -33.95 + i * 5.6;
    k.box(x, 8.24, -7.8, 0.16, 0.14, 29.4, frame);
    for (let j = 0; j < 10; j++) {
      const z = -22.5 + j * 2.94;
      k.beam([x, j % 2 ? 9.47 : 8.24, z], [x, j % 2 ? 8.24 : 9.47, z + 2.94], 0.1, silver);
    }
    for (const v of [-18, -10, -2, 5]) {
      k.box(x, 8.08, v, 5.58, 0.12, 0.32, frame);
      k.light(x, 7.99, v, 4.9, 0.086, 0.2, 0xfff9e9);
    }
  }
  for (const u of [-18, 18]) {
    for (const x of [u - 4, u + 4]) k.post(x, 6.27, -7, 0.052, 3.6, frame);
    k.box(u, 4.19, -7, 9.6, 1, 0.2, frame);
    k.sign(
      u,
      4.19,
      -7.13,
      9.5,
      0.95,
      u < 0 ? '↑    Odbavení   /   Check-in    1–8' : '↑    Kontrola   /   Security',
      '#15293e',
      '#ffdc56',
      north
    );
  }
  for (const c of COUNTERS) {
    const { u, v, no } = c,
      open = MAHE_COUNTERS.includes(no);
    k.box(u, 2.24, v - 0.51, 1.5, 0.64, 0.12, frame);
    k.post(u, 3.21, v - 0.5, 0.07, 1.4, silver);
    k.box(u + 1.88, 0.17, v, 0.97, 0.34, 1.08, frame);
    for (let j = 0; j < 8; j++) k.box(u + 1.88, 0.36, v - 0.46 + j * 0.13, 0.86, 0.036, 0.03, silver);
    if (open) {
      k.box(u + 1.88, 0.61, v, 0.65, 0.49, 0.5, no === 3 ? 0x398b95 : 0x9d3038);
      k.box(u + 1.88, 0.89, v, 0.27, 0.09, 0.07, frame);
    }
  }
  for (const x of QUEUE_DIVIDERS) {
    for (const v of [-0.38, 1.96]) {
      k.post(x, 0.46, v, 0.059, 0.92, silver);
      k.post(x, 0.03, v, 0.31, 0.06, frame);
    }
    k.box(x, 0.88, 0.79, 0.05, 0.083, 2.34, red);
  }
  k.box(25, 3.54, 6.82, 13.8, 1.1, 0.2, frame);
  k.sign(25, 3.54, 6.68, 13.7, 1.05, '↑   Bezpečnostní kontrola    /    Security', '#192f44', '#ffda64', north);
  for (const u of [-35.8, 34.45]) for (let v = -18; v < -10; v += 2) k.box(u, 3.4, v, 0.16, 6.85, 0.23, frame);
  k.box(-16, 3.93, 4.42, 32, 0.21, 1.84, frame);
  k.light(-16, 3.79, 3.66, 31, 0.07, 0.14, 0xfff0cf);
  for (let u = -33; u < 34; u += 3) k.box(u, 5.14, 6.92, 0.05, 1, 0.13, silver);
  for (const v of [14.2, 20.2]) k.light(-0.6, 4.18, v, 69, 0.15, 0.17, 0xfff0cf);
}

export function pardubiceDetail(parent, fittings, floor) {
  function part(target, name, build) {
    const k = airportKit(target, name);
    k.group.position.set(FRAME.x, floor, FRAME.z);
    k.group.rotation.y = -FRAME.theta;
    build(k);
    k.finish();
    return k;
  }
  const shell = part(parent, 'ped-glazing', entrance);
  const inside = part(fittings, 'ped-hall', interior);
  return {
    update(k) {
      shell.update(k);
      inside.update(k);
    },
    dispose() {
      shell.dispose();
      inside.dispose();
    },
  };
}
