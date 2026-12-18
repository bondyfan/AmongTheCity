// Pointe Larue, Mahé. Open-sided check-in, low metal roofs with
// ventilated ridges, deep shade and coconut palms along the kerb.
import * as T from 'three';
import { SEZ } from './airport-halls.js';
import { concourse } from './airport-concourse.js';
import { nearModel } from './treemodels.js';
import { SP, groundOf } from './treeshapes.js';

const teal = 0x116c70,
  cream = 0xf4ead1,
  green = 0x38827c;
function palms(k) {
  const geo = nearModel(SP.PALM, 0),
    col = geo.attributes.color,
    leaf = new T.Color(0x5c962f);
  for (let i = 0; i < col.count; i++)
    if (geo.attributes.uv.getY(i) > 0.5)
      col.setXYZ(i, leaf.r * col.getX(i), leaf.g * col.getY(i), leaf.b * col.getZ(i));
  const places = SEZ.palms;
  const mesh = new T.InstancedMesh(geo, new T.MeshLambertMaterial({ vertexColors: true }), places.length);
  const pose = new T.Object3D();
  places.forEach((x, i) => {
    const y = 11 + Math.sin(i * 37) * 1.5;
    pose.position.set(x, y, -0.44);
    pose.scale.set(4.1, y / groundOf(SP.PALM), 4.1);
    pose.rotation.y = i * 2.35;
    pose.updateMatrix();
    mesh.setMatrixAt(i, pose.matrix);
    k.post(x, -0.26, -0.44, 1.87, 1.6, 0xe3d3b4);
    k.post(x, 0.55, -0.44, 1.7, 0.12, 0x426332);
  });
  mesh.castShadow = mesh.receiveShadow = true;
  k.group.add(mesh);
}

function roof(k, x, z, width, depth, base, rise) {
  const span = depth / 2,
    length = Math.hypot(span, rise);
  for (const s of [-1, 1]) {
    const rot = [Math.atan2(s * rise, span), 0, 0];
    k.box(x, base + rise / 2, z + (s * span) / 2, width, 0.3, length, green, rot);
    k.box(x, base, z + s * span, width, 0.48, 0.2, cream);
    for (let u = x - width / 2 + 0.5; u < x + width / 2; u += 2.5)
      k.box(u, base + rise / 2 + 0.16, z + (s * span) / 2, 0.055, 0.085, length, teal, rot);
  }
  k.box(x, base + rise + 0.09, z, width, 0.29, 0.47, 0xacc5b2);
}

