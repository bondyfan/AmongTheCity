// Václav Havel Airport, T1. The roof rolls over the check-in hall
// and projects over the pavement. Pier B remains the aircraft-side exit.
import { PRG } from './airport-halls.js';
import { concourse } from './airport-concourse.js';

const alloy = 0xb2c0c6,
  graphite = 0x293d49;
function architecture(k, hall) {
  const { left: a, right: b, front: z } = PRG;
  const height = (v) => 14.65 + 1.65 * Math.cos(((v + 23) * Math.PI) / 24);
  for (let i = 0; i < 32; i++) {
    const v = -100 + i * 3,
      mid = v + 1.5,
      dy = height(v + 3) - height(v);
    const rot = [-Math.atan2(dy, 3), 0, 0];
    k.box(0, height(mid), mid, 110, 0.48, Math.hypot(3, dy) + 0.05, alloy, rot);
    for (const x of [-54, 54]) k.box(x, height(mid) - 1.5, mid, 0.36, 3.2, 3.13, graphite, rot);
    // Exposed triangular webs below the profiled metal shell.
    for (let x = -54; x <= 54; x += 9) {
      const start = height(v) - 0.28,
        end = height(v + 3) - 0.28;
      hall.beam([x, start - 1.42, v], [x, end - 1.42, v + 3], 0.14, alloy);
      hall.beam([x, start, v], [x, end - 1.42, v + 3], 0.095, alloy);
      k.box(x, height(mid) + 0.21, mid, 0.105, 0.23, 3.12, 0x768c98, rot);
    }
    if (i % 3 === 0) {
      hall.box(0, height(v) - 1.91, v, 108, 0.19, 0.28, graphite);
      for (let x = -49.5; x < 54; x += 9) hall.light(x, height(v) - 2.04, v, 7.8, 0.1, 0.18, 0xf6faff);
    }
  }
  for (const x of PRG.columns) {
    for (const v of [-13, -36, -61, -87]) {
      if (v < -36) hall.post(x, 6.45, v, 0.52, 13, alloy);
      for (const s of [-1, 1]) hall.beam([x, 9.3, v], [x, height(v + s * 3) - 1.55, v + s * 3], 0.24, graphite);
    }
  }
  // Continuous glazed clerestory and recessed entrances in the lower wall.
  k.windowRun(a, b, z, 3.2, 14.95);
  k.box(0, 14.95, z, 108, 0.53, 0.45, graphite);
  let edge = a;
  for (const x of PRG.doors) {
    k.windowRun(edge, x - 2, z, 0, 3.2);
    edge = x + 2;
    k.box(x, 3.47, z + 0.35, 6.5, 0.9, 0.95, 0x173b6d);
    for (const s of [-1, 1]) {
      k.box(x + 2.14 * s, 1.64, z + 0.16, 0.28, 3.28, 0.6, alloy);
      k.box(x + s * 3.2, 1.3, z + 0.27, 2.1, 0.11, 0.08, 0xffcb37);
    }
    k.sign(x, 3.5, z + 0.85, 6.3, 0.77, x === 0 ? '↑   Odlety    Departures' : 'Terminál 1    /    Vstup');
  }
  k.windowRun(edge, b, z, 0, 3.2);
  // A continuous lower canopy on forked columns along the drop-off.
  k.box(14, 5.46, -6.5, 246, 0.48, 11.4, alloy);
  k.box(14, 5.38, -0.74, 246, 0.51, 0.19, graphite);
  k.light(14, 5.13, -0.87, 246, 0.07, 0.095, 0xffedd1);
  for (let x = -102; x < 137; x += 12) {
    k.post(x, 1.5, -8, 0.41, 5.6, alloy);
    for (const s of [-1, 1]) k.beam([x, 3.18, -8], [x + s * 3, 5.22, -8], 0.19, alloy);
    k.box(x, 5.11, -6.5, 0.16, 0.22, 11, graphite);
    k.light(x + 4, 5.18, -6.5, 0.16, 0.075, 8, 0xfff0d7);
    k.atlas.light(x, 0, -6, 16, 10);
  }
  for (let x = -50; x < 54; x += 4) k.box(x, 9.57, z + 0.2, 0.13, 8.2, 0.53, alloy);
  k.box(0, 11.44, z + 0.62, 47, 3.3, 0.48, 0x162e44);
  k.sign(0, 11.44, z + 0.89, 46.6, 3, 'PRAHA   LETIŠTĚ VÁCLAVA HAVLA', '#162e44', 'white', 0, 2048);
  for (const x of [-36, 0, 36]) {
    k.box(x, 6.07, -0.74, 14, 1.56, 0.54, 0x153b77);
    k.sign(x, 6.07, -0.44, 13.95, 1.54, 'TERMINÁL    1', '#143872', 'white', 0, 1024);
    for (const dx of [-5, 5]) k.post(x + dx, 0.55, -9, 0.19, 1.4, graphite);
  }
  // Raised clerestories over the service spine, between the waves.
  for (const v of [-47, -95])
    for (let x = -45; x < 52; x += 18) {
      k.box(x, 13.43, v, 14, 0.82, 4.7, graphite);
      for (let i = -3; i <= 3; i++) k.box(x + 2 * i, 13.94, v, 1.88, 0.27, 4.45, 0x45768b);
    }
  // The mapped door at the end of B, not the rear of T1.
  k.box(129, -2.8, -276, 5.2, 0.32, 9, alloy);
  k.box(128, -5.15, -273.15, 0.16, 4.12, 3.8, graphite);
  k.box(131.5, -3.32, -276, 0.24, 1.08, 8.16, 0x183354);
  k.light(130, -3.02, -276, 0.16, 0.08, 7.8, 0xffefcd);
  for (const [x, v, gate] of [
    [127.35, -168, 'B2'],
    [130.45, -218, 'B4'],
    [128, -270, 'B6'],
  ]) {
    k.box(x, 0.12, v, 0.3, 2.38, 3.21, graphite);
    k.sign(x + 0.18, 0.12, v, 3.11, 2.28, gate, '#132b49', '#ffcf37', Math.PI / 2, 256);
  }
  k.sign(131.7, -3.35, -276, 8, 0.95, 'B6     ↑    Přílety    /    Arrivals', '#183354', '#ffdc5f', Math.PI / 2);
}
export function prgDesk(scene) {
  return concourse(scene, PRG, architecture);
}
