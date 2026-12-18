// R22 Beta II, dimensions after Robinson MM fig. 16-2. The cabin is
// widened at the shoulders to keep the two original game seat anchors.
import * as T from 'three';
import { contactShadow, Parts, airframe, lettering, sides } from './parts.js';
import { instruments } from './panels.js';
import { rotorAssembly } from './rotors.js';

const red = 0xd82416,
  trim = 0x851512,
  cream = 0xfff6dc,
  black = 0x161b1f,
  rubber = 0x343b3e,
  steel = 0xa4a8a4,
  alloy = 0x656a6b,
  windowTint = 0x78a6b3;
const half = Math.PI / 2;
const rows = [
  // height, half width, nose, windscreen post, back
  [0.31, 0.44, -1.36, -1.13, -0.06],
  [0.36, 0.604, -1.49, -1.18, 0.08],
  [0.5, 0.675, -1.58, -1.14, 0.17],
  [0.67, 0.677, -1.63, -0.965, 0.185],
  [0.82, 0.697, -1.65, -0.99, 0.19],
  [0.91, 0.7, -1.653, -1.0, 0.19],
  [1.1, 0.708, -1.62, -0.993, 0.19],
  [1.32, 0.706, -1.522, -0.965, 0.18],
  [1.54, 0.694, -1.36, -0.9, 0.17],
  [1.7, 0.67, -1.19, -0.8, 0.15],
  [1.81, 0.626, -1.01, -0.71, 0.13],
  [1.87, 0.55, -0.84, -0.63, 0.11],
  [1.915, 0.39, -0.72, -0.56, 0.075],
  [1.93, 0.01, -0.56, -0.48, 0.01],
];
function front(i, u, inflate = 0) {
  const [y, w, n, p] = rows[i],
    a = u * half;
  return [(w + inflate) * Math.sin(a), y, p + (n - p - inflate) * Math.cos(a)];
}
function side(i, s, u, inflate = 0) {
  const [y, w, , p, b] = rows[i];
  return [(w + inflate) * s, y, p + (b - p) * u];
}
const range = (a, b, f) => Array.from({ length: b - a + 1 }, (_, i) => f(i + a));

