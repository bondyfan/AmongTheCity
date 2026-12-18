// Saab JAS 39C. Longitudinal stations in metres, origin on the engine
// centreline. Reference dimensions include the pitot and the tip rails.
import * as T from 'three';
import { Parts, airframe, lettering, sides, tau } from './parts.js';
import { instruments, showFlightData, hideFlightData } from './panels.js';
import { undercarriage, exhaust, nozzle } from './systems.js';

const top = 0x8c979f,
  bottom = 0xb9c3ca,
  edge = 0x71808b,
  seam = 0x59666e,
  rim = 0x42484a,
  dark = 0x171d20,
  metal = 0x777976,
  glass = 0x658893;
const profile = [
  // z, beam radius, bottom, crown
  [-7.05, 0.021, -0.08, -0.035],
  [-6.85, 0.125, -0.163, 0.09],
  [-6.47, 0.257, -0.265, 0.23],
  [-5.98, 0.379, -0.34, 0.353],
  [-5.46, 0.454, -0.41, 0.436],
  [-5.17, 0.48, -0.446, 0.464],
  [-4.84, 0.517, -0.476, 0.5],
  [-4.47, 0.535, -0.504, 0.525],
  [-4.05, 0.55, -0.532, 0.55],
  [-3.45, 0.565, -0.559, 0.56],
  [-2.8, 0.576, -0.567, 0.59],
  [-2.45, 0.592, -0.579, 0.644],
  [-2, 0.624, -0.59, 0.738],
  [-1.3, 0.715, -0.607, 0.779],
  [-0.65, 0.805, -0.626, 0.779],
  [0.32, 0.87, -0.659, 0.744],
  [1.23, 0.84, -0.69, 0.693],
  [2.65, 0.788, -0.71, 0.66],
  [3.8, 0.742, -0.686, 0.65],
  [4.66, 0.714, -0.668, 0.64],
  [5.28, 0.687, -0.646, 0.62],
  [5.87, 0.612, -0.598, 0.593],
];
const fv = (row, a, d = 0) => {
  const [z, w, b, t] = row;
  return [(w + d) * Math.sin(a), (b + t) / 2 + ((t - b) / 2 + d) * Math.cos(a), z];
};
function hull(p, simple) {
  p.rod(metal, 0.009, [0, -0.061, -7.4], [0, -0.056, -7.01], 0.024);
  for (const s of sides) {
    for (const [a, b, color, start, end] of [
      [0, 5, 0xa4a8a6, 0, Math.PI],
      [5, 7, top, 0, 1.43],
      [7, 11, top, simple ? 0 : 0.91, 1.43],
      [11, 21, top, 0, 1.43],
      [5, 21, bottom, 1.43, Math.PI],
    ]) {
      p.patch(color, simple ? 5 : 15, b - a, (u, v, i, j) => fv(profile[a + j], s * (start + u * (end - start))));
    }
    // D-section intake ducts. The inlet lip rolls inward around a recessed,
    // tapering dark throat, separated from the fuselage by the splitter.
    const duct = [
      [-2.53, 0.825, 0.246, 0.431],
      [-2.34, 0.84, 0.269, 0.46],
      [-1.87, 0.85, 0.289, 0.456],
      [-1, 0.83, 0.31, 0.454],
      [0.35, 0.72, 0.344, 0.431],
      [1.52, 0.535, 0.38, 0.375],
      [3.3, 0.405, 0.302, 0.285],
    ];
    function lip(i, u, k = 1) {
      const [z, x, w, h] = duct[i],
        a = u * tau;
      return [
        s * (x + w * Math.max(-0.91, Math.sin(a)) * k),
        -0.165 + h * Math.cos(a) * k,
        z - 0.112 * Math.cos(a),
      ];
    }
    p.patch(bottom, simple ? 10 : 28, 6, (u, v, i, j) => lip(j, u));
    p.patch(dark, 24, 1, (u, v) => {
      const a = lip(0, u, 1 - 0.34 * v);
      a[2] += 0.49 * v;
      return a;
    });
    p.patch(edge, 24, 1, (u, v) => lip(0, u, 1.02 - 0.14 * v));
    p.patch(0x080c10, 24, 1, (u, v) => {
      const a = lip(0, u, v * 0.82);
      a[2] += 0.414;
      return a;
    });
    p.box(edge, s * 0.583, -0.147, -2.416, 0.037, 0.829, 0.6, 0.22);
    if (simple) continue;
    for (const j of [5, 7, 11, 14, 16, 18, 20]) {
      p.line(
        j === 5 ? rim : edge,
        j === 5 ? 0.012 : 0.006,
        Array.from({ length: 21 }, (_, i) => fv(profile[j], (s * i * Math.PI) / 20, 0.003))
      );
    }
    for (let i = 0; i < 6; i++) p.box(seam, s * 1.117, 0.02, -1.89 + i * 0.067, 0.024, 0.173, 0.027, -0.22);
    p.line(
      edge,
      0.008,
      profile.slice(5, 12).map(row => fv(row, s * 1.43, 0.004))
    );
    p.rod(edge, 0.046, [s * 0.348, 0.171, -5.27], [s * 0.38, 0.126, -5.57], 0.016);
    p.rod(blackPitot, 0.014, [s * 0.38, 0.126, -5.57], [s * 0.385, 0.11, -5.71], 0.005);
    // Rear equipment fairings above the jet pipe.
    p.rod(edge, 0.137, [s * 0.493, 0.257, 3.98], [s * 0.59, 0.18, 5.84], 0.088);
    p.box(rim, s * 0.61, 0.18, 5.83, 0.166, 0.14, 0.088);
    p.box(top, s * 0.334, 0.517, -1.16, 0.155, 0.245, 2.38, 0.086);
  }
  p.rod(top, 0.282, [0, 0.586, -1.93], [0, 0.633, 2.54], 0.161);
  p.box(edge, 0, 0.874, 0.318, 0.041, 0.33, 0.213, -0.4);
  for (const s of sides) p.box(rim, s * 0.788, -0.563, 1.31, 0.45, 0.042, 0.974);
  p.box(dark, 0, -0.536, -3.76, 0.385, 0.055, 0.937);
}
const blackPitot = 0x41464a;
const hood = [
  [-4.83, 0.098, 0.47, 0.525],
  [-4.62, 0.36, 0.404, 0.728],
  [-4.27, 0.439, 0.376, 1.046],
  [-4.113, 0.461, 0.363, 1.16],
  [-3.889, 0.477, 0.351, 1.272],
  [-3.61, 0.491, 0.35, 1.335],
  [-3.309, 0.491, 0.35, 1.354],
  [-2.945, 0.483, 0.357, 1.301],
  [-2.585, 0.467, 0.38, 1.17],
  [-2.235, 0.443, 0.401, 0.979],
  [-1.878, 0.386, 0.455, 0.794],
  [-1.643, 0.237, 0.614, 0.78],
];
function cockpit(p, g, group, simple) {
  const pt = (i, u) => {
    const [z, w, b, t] = hood[i],
      a = (u - 0.5) * Math.PI;
    return [w * Math.sin(a), b + (t - b) * Math.cos(a), z];
  };
  g.patch(glass, simple ? 8 : 28, 11, (u, v, i, j) => pt(j, u), true);
  if (simple) return;
  for (const i of [1, 3, 9, 10])
    p.line(
      i === 3 ? dark : edge,
      i === 3 ? 0.023 : 0.03,
      Array.from({ length: 21 }, (_, j) => pt(i, j / 20))
    );
  for (const s of sides) {
    p.line(
      edge,
      0.036,
      hood.map((_, i) => pt(i, (s + 1) / 2))
    );
    p.box(edge, s * 0.393, 0.292, -3.49, 0.182, 0.238, 2.006);
    p.box(dark, s * 0.386, 0.449, -3.52, 0.105, 0.032, 1.861);
    for (let j = 0; j < 7; j++) p.box(metal, s * 0.373, 0.477, -3.34 - j * 0.091, 0.052, 0.045, 0.03);
    p.rod(rim, 0.032, [s * 0.266, 0.187, -3.05], [s * 0.266, 1.013, -2.94]);
    lettering(group, '9234', '#343e47', 0.628, 0.211, 0.575, 0.006, -3.733, s);
    lettering(group, '◀ RESCUE', '#dec06a', 0.356, 0.088, 0.571, 0.135, -3.526, s);
    p.patch(0xae482b, 1, 1, (u, v) => [s * 0.569, 0.25 - v * 0.113, -3.27 + (u - 0.5) * 0.136 * (1 - v)]);
  }
  for (const s of sides) {
    p.box(rim, s * 0.335, 0.671, -3.11, 0.062, 0.622, 0.14, 0.15);
    p.box(edge, s * 0.349, 0.589, -3.055, 0.084, 0.368, 0.21, 0.15);
    p.box(rim, s * 0.397, 0.553, -4.183, 0.083, 0.392, 0.264, 0.04);
    p.rod(metal, 0.018, [s * 0.338, 0.922, -3.079], [s * 0.349, 0.58, -2.962]);
    p.line(rim, 0.018, [
      [s * 0.31, 0.592, -2.79],
      [s * 0.15, 0.837, -2.571],
      [0, 0.86, -2.477],
    ]);
  }
  p.box(edge, 0, 0.495, -2.636, 0.855, 0.348, 0.72);
  p.box(rim, 0, 0.617, -2.854, 0.674, 0.51, 0.223);
  p.box(dark, 0, 0.168, -3.4, 0.777, 0.063, 2.18);
  p.box(rim, 0, 0.283, -3.5, 0.498, 0.121, 0.557);
  p.box(dark, 0, 0.703, -3.218, 0.507, 0.873, 0.161, 0.2);
  p.box(0x655f49, 0, 0.68, -3.311, 0.41, 0.615, 0.108, 0.2);
  p.box(blackPitot, 0, 1.105, -3.137, 0.401, 0.279, 0.264, 0.17);
  p.box(rim, 0, 0.61, -4.24, 0.863, 0.39, 0.324);
  p.box(dark, 0, 0.818, -4.235, 0.85, 0.06, 0.36);
  p.rod(dark, 0.029, [0, 0.207, -3.955], [0, 0.55, -3.894]);
  p.box(rim, 0, 0.58, -3.891, 0.07, 0.117, 0.094);
  p.box(0xc23320, 0.024, 0.638, -3.891, 0.023, 0.02, 0.025);
  const screens = instruments(true);
  screens.position.set(0, 0.605, -4.071);
  group.add(screens);
  g.box(0x70c39b, 0, 0.957, -4.171, 0.265, 0.213, 0.008, -0.25);
  for (const s of sides) p.rod(rim, 0.01, [s * 0.132, 0.829, -4.145], [s * 0.132, 1.038, -4.19]);
}

