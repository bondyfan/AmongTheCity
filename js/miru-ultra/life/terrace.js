import * as THREE from 'three';
import { batch, edge } from './batch.js';
import { contacts } from './contacts.js';
import { fascia } from './sign.js';
import { plant, portal } from './lobby.js';
import { makeCitizen } from '../../citizen.js';
import { peopleReady } from '../../characters/avatars.js';
import { PLAYER_SCALE } from '../../config.js';

const steel = 0x323331,
  oak = 0xaa7144,
  linen = 0xffeed3;
const tableSites = [
  [1.71, 1.19, -0.82, 'm04', 'f05'],
  [3.84, 1.16, 0.22],
  [9.56, 1.19, -0.48, 'f03'],
];

function chair(b, u, y, d, yaw) {
  const { box, rod } = b;
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const at = (x, h, z) => [u + c * x + s * z, y + h, d + c * z - s * x];
  for (const a of [-1, 1]) {
    rod(at(0.233 * a, -0.048, -0.208), at(0.191 * a, 0.458, -0.16), 0.03, steel);
    rod(at(0.226 * a, -0.048, 0.226), at(0.212 * a, 0.83, 0.238), 0.03, steel);
    rod(at(0.222 * a, 0.83, 0.241), at(0.158 * a, 0.83, 0.291), 0.028, steel);
    rod(at(0.19 * a, 0.425, -0.17), at(0.217 * a, 0.425, 0.24), 0.03, steel);
  }
  rod(at(-0.16, 0.83, 0.291), at(0.16, 0.83, 0.291), 0.03, steel);
  for (let i = -2; i <= 2; i++)
    box(...at(0.081 * i, 0.668, 0.275 - 0.007 * i * i), 0.071, 0.263, 0.026, oak, 0.18, [-0.13, yaw, 0]);
  for (let i = -2; i <= 2; i++) box(...at(0.08 * i, 0.431, 0), 0.074, 0.042, 0.417, oak, 0.22, [0, yaw, 0]);
}

function settings(b, u, y, d, sign) {
  const { round, rod, leaf } = b;
  const x = u + sign * 0.17;
  round(x, y + 0.009, d, 0.186, 0.018, 0.186, linen, 0.6);
  round(x, y + 0.052, d, 0.097, 0.083, 0.097, 0xf6e9d8, 0.68);
  round(x, y + 0.095, d, 0.085, 0.003, 0.085, 0x552c15, 0.17);
  rod([x, y + 0.063, d], [x + 0.07 * sign, y + 0.06, d], 0.022, linen, 0.44);
  round(x, y + 0.05, d + 0.16, 0.073, 0.1, 0.073, 0xc3d3cc, 0.45);
  round(x, y + 0.103, d + 0.16, 0.062, 0.007, 0.062, 0x9ba9a5, 0.24);
  if (sign === 1) {
    round(u, y + 0.064, d - 0.16, 0.075, 0.13, 0.075, 0x466760, 0.57);
    for (let i = 0; i < 5; i++) {
      const end = [u + Math.sin(7 * i) * 0.05, y + 0.209 + (i % 3) * 0.035, d - 0.16 + Math.cos(7 * i) * 0.05];
      rod([u, y + 0.1, d - 0.16], end, 0.006, 0x586332);
      leaf(...end, 0.062, 0.06, 0.053, i % 2 ? 0xf9df94 : 0xf4eee2, 0.72);
    }
  }
}

