import * as T from 'three';
import { contactShadow, Parts, sides, tau } from './parts.js';

export function undercarriage() {
  const gear = new T.Group();
  for (const s of [-1, 0, 1]) {
    const p = new Parts(),
      x = s * 0.367,
      r = s ? 0.318 : 0.222;
    const steel = 0x9ca5a6,
      white = 0xd4d8d3,
      rim = 0x454947;
    const legY = s ? -0.492 : -0.422,
      y = -1.35 - legY + r;
    const z = s ? 0.24 : -0.223;
    p.rod(steel, 0.073, [0, 0, 0], [x * 0.74, y * 0.68, z * 0.67], 0.057);
    p.rod(white, 0.047, [x * 0.74, y * 0.68, z * 0.67], [x, y, z]);
    p.rod(white, 0.028, [0, 0.037, 0.433], [x * 0.58, y * 0.53, z * 0.55]);
    p.line(rim, 0.014, [
      [0, 0, 0.063],
      [x * 0.56, y * 0.64, z + 0.094],
      [x, y, z + 0.042],
    ]);
    p.rod(steel, 0.044, [x - 0.16, y, z], [x + 0.16, y, z]);
    for (const j of s ? [s] : sides) {
      const u = x + j * (s ? 0.119 : 0.102),
        w = s ? 0.102 : 0.069;
      p.rod(0x1b1f21, r, [u - w * 0.74, y, z], [u + w * 0.74, y, z], r, 28);
      for (const h of sides) {
        const at = k => [u + w * h * k, y, z];
        p.rod(0x292c2e, r, at(0.74), at(1), r * 0.86, 28);
        p.rod(steel, r * 0.532, at(0.99), at(1.03), r * 0.514, 22);
        p.rod(rim, r * 0.424, at(1.03), at(1.06), r * 0.421, 20);
        p.rod(white, r * 0.219, at(1.06), at(1.16), r * 0.22, 16);
        for (let i = 0; i < 8; i++) {
          const a = (tau * i) / 8;
          p.oval(
            white,
            at(1.062)[0],
            y + r * 0.342 * Math.sin(a),
            z + r * 0.342 * Math.cos(a),
            0.011,
            0.016,
            0.016,
            6
          );
        }
      }
    }
    const leg = p.mesh(s ? 'Main gear' : 'Twin nosewheel');
    leg.position.set(s * 0.811, legY, s ? 1.286 : -3.75);
    leg.userData.swing = s ? 1.5 : -1.5;
    const dx = x + s * 0.119;
    leg.userData.tyre = { x: s * 0.811 + dx, z: leg.position.z + z, rest: legY };
    leg.add(contactShadow([[dx, y - r, z, 0.47, 0.63]]));
    gear.add(leg);
    const door = new Parts();
    door.box(0xb2bdc3, 0, -0.191, 0, 0.027, 0.421, s ? 0.877 : 0.726);
    door.box(steel, -0.016, -0.181, 0, 0.021, 0.316, 0.569);
    const panel = door.mesh('Bay door');
    panel.position.set(s ? s * 0.998 : 0.17, legY, s ? 1.326 : -3.69);
    panel.rotation.z = s ? -0.38 * s : 0.27;
    panel.userData.swing = s ? 1.43 : -1.48;
    gear.add(panel);
  }
  return gear;
}

export function nozzle(p) {
  const at = (a, r, z) => [r * Math.sin(a), r * Math.cos(a), z];
  p.rod(0x443f3c, 0.61, [0, 0, 5.864], [0, 0, 6.17], 0.576, 40, true);
  p.rod(0x171719, 0.55, [0, 0, 6.052], [0, 0, 6.693], 0.481, 40, true);
  for (let j = 0; j < 20; j++) {
    const a = (tau * j) / 20;
    p.patch(j % 2 ? 0x645f5a : 0x736e69, 2, 1, (u, v) =>
      at(a + (u - 0.5) * 0.303, 0.591 - v * 0.093, 6.081 + v * 0.618)
    );
    p.line(0x333333, 0.012, [at(a, 0.598, 6.128), at(a, 0.511, 6.625)]);
  }
  p.rod(0x100f10, 0.538, [0, 0, 6.052], [0, 0, 6.065], 0.536, 32);
  for (let j = 0; j < 20; j++) {
    const a = (tau * j) / 20;
    p.rod(0x4c4946, 0.019, at(a, 0.12, 6.09), at(a + 0.146, 0.485, 6.167));
  }
  p.rod(0x24211e, 0.154, [0, 0, 6.069], [0, 0, 6.341], 0.044, 24);
}

export function exhaust() {
  const p = new Parts();
  p.patch(0xff8a30, 24, 40, (u, v) => {
    const r = (0.458 - 0.42 * v) * (0.936 + 0.064 * Math.cos(v * tau * 4));
    return [r * Math.sin(tau * u), r * Math.cos(tau * u), v * 3.46];
  });
  const mesh = p.mesh('Reheat', 'glow'),
    colors = [];
  for (let j = 0; j <= 40; j++)
    for (let i = 0; i <= 24; i++) {
      const k = j / 40;
      colors.push(1, 0.4 - k * 0.28, 0.14 + k * 0.44, (1 - k) ** 1.8 * (0.68 + 0.26 * Math.cos(k * tau * 4)));
    }
  mesh.geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 4));
  mesh.material = new T.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
  });
  mesh.material.forceSinglePass = true;
  mesh.position.z = 6.709;
  return mesh;
}