function architecture(k, hall) {
  roof(k, 7.5, -74, 83, 29, 7.2, 3.5);
  roof(k, 7.5, -44, 83, 31, 7.05, 3.75);
  roof(k, 7.5, -18, 83, 23, 7.2, 3.9);
  roof(k, 0, -6, 98, 10, 5.35, 2.1);
  roof(k, -80, -75, 94, 25, 7.4, 2.2);
  roof(k, 80, -75, 64, 25, 7.35, 2.5);
  roof(k, -65, -53, 64, 19, 7.4, 2.1);
  roof(k, 63, -48, 29, 29, 7.35, 2);
  for (const x of SEZ.columns) {
    k.post(x, 2.63, -4, 0.56, 5.26, teal);
    k.post(x, 3.4, -17, 0.5, 6.8, cream);
    k.post(x, 1.3, -17, 0.55, 2.6, teal);
    for (const s of [-1, 1]) k.beam([x, 3.35, -4], [x + s * 2.65, 5.43, -4], 0.16, cream);
    for (const z of [-18, -44, -74]) {
      const span = z === -18 ? 11 : 14;
      hall.box(x, 6.86, z, 0.21, 0.23, 2 * span, teal);
      for (const s of [-1, 1])
        for (let i = 0; i < 4; i++) {
          const v = z + (s * span * i) / 4;
          hall.beam([x, 6.9, v], [x, 10.5 - i * 0.92, v + (s * span) / 8], 0.12, teal);
          hall.beam([x, 10.5 - i * 0.92, v + (s * span) / 8], [x, 6.9, v + (s * span) / 4], 0.12, teal);
        }
    }
  }
  for (const z of [-6, -11, -16, -21, -26, -35, -56, -81]) {
    const y = z === -6 ? 5.18 : 6.62;
    hall.box(7.5, y, z, 81, 0.16, 0.23, teal);
    for (let x = -28; x <= 44; x += 10) hall.light(x, y - 0.13, z, 7, 0.085, 0.16, 0xffefcf);
  }
  for (const x of [-25, -15, 0, 15, 25, 35]) {
    hall.post(x, 5.92, -36, 0.085, 1.4, teal);
    hall.post(x, 5.23, -36, 0.44, 0.28, cream);
    for (let i = 0; i < 3; i++) hall.box(x, 5.18, -36, 3.4, 0.046, 0.2, 0xa2734f, [0, (i * Math.PI) / 3, 0]);
  }
  k.box(0, 6.07, -1.2, 31, 1.86, 0.58, teal);
  k.sign(0, 6.07, -0.89, 30.9, 1.8, 'SEYCHELLES  INTERNATIONAL  AIRPORT', '#0d5758', '#fff3cd', 0, 2048);
  const colours = [0x144fb0, 0xf5c523, 0xc73134, 0xffffff, 0x119568];
  colours.forEach((c, i) => k.box(-12 + i * 6, 5.04, -0.96, 6, 0.16, 0.21, c));
  for (const x of [-20, 0, 20]) {
    k.box(x, 3.94, -3.45, 8.1, 0.98, 0.18, teal);
    k.sign(
      x,
      3.94,
      -3.33,
      8,
      0.91,
      x === 0 ? '↑    Departures    /    Départs' : x < 0 ? '←    Domestic' : 'Arrivals   /   Arrivées    →',
      '#064a58',
      '#fff6cd'
    );
    for (const s of [-1, 1]) k.post(x + s * 3, 4.9, -3.45, 0.055, 1.04, teal);
    k.atlas.light(x, 0, -4, 16, 9, 0xffe6c6);
  }
  k.box(7.5, 5.6, -28, 81, 0.26, 0.26, teal);
  k.sign(0, 5.35, -27.8, 16, 1.22, '↑   International check-in', '#0a4553', '#fff1c8');
  for (const x of [-30, -10, 10, 30]) {
    k.box(x, 3.22, -29, 0.58, 0.67, 0.58, teal);
    k.atlas.light(x, 0, -29, 14, 10);
  }
  // The airport-side door, three metres from the passage endpoint.
  k.box(-37, 2, -87.5, 7, 5, 0.3, teal);
  k.box(-37, 1.4, -87.72, 4, 3.6, 0.18, 0x254557);
  k.box(-37, 4.65, -89, 10, 0.21, 5, green);
  k.sign(-37, 3.72, -87.71, 6, 0.9, '↑    Arrivals    /    Arrivées', '#105557', 'white', Math.PI);
  k.sign(7, 6, -87.25, 36, 1.6, 'BYENVENI SESEL     •     WELCOME TO SEYCHELLES', '#105557', 'white', Math.PI, 2048);
  // Shaded pedestrian arcade facing the sea. The two painted lanes to
  // the stand start in the gap between the last two pairs of columns.
  k.box(-2, 4.96, -90, 105, 0.24, 6.1, cream);
  k.box(-2, -0.28, -91.5, 105, 0.38, 9, 0x939698);
  k.box(-37.8, -0.25, -96, 5.6, 0.29, 5.5, 0xa3a5a1);
  k.box(-2, -0.08, -94, 105, 0.02, 0.15, 0xffde85);
  k.box(-2, 5.08, -93, 105, 0.56, 0.27, teal);
  for (let x = -53; x < 51; x += 10) {
    k.post(x, 2.3, -92, 0.25, 5.4, cream);
    k.light(x + 4, 4.78, -91, 5, 0.08, 0.18, 0xfff0cc);
    if (x > -31) k.atlas.light(x, 0, -91, 12, 8);
  }
  k.sign(-28, 5.36, -93.16, 25, 1.34, 'WELCOME   /   BIENVENUE', '#0a4960', 'white', Math.PI, 1536);
  for (const x of [-19, 0, 19]) {
    // Louvered ridge lanterns and divided panes above the check-in bays.
    k.box(x, 10.64, -44, 14, 1.51, 6, teal);
    k.box(x, 11.55, -44, 15, 0.34, 7, cream);
    for (let i = -3; i <= 3; i++) k.box(x + 2 * i, 11.78, -44, 1.85, 0.2, 6.3, 0x507981);
  }
  palms(k);
}
export function sezDesk(scene) {
  return concourse(scene, SEZ, architecture);
}