function terrace(parent, light, e, floor) {
  const tables = batch('Sarrasin • zahrádka', parent, light);
  const cups = batch('Sarrasin • káva', parent, light);
  tables.use(e);
  cups.use(e);
  const seats = [],
    shade = contacts(e, floor);
  for (const [u, out, angle, a, b] of tableSites) {
    const y = floor(u, -out),
      d = -out;
    shade.add(u, d, 0.78, 0.62, 0.34);
    shade.add(u, d, 0.33, 0.32, 0.72);
    tables.round(u, y + 0.023, d, 0.46, 0.085, 0.46, steel);
    tables.round(u, y + 0.369, d, 0.076, 0.702, 0.076, steel);
    tables.round(u, y + 0.699, d, 0.54, 0.054, 0.54, steel);
    tables.round(u, y + 0.741, d, 0.764, 0.046, 0.764, 0xd3a064, 0.33);
    tables.round(u, y + 0.763, d, 0.711, 0.012, 0.711, 0xc69054, 0.36);
    for (const sign of [-1, 1]) {
      const x = u + sign * 0.697 * Math.cos(angle),
        z = d + sign * 0.697 * Math.sin(angle);
      const h = floor(x, z),
        yaw = Math.atan2(x - u, z - d);
      chair(tables, x, h, z, yaw);
      shade.add(x, z, 0.486, 0.441, 0.48);
      const avatar = sign < 0 ? a : b;
      if (avatar) {
        settings(cups, u, y + 0.77, d, sign);
        const [px, pz] = e.point(x, z);
        seats.push({ avatar, px, pz, y: h + e.y, yaw: yaw + e.yaw });
      }
    }
  }
  const group = tables.finish();
  group.add(shade.finish());
  return { tables: group, cups: cups.finish(), seats };
}

function windowDisplay(b, x) {
  const { box, round, rod } = b;
  const w = 2.48;
  for (const side of [-1, 1]) {
    box(x + side * 1.275, 1.488, 0.037, 0.095, 2.38, 0.22, steel);
    box(x + side * 0.428, 1.488, 0.128, 0.047, 2.38, 0.115, steel);
    box(x + side * 1.279, 1.488, -0.085, 0.024, 2.38, 0.025, oak, 0.25);
  }
  box(x, 2.21, 0.113, w, 0.055, 0.12, steel);
  box(x, 0.446, 0.113, w, 0.116, 0.12, steel);
  b.pane(x, 1.531, 0.185, w + 0.06, 2.27);
  box(x, 0.717, 0.88, 2.31, 0.816, 0.54, 0x854d2c, 0.45);
  for (let i = -10; i <= 10; i++) box(x + 0.107 * i, 0.745, 0.594, 0.085, 0.727, 0.04, 0xc48b53, 0.41);
  box(x, 1.15, 0.867, 2.37, 0.072, 0.624, 0xf1d6ae, 0.59);
  box(x, 1.078, 0.598, 2.3, 0.02, 0.026, 0xffcf85, 1.77);
  for (let i = -1; i <= 1; i++) {
    const u = x + i * 0.73;
    rod([u, 3.18, 0.74], [u, 2.38, 0.74], 0.018, steel);
    round(u, 2.32, 0.74, 0.24, 0.14, 0.24, 0xab713a, 0.42);
    round(u, 2.234, 0.74, 0.19, 0.04, 0.19, 0xffdb9c, 3.75);
    if (i === 1) {
      // A twin group machine with a glass hopper.
      box(u, 1.365, 0.891, 0.61, 0.387, 0.319, 0x47372e, 0.41);
      box(u, 1.492, 0.723, 0.624, 0.152, 0.073, 0xbbb2a4, 0.29);
      round(u, 1.671, 0.897, 0.205, 0.226, 0.194, 0x54311b, 0.26);
      round(u, 1.793, 0.897, 0.226, 0.034, 0.211, steel, 0.24);
      for (const s of [-1, 1]) {
        round(u + 0.14 * s, 1.399, 0.682, 0.107, 0.052, 0.109, steel);
        box(u + 0.14 * s, 1.431, 0.656, 0.137, 0.027, 0.063, 0xd5ccbc, 0.27);
      }
      continue;
    }
    for (let j = 0; j < (i === 0 ? 1 : 3); j++) {
      const a = u + (j - 1) * 0.172;
      round(a, 1.22, 0.84, 0.159, 0.05, 0.159, 0xfcf1dc, 0.65);
      round(a, 1.28, 0.84, 0.108, 0.103, 0.108, j === 1 ? 0x493830 : 0xfff3e5, 0.72);
    }
  }
  // Dark shelving and warm side returns sit behind the counter.
  box(x, 2.003, 2.16, 2.26, 0.072, 0.32, oak, 0.42);
  box(x, 1.93, 2.368, 2.29, 1.316, 0.064, 0x55382b, 0.29);
  for (const sign of [-1, 1]) box(x + sign * 1.12, 1.93, 2.162, 0.071, 1.313, 0.417, oak, 0.26);
  for (let i = 0; i < 11; i++) {
    const u = x + (i - 5) * 0.167,
      h = 0.166 + (i % 4) * 0.036;
    round(u, 2.04 + h * 0.5, 2.18, 0.107, h, 0.107, [0x614835, 0x49342e, 0x657040][i % 3], 0.66);
    round(u, 2.076 + h, 2.18, 0.045, 0.086, 0.045, 0x5b4129, 0.4);
    round(u, 2.14, 2.18, 0.11, 0.08, 0.11, linen, 0.55);
  }
  box(x, 2.046, 2.011, 2.21, 0.035, 0.021, 0xffcc79, 1.5);
  box(x, 3.171, 1.55, 2.75, 0.09, 2.89, 0xb98d67, 0.56);
}