// Low-visibility Czech roundels. The dark sector points forward on both sides.
function insignia(p, at) {
  for (let i = 0; i < 3; i++) {
    p.patch([0x47535f, 0xbec5c8, 0x737e88][i], 12, 1, (u, v) => {
      const a = ((i + u - 0.5) * tau) / 3;
      return at(Math.cos(a) * v, Math.sin(a) * v);
    });
  }
}
function surfaces(p, simple) {
  const wing = [
    [0.62, -1.455, 5.02, 0.148],
    [1.18, -0.78, 5.027, 0.121],
    [3.94, 3.17, 4.84, 0.052],
    [4.14, 3.52, 4.78, 0.036],
  ];
  const section = (rows, j, u, s, h) => {
    const [x, a, b, d] = rows[j];
    return [s * x, -0.123 + h * d * Math.min(1, 0.16 + u * 6, 0.21 + (1 - u) * 3.25), a + (b - a) * u];
  };
  for (const s of sides) {
    for (const h of sides) p.patch(h === 1 ? top : bottom, 16, 3, (u, v, i, j) => section(wing, j, u, s, h));
    for (const u of [0, 1]) p.patch(edge, 1, 3, (v, k, i, j) => section(wing, j, u, s, v * 2 - 1));
    p.rod(edge, 0.057, [s * 4.136, -0.12, 3.062], [s * 4.136, -0.12, 4.921]);
    p.box(bottom, s * 4.136, -0.133, 3.986, 0.124, 0.116, 1.476);
    // Tip launch rails, pylons and the outboard stores.
    for (const x of [1.71, 2.814]) {
      p.box(edge, x * s, -0.297, x + 0.632, 0.104, 0.284, 1.397);
      if (simple) continue;
      p.rod(bottom, 0.071, [s * x, -0.463, x - 1.026], [s * x, -0.463, x + 1.714], 0.071, 12);
      p.rod(rim, 0.01, [s * x, -0.463, x - 1.26], [s * x, -0.463, x - 1.025], 0.072);
      for (const z of [-0.65, 0.91]) p.rod(0x9d762e, 0.073, [s * x, -0.463, x + z], [s * x, -0.463, x + z + 0.052]);
      for (const a of [-0.61, 1.501]) {
        p.box(top, x * s, -0.463, x + a, 0.36, 0.017, 0.24);
        p.box(edge, x * s, -0.463, x + a, 0.017, 0.36, 0.24, -0.31);
      }
    }
    if (simple) continue;
    for (const u of [0.096, 0.4, 0.79, 0.92]) {
      p.line(
        edge,
        0.009,
        wing.map((_, j) => section(wing, j, u, s, 1))
      );
    }
    for (const x of [1.35, 2.288, 3.66]) {
      const f = (x - 1.18) / 2.76;
      p.line(
        edge,
        0.008,
        Array.from({ length: 13 }, (_, j) => {
          const a = section(wing, 1, j / 12, s, 1),
            b = section(wing, 2, j / 12, s, 1);
          return a.map((v, i) => v + (b[i] - v) * f);
        })
      );
    }
    insignia(p, (a, b) => [s * (2.84 + 0.306 * b), -0.031 - 0.008 * b, 3.375 - 0.306 * a]);
  }
  const fin = [
    [0.378, 1.76, 5.873, 0.164],
    [1.018, 2.717, 5.835, 0.117],
    [2.876, 4.174, 5.821, 0.052],
    [3.09, 4.38, 5.68, 0.04],
  ];
  for (const s of sides) {
    const at = (u, j) => {
      const [y, a, b, d] = fin[j];
      return [s * d * Math.min(1, 0.21 + u * 6, 0.16 + (1 - u) * 3), y, a + u * (b - a)];
    };
    p.patch(top, 14, 3, (u, v, i, j) => at(u, j));
    p.line(
      edge,
      0.012,
      fin.map((_, j) => at(0.737, j))
    );
    if (!simple) {
      insignia(p, (a, b) => [s * (0.093 - 0.012 * b), 2.322 + 0.294 * b, 4.614 - 0.294 * a]);
      p.line(edge, 0.011, [at(0.201, 2), at(0.91, 2)]);
    }
  }
  p.rod(rim, 0.046, [0, 3.099, 4.332], [0, 3.099, 5.753]);
  p.rod(top, 0.135, [0, 0.78, 5.17], [0, 0.788, 6.108], 0.088);
  p.box(edge, 0, 1.046, 5.775, 0.125, 0.186, 0.515);
}