function shell(p, glass, simple) {
  const n = simple ? 8 : 28;
  for (const [a, b, c] of [
    [0, 3, red],
    [3, 11, windowTint],
    [11, 13, red],
  ]) {
    const part = c === windowTint ? glass : p;
    part.patch(c, n, b - a, (u, v, j, i) => front(a + i, u * 2 - 1), true);
  }
  for (const s of sides) {
    for (const [a, b, c] of [
      [0, 4, red],
      [4, 5, cream],
      [5, 11, windowTint],
      [11, 13, red],
    ]) {
      const part = c === windowTint ? glass : p;
      part.patch(c, 1, b - a, (u, v, j, i) => side(a + i, s, u), s === 1);
    }
    p.line(
      red,
      0.037,
      range(1, 12, i => front(i, s))
    );
    p.line(
      red,
      0.056,
      range(1, 12, i => side(i, s, 1))
    );
    if (simple) continue;
    for (const u of [0.035, 0.93]) {
      p.line(
        black,
        0.012,
        range(2, 11, i => side(i, s, u, 0.007))
      );
      p.line(
        red,
        0.019,
        range(5, 11, i => side(i, s, u + 0.021))
      );
    }
    for (const i of [2, 5, 11]) {
      p.line(rubber, 0.015, [side(i, s, 0.035, 0.01), side(i, s, 0.93, 0.01)]);
      if (i !== 2) p.line(red, 0.023, [side(i, s, 0), side(i, s, 1)]);
    }
    p.rod(alloy, 0.014, [s * 0.732, 0.93, -0.2], [s * 0.732, 0.93, -0.07]);
    p.box(black, s * 0.723, 0.93, -0.07, 0.037, 0.048, 0.045);
    for (const i of [4, 8]) p.rod(steel, 0.016, front(i, s, 0.018), front(i + 1, s, 0.018));
    p.line(
      black,
      0.009,
      range(6, 9, i => side(i, s, 0.33, 0.007))
    );
    p.line(alloy, 0.011, [side(9, s, 0.04, 0.007), side(9, s, 0.34, 0.007)]);
    p.line(alloy, 0.011, [side(6, s, 0.04, 0.007), side(6, s, 0.34, 0.007)]);
  }
  p.line(
    rubber,
    0.017,
    range(3, 11, i => front(i, 0, 0.008))
  );
  for (const i of [3, 11])
    p.line(
      red,
      0.03,
      range(0, n, j => front(i, (j * 2) / n))
    );
  p.box(black, 0, 0.346, -0.63, 0.93, 0.046, 1.321);
  p.box(rubber, 0, 1.108, 0.098, 1.2, 1.33, 0.07);
  // Fuel tanks flanking the drive, mast fairing and upper cowl.
  for (const s of sides) p.oval(red, 0.33 * s, 1.508, 0.316, 0.329, 0.394, 0.43, simple ? 8 : 24);
  p.rod(red, 0.286, [0, 1.72, 0.035], [0, 2.29, 0.025], 0.118, 16);
  p.rod(steel, 0.055, [0, 2.27, 0.025], [0, 2.65, 0.025]);
  p.rod(red, 0.203, [0, 1.335, 0.365], [0, 1.63, 4.43], 0.059, 16);
  p.rod(cream, 0.072, [0, 1.608, 4.08], [0, 1.617, 4.23], 0.067, 16);
  p.rod(cream, 0.066, [0, 1.623, 4.3], [0, 1.63, 4.41], 0.06, 16);
  // Tail fin and asymmetric horizontal stabilizer.
  const stations = [
    [0.78, 4.54, 4.68],
    [1.6, 4.17, 4.48],
    [2.25, 4.39, 4.58],
    [2.31, 4.44, 4.56],
  ];
  for (const s of sides) {
    p.patch(red, 2, 3, (u, v, j, i) => {
      const [y, a, b] = stations[i];
      return [s * (j === 1 ? 0.047 : 0.007), y, a + (b - a) * u];
    });
  }
  p.box(red, 0.36, 1.62, 4.24, 0.98, 0.043, 0.316, 0, 0.085);
  p.box(cream, 0.85, 1.62, 4.19, 0.043, 0.184, 0.302, -0.23);
  p.line(alloy, 0.015, [
    [0, 0.78, 4.59],
    [0, 0.58, 4.77],
    [0, 0.61, 4.88],
  ]);
  p.rod(alloy, 0.049, [0.06, 1.65, 4.41], [-0.177, 1.65, 4.41]);
  for (const s of sides) {
    const x = s * 0.86;
    p.line(
      rubber,
      0.044,
      [
        [x, 0.046, 1],
        [x, 0.046, -1.22],
        [x, 0.073, -1.38],
        [x, 0.158, -1.53],
        [x, 0.213, -1.57],
      ],
      10
    );
    for (const z of [-0.97, 0.58]) {
      p.line(alloy, 0.034, [
        [x, 0.055, z],
        [x * 0.87, 0.263, z],
        [s * 0.42, 0.462, z],
        [0, 0.47, z],
      ]);
      if (!simple) p.box(black, x, 0.075, z, 0.1, 0.085, 0.136);
    }
  }
}