function canopy(b, u) {
  const { box, rod, round } = b;
  // A cloth extension over the existing metal canopy, below the fascia.
  const length = 10.94;
  box(u, 2.864, -0.817, length, 0.049, 1.73, 0x8e4e36, 0.23, [-0.021, 0, 0]);
  box(u, 2.72, -1.656, length, 0.23, 0.053, 0x874934, 0.26);
  box(u, 2.62, -1.688, length, 0.024, 0.016, 0xe9c291, 0.47);
  for (let i = -5; i <= 5; i++) {
    const x = u + i * 1.012;
    box(x, 2.714, -1.685, 0.014, 0.206, 0.014, 0xac694a, 0.24);
    rod([x, 2.796, -0.145], [x, 2.76, -1.625], 0.032, steel);
    round(x, 2.562, -1.539, 0.088, 0.085, 0.088, 0xffd69a, 1.39);
  }
  for (const s of [-1, 1]) {
    const x = u + 2.38 * s;
    // Slatted timber returns on the two solid piers.
    box(x, 1.51, -0.079, 1.79, 2.31, 0.16, 0x392823, 0.26);
    for (let j = -8; j <= 8; j++) box(x + 0.098 * j, 1.51, -0.174, 0.065, 2.29, 0.043, 0x935b36, 0.26);
    box(x, 1.578, -0.214, 1.14, 1.394, 0.074, steel);
    box(x, 1.578, -0.255, 1.023, 1.278, 0.018, 0x202826);
    box(x, 2.318, -0.254, 1.162, 0.041, 0.105, 0xffc880, 1.62);
  }
}

// The menu and prices are absent from this building's simulation. Use only
// the name in the plan and an illustration of a cup on each pier.
function plaques(parent, e) {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 480;
  const g = canvas.getContext('2d');
  if (!g) return;
  g.fillStyle = '#192425';
  g.fillRect(0, 0, 384, 480);
  g.strokeStyle = '#d9ae78';
  g.lineWidth = 3;
  g.strokeRect(12, 12, 360, 456);
  g.strokeRect(17, 17, 350, 446);
  g.textAlign = 'center';
  g.fillStyle = '#f8edd6';
  g.font = 'bold 59px Georgia';
  g.fillText('Sarrasin', 192, 132);
  g.font = '25px Georgia';
  g.fillText('B I S T R O', 192, 76);
  g.lineWidth = 7;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(98, 246);
  g.bezierCurveTo(100, 365, 254, 365, 258, 246);
  g.closePath();
  g.moveTo(260, 254);
  g.bezierCurveTo(327, 239, 303, 307, 244, 305);
  g.stroke();
  g.beginPath();
  g.moveTo(77, 349);
  g.lineTo(298, 349);
  for (let i = 0; i < 3; i++) {
    const x = 143 + i * 34;
    g.moveTo(x, 222);
    g.bezierCurveTo(x + 31, 200, x - 21, 188, x + 2, 166);
  }
  g.stroke();
  g.font = 'italic 31px Georgia';
  g.fillText('Café  &  Crêpes', 192, 416);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({ map });
  const geo = new THREE.PlaneGeometry(1.02, 1.27);
  for (const s of [-1, 1]) {
    const [x, z] = e.point(e.len / 2 + 2.38 * s, -0.267);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, e.y + 1.578, z);
    m.rotation.y = e.yaw + Math.PI;
    parent.add(m);
  }
}

