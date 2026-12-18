import * as T from 'three';
import { Parts, sides, tau } from './parts.js';

import { mainHz, tailRatio } from './rpm.js';
const steel = 0x9a9b91,
  dark = 0x272b2c;
function makeRotor(tail) {
  const head = new Parts(),
    blade = new Parts(),
    sweep = new Parts();
  const R = tail ? 0.534 : 3.84,
    root = tail ? 0.065 : 0.33,
    chord = tail ? 0.064 : 0.18;
  head.rod(steel, root * 0.39, [0, -root * 0.45, 0], [0, root * 0.24, 0]);
  for (const s of sides) {
    head.rod(dark, root * 0.17, [0, 0, 0], [s * root, 0, 0]);
    head.rod(steel, root * 0.22, [s * root * 0.4, 0, 0], [s * root * 0.89, 0, 0]);
    if (!tail) {
      head.rod(steel, 0.014, [s * 0.18, -0.34, 0.08 * s], [s * 0.23, 0, 0.08 * s]);
      head.rod(dark, 0.03, [s * 0.23, 0, 0.08 * s], [s * 0.23, 0, -0.08 * s]);
    }
    const marks = tail ? [root, 0.34, 0.4, 0.46, R] : [root, R - 0.18, R - 0.12, R];
    for (let i = 1; i < marks.length; i++) {
      const a = marks[i - 1],
        b = marks[i];
      blade.box(
        i % 2 ? (tail ? 0xf9f6e8 : dark) : tail ? 0xac271c : 0xf9ba44,
        (s * (a + b)) / 2,
        0,
        0,
        b - a,
        chord * 0.13,
        chord,
        0.09 * s
      );
    }
    // A streak fades into the previous blade's wake. Leave the hub open.
    sweep.patch(0x444849, 32, 5, (u, v) => {
      const a = (s === 1 ? 0 : Math.PI) - u * 2.9;
      const r = root + v * (R - root);
      return [r * Math.cos(a), 0, -r * Math.sin(a)];
    });
  }
  const hub = head.mesh('Rotor head'),
    blades = blade.mesh('Blades'),
    disc = sweep.mesh('Blade trails');
  const g = disc.geometry,
    colors = [];
  for (let i = 0; i < g.attributes.position.count; i++) {
    const u = (i % 33) / 32,
      v = (Math.floor(i / 33) % 6) / 5;
    const c = v === 1 ? 0.37 : 0.065;
    colors.push(c, c, c, (0.035 + 0.31 * (1 - u) ** 6) * Math.min(1, v * 5));
  }
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 4));
  return { hub, blades, disc };
}

let mainParts, tailParts;
export function rotorAssembly(small) {
  const src = small ? (tailParts ??= makeRotor(true)) : (mainParts ??= makeRotor(false));
  const axle = new T.Group(),
    blades = src.blades.clone(),
    disc = src.disc.clone();
  for (const mesh of [blades, disc]) {
    mesh.material = new T.MeshLambertMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
    });
    mesh.material.forceSinglePass = true;
  }
  disc.castShadow = disc.visible = false;
  axle.add(src.hub.clone(), blades, disc);
  if (small) axle.rotation.set(0, 0, Math.PI / 2, 'ZYX');
  function spin(dt, fraction) {
    const hz = mainHz * fraction * (small ? tailRatio : 1);
    axle.rotation.y = (axle.rotation.y + tau * hz * dt) % tau;
    const u = Math.min(1, Math.max(0, (hz - 1.6) / 4.3)),
      k = u * u * (3 - 2 * u);
    blades.visible = k < 1;
    blades.castShadow = k < 0.45;
    blades.material.opacity = 1 - k;
    disc.visible = k > 0;
    disc.material.opacity = k;
  }
  return { axle, blades, disc, spin };
}