function cabin(p) {
  for (const s of sides) {
    const x = s * 0.403;
    p.box(black, x, 0.56, -0.32, 0.428, 0.21, 0.53);
    p.oval(0x968473, x, 0.657, -0.38, 0.26, 0.078, 0.31, 18);
    p.box(0x665a54, x, 1.02, -0.087, 0.457, 0.732, 0.103, 0.105);
    p.oval(0x968473, x, 1.055, -0.121, 0.218, 0.36, 0.065, 16);
    for (const j of sides) {
      p.line(black, 0.018, [
        [x + j * 0.126, 1.37, -0.108],
        [x + j * 0.118, 1.29, -0.18],
        [x + j * 0.21, 0.727, -0.27],
      ]);
      p.rod(steel, 0.015, [x + j * 0.092, 0.416, -1.16], [x + j * 0.092, 0.62, -1.24]);
      p.box(black, x + j * 0.092, 0.62, -1.24, 0.128, 0.03, 0.044);
    }
    p.line(black, 0.021, [
      [x, 0.94, -0.77],
      [x, 0.94, -0.68],
      [x, 1.041, -0.686],
    ]);
    p.box(red, x, 1.038, -0.693, 0.031, 0.023, 0.04);
    p.rod(black, 0.023, [x - 0.195, 0.66, -0.403], [x - 0.195, 0.827, -0.756]);
  }
  p.rod(alloy, 0.021, [0, 0.423, -0.81], [0, 0.96, -0.77]);
  p.rod(black, 0.023, [-0.404, 0.94, -0.77], [0.404, 0.94, -0.77]);
  p.box(black, 0, 0.796, -1.235, 0.399, 0.67, 0.202, -0.16);
  p.box(rubber, 0, 1.132, -1.287, 0.42, 0.043, 0.297, -0.16);
  p.oval(black, 0, 1.201, -1.28, 0.071, 0.071, 0.066);
}

function powerplant(p) {
  for (const s of sides) {
    const x = s * 0.49;
    p.line(steel, 0.022, [
      [x, 0.446, 0.09],
      [x * 0.62, 1.35, 0.49],
      [x * 0.75, 0.47, 0.81],
      [x, 0.446, 0.09],
      [x * 0.35, 1.33, 0.805],
    ]);
    p.rod(rubber, 0.036, [x * 0.86, 0.462, 0.585], [0, 1.42, 1.02]);
    for (const z of [0.323, 0.627]) {
      p.rod(black, 0.139, [0, 0.865, z], [x, 0.865, z]);
      for (let j = 0; j < 7; j++) {
        const a = s * (0.25 + j * 0.035);
        p.rod(alloy, 0.146, [a, 0.865, z], [a + s * 0.016, 0.865, z], 0.146, 12);
      }
      p.box(steel, x, 0.864, z, 0.061, 0.215, 0.21, 0.17);
      p.line(0x826957, 0.032, [
        [x, 0.84, z],
        [x, 0.668, z],
        [x * 0.6, 0.563, 0.845],
      ]);
    }
    p.rod(0x847970, 0.054, [0.164 * s, 0.533, 0.84], [0.28 * s, 0.469, 1.12]);
    p.rod(black, 0.041, [0.28 * s, 0.469, 1.12], [0.281 * s, 0.468, 1.124]);
    p.rod(steel, 0.012, [s * 0.177, 2.09, 0.03], [s * 0.109, 2.465, 0.025]);
    for (let j = 0; j < 4; j++) p.box(rubber, s * 0.465, 1.153 + j * 0.043, 0.32, 0.014, 0.017, 0.24);
  }
  p.box(alloy, 0, 0.795, 0.43, 0.472, 0.452, 0.75);
  p.rod(black, 0.247, [0, 0.865, 0.75], [0, 0.865, 0.953], 0.224, 20);
  for (let j = 0; j < 12; j++) p.box(steel, 0, 0.865, 0.961, 0.406, 0.012, 0.014, 0, 0, (j * Math.PI) / 12);
  p.rod(alloy, 0.093, [0, 0.865, 0.941], [0, 0.865, 0.997]);
  p.rod(black, 0.16, [0, 2.395, 0.025], [0, 2.445, 0.025], 0.16, 18);
  p.rod(steel, 0.124, [0, 2.44, 0.025], [0, 2.46, 0.025], 0.124, 18);
  p.rod(black, 0.012, [0, 0.449, -0.085], [0, 0.26, 0.09]);
  for (let i = 3; i <= 5; i++) {
    const z = 0.5 + i * 0.62,
      y = 1.335 + (z - 0.365) * 0.0725,
      r = 0.205 - (z - 0.365) * 0.0354;
    p.rod(trim, r, [0, y, z], [0, y + 0.001, z + 0.016], r, 16);
  }
}