function foreplanes() {
  const p = new Parts();
  for (const s of sides) {
    const point = (u, v, h) => [
      s * (0.52 + 1.984 * v),
      -0.166 * v + h * (0.061 - 0.031 * v) * Math.sin(Math.PI * u),
      -1.019 + 1.79 * v + u * (1.85 - 1.194 * v),
    ];
    for (const h of sides) p.patch(h === 1 ? top : bottom, 8, 1, (u, v) => point(u, v, h));
    p.line(edge, 0.011, [point(0.8, 0, 1), point(0.8, 1, 1)]);
  }
  const m = p.mesh('Canards');
  m.position.set(0, 0.313, -2.94);
  return m;
}

function build() {
  const close = new T.Group(),
    p = new Parts(),
    g = new Parts(),
    f = new Parts();
  nozzle(p);
  hull(p, false);
  cockpit(p, g, close, false);
  surfaces(p, false);
  hull(f, true);
  cockpit(f, f, null, true);
  surfaces(f, true);
  for (const s of sides) lettering(close, '9234', '#303841', 0.729, 0.227, 0.122, 1.392, 4.231, s);
  const nav = new Parts();
  for (const s of sides) nav.oval(s < 0 ? 0xff2411 : 0x00ff74, 4.146 * s, -0.103, 4.615, 0.065, 0.044, 0.058);
  nav.oval(0xf7fbff, 0, 3.095, 5.71, 0.047, 0.044, 0.081);
  close.add(p.mesh('JAS 39C airframe'), g.mesh('Canopy and HUD', 'glass'));
  const far = new T.Group();
  f.rod(rim, 0.595, [0, 0, 5.86], [0, 0, 6.7], 0.487, 10);
  const legs = new Parts();
  for (const s of [-1, 0, 1]) {
    const x = 1.28 * s,
      z = s ? 1.52 : -3.97,
      r = s ? 0.318 : 0.222;
    legs.rod(metal, 0.066, [s * 0.85, -0.403, z], [x, -1.35 + r, z], 0.05, 5);
    legs.rod(dark, r, [x - 0.113, -1.35 + r, z], [x + 0.113, -1.35 + r, z], r, 8);
  }
  far.add(f.mesh('Gripen silhouette', 'distant'), foreplanes(), legs.mesh('Distant gear', 'distant'));
  return {
    close,
    far,
    canards: foreplanes(),
    lamps: nav.mesh('Position lights', 'glow'),
    gear: undercarriage(),
    burner: exhaust(),
  };
}