export function bistro(parent, model, world, light) {
  const b = batch('Sarrasin • výlohy', parent, light);
  const e = edge(model.plan, 16);
  const floor = (x, z) => world.surfaceY(...e.point(x, z), e.y + 0.5).y - e.y;
  b.use(e);
  for (const x of [e.len / 8, (e.len * 7) / 8]) windowDisplay(b, x);
  canopy(b, e.len / 2);
  portal(b, e.len / 2, 2.63);
  for (const x of [0.36, 11.38]) plant(b, x, floor(x, -0.57), -0.57, 1.22);
  b.finish();
  plaques(parent, e);
  fascia(parent, e, model.plan);
  return { ...terrace(parent, light, e, floor), sides: [e], spans: [e.len] };
}

export function guests(seats, parent, e) {
  const people = [];
  let staff;
  return {
    visit(show, now, serving) {
      if (!serving && staff) {
        staff.dispose();
        staff = null;
      }
      if (serving && !staff && peopleReady()) {
        staff = makeCitizen({ avatar: 'm08', seed: 3184 });
        staff.group.name = 'Sarrasin • obsluha';
        staff.setLod?.('near');
        staff.group.scale.setScalar(PLAYER_SCALE);
        const [x, z] = e.point(e.len / 8, 1.555);
        staff.group.position.set(x, e.y + 0.31, z);
        parent.add(staff.group);
        staff.standPose();
      }
      if (staff) {
        const t = now * 0.001;
        staff.group.rotation.y = e.yaw - 0.22 + 0.27 * Math.sin(0.63 * t);
        staff.parts.head.rotation.x = -0.13 + 0.14 * Math.cos(t * 1.12);
        staff.parts.armR.rotation.x = 0.37 + 0.12 * Math.sin(2.2 * t);
        staff.parts.elbowR.rotation.x = 0.91 + 0.27 * Math.cos(2.2 * t);
      }
      if (!show) {
        while (people.length) people.pop().dispose();
        return;
      }
      if (people.length < seats.length && peopleReady()) {
        const { avatar, px, pz, y, yaw } = seats[people.length];
        const c = makeCitizen({ avatar, seed: 7430 + people.length });
        c.group.name = 'Sarrasin • host';
        c.group.scale.setScalar(PLAYER_SCALE);
        c.group.position.set(px, y + 0.54 - (c.parts.legL.position.y || 0.9) * PLAYER_SCALE, pz);
        c.group.rotation.y = yaw;
        c.sitPose(1, 0);
        // Keep seated poses even past the crowd's walking impostor cutoff.
        c.setLod?.('near');
        parent.add(c.group);
        people.push(c);
      }
      for (let i = 0; i < people.length; i++) {
        const c = people[i],
          t = now * 0.001;
        const turn = Math.sin(t * 0.91 + i * 3.1);
        c.parts.head.rotation.y = turn * 0.133 + Math.sin(t * 0.27 + i) * 0.12;
        c.parts.head.rotation.x = 0.021 + 0.049 * Math.sin(1.55 * t + i);
        const speaking = i < 2 && Math.sin(t * 1.18 + i * Math.PI) > 0.24;
        c.mouth?.(speaking ? 0.48 + 0.33 * Math.sin(t * 14) : 0);
        const gesture = i < 2 ? Math.max(0, Math.sin(t * 1.18 + i * Math.PI)) ** 2 : 0;
        c.parts.elbowR.rotation.x = 0.81 + gesture * 0.64;
        c.parts.armR.rotation.x = 0.24 + gesture * 0.12;
      }
    },
  };
}