let template;
function build() {
  const p = new Parts(),
    g = new Parts(),
    far = new Parts(),
    close = new T.Group();
  shell(p, g, false);
  cabin(p);
  powerplant(p);
  shell(far, far, true);
  const silhouette = new T.Group();
  const stopped = new Parts()
    .rod(rubber, 0.029, [-3.84, 2.63, 0], [3.84, 2.63, 0], 0.029, 4)
    .mesh('Parked rotor', 'distant');
  far.box(alloy, 0, 0.85, 0.53, 0.76, 0.55, 0.72);
  for (const s of sides) {
    lettering(close, 'OK-ATC', '#fff6db', 0.812, 0.17, 0.191, 1.409, 1.427, s);
    lettering(close, 'R22', '#fff6db', 0.312, 0.113, 0.687, 0.713, -0.303, s);
  }
  p.rod(alloy, 0.097, [0, 0.536, -1.582], [0, 0.541, -1.631]);
  p.rod(cream, 0.079, [0, 0.541, -1.63], [0, 0.541, -1.634]);
  const panel = instruments(false);
  panel.position.set(0, 0.866, -1.143);
  panel.rotation.x = -0.16;
  for (const [name, y, color] of [
    ['Rotor RPM', 435, 0xffac20],
    ['Knots', 200, 0xffffff],
  ]) {
    const hand = new Parts().box(color, 0, 0.019, 0, 0.0036, 0.05, 0.002).mesh(name, 'glow');
    hand.position.set(-0.1166, 0.245 - (y * 0.37) / 768, 0.003);
    panel.add(hand);
  }
  close.add(p.mesh('R22 airframe'), g.mesh('Curved glazing', 'glass'), panel);
  close.add(contactShadow(sides.map(s => [s * 0.86, 0.001, -0.15, 0.185, 1.66])));
  const beacon = new Parts().oval(0xff3515, 0, 2.32, 4.51, 0.045, 0.04, 0.047).mesh('Beacon', 'glow');
  silhouette.add(far.mesh('R22 silhouette', 'distant'), stopped);
  return { close, beacon, far: silhouette };
}

export function makeHeliMesh() {
  template ??= build();
  const close = template.close.clone(),
    far = template.far.clone();
  const model = airframe('Robinson R22 Beta II', close, far);
  const main = rotorAssembly(false),
    tail = rotorAssembly(true);
  main.axle.position.set(0, 2.63, 0.025);
  tail.axle.position.set(-0.18, 1.65, 4.41);
  const rpm = close.getObjectByName('Rotor RPM'),
    speed = close.getObjectByName('Knots');
  const beacon = template.beacon.clone();
  close.add(main.axle, tail.axle, beacon);
  const shade = close.getObjectByName('Contact shadow');
  const stopped = far.getObjectByName('Parked rotor');
  let t = 0;
  return {
    ...model,
    rotor: main.axle,
    tail: tail.axle,
    blades: main.blades,
    disc: main.disc,
    spin(dt, k, v) {
      shade.visible = !!v && !v.airborne;
      rpm.rotation.z = -5.32 * k;
      speed.rotation.z = v ? -Math.min(5.96, Math.hypot(v.vx, v.vz) * 0.102) : 0;
      main.spin(dt, k);
      tail.spin(dt, k);
      stopped.visible = k < 0.25;
      t = (t + dt) % 1.3;
      beacon.visible = k > 0 && t < 0.14;
    },
    release() {
      for (const r of [main, tail]) {
        r.blades.material.dispose();
        r.disc.material.dispose();
      }
    },
  };
}