let template;
export function gripen() {
  const a = (template ??= build()),
    close = a.close.clone(),
    far = a.far.clone();
  const model = airframe('Saab JAS 39C', close, far);
  const gear = a.gear.clone(),
    burner = a.burner.clone(),
    lights = a.lamps.clone(),
    canards = a.canards.clone();
  burner.material = burner.material.clone();
  burner.visible = lights.visible = false;
  model.body.add(burner, lights);
  close.add(canards);
  close.add(gear);
  const distantLegs = far.getObjectByName('Distant gear');
  let extension = 1,
    lastX,
    lastY,
    lastZ,
    lastHeading;
  function animate(dt, jet, height, stick, world) {
    if (jet.seats[0]?.inCar === jet) showFlightData(close, jet);
    else hideFlightData(close);
    const target = jet.airborne ? T.MathUtils.smoothstep(height, 8, 60) : 0;
    extension = T.MathUtils.clamp(1 - target, extension - dt * 0.72, extension + dt * 1.12);
    if (!jet.airborne || height < 2) extension = 1;
    gear.visible = extension > 0;
    distantLegs.visible = extension > 0.49;
    // The tarmac is rarely level across the full wheelbase. Adjust oleo
    // travel only on the ground, without disturbing the flight integrator.
    const moved = lastX !== jet.x || lastY !== jet.y || lastZ !== jet.z || lastHeading !== jet.heading;
    for (const leg of gear.children) {
      leg.rotation.x = (1 - extension) * leg.userData.swing;
      const tyre = leg.userData.tyre;
      if (!tyre) continue;
      leg.children[0].visible = !jet.airborne && Math.abs(jet.pitch) < 0.02;
      if (jet.airborne) leg.position.y = tyre.rest;
      else if (moved) {
        const c = Math.cos(jet.heading),
          s = Math.sin(jet.heading);
        const y = world.heightAt(jet.x + tyre.x * c + tyre.z * s, jet.z - tyre.x * s + tyre.z * c);
        leg.position.y = tyre.rest + T.MathUtils.clamp(y - jet.y + 1.35, -0.118, 0.118);
      }
    }
    lastX = jet.x;
    lastY = jet.y;
    lastZ = jet.z;
    lastHeading = jet.heading;
    lights.visible = !!(jet.seats[0] || jet.airborne || jet.throttle);
    canards.rotation.x += (-stick * 0.25 + jet.pitch * 0.07 - canards.rotation.x) * Math.min(1, dt * 6);
  }
  return { ...model, gear, burner, animate };
}
