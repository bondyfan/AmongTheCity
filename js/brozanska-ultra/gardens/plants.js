import { InstancedMesh, Object3D } from 'three';
import { rng } from '../../seeded.js';
import { Batch, paint, pos, shift, up } from './geometry.js';
import { edge } from './frontage.js';

const turn = Math.PI * 2;
const offset = (a, r, h) => pos(Math.cos(a) * r, h, Math.sin(a) * r);
const bud = (p, a, r, h) => offset(a, r, h).add(p);

// A spur and a lateral, each with alternate petioles. The near mesh has
// separate normals at the shoulders, the rib and the downturned tip.
// Beyond 17 m a leaf is only a few pixels long. Keep the same tips,
// angles and projected area with one triangle and omit subpixel stems.
export function shoots() {
  const mesh = new Batch(),
    far = new Batch(),
    rand = rng(2337);
  for (const [root, axis] of [
    [pos(0, 0, 0), pos(0.039, 0.29, 0.034)],
    [pos(0.013, 0.096, 0.011), pos(-0.145, 0.128, -0.053)],
  ]) {
    mesh.rod(root, root.clone().add(axis), 0.0032, 0.0012, paint(0xaf894f), 3);
    for (let j = 0; j < 7; j++) {
      const t = (j + 1) / 7;
      const base = root.clone().addScaledVector(axis, t);
      const a = j * 2.39 + rand() * 0.28;
      const dir = offset(a, 1, rand() * 0.62 + t * 0.91 - 0.63).normalize();
      const right = offset(a + Math.PI / 2, 1, 0).applyAxisAngle(dir, (rand() - 0.5) * 1.24);
      const n = right.clone().cross(dir).normalize();
      const len = (0.119 + rand() * 0.027) * (1 - 0.27 * t * t);
      const color = paint(0xe4f6c6, 0.64 + 0.24 * t + rand() * 0.17);
      const i = mesh.positions.length / 3;
      for (const [x, v, fold, k] of [
        [0, 0, 0, 0.49],
        [-1, 0.39, 0.066, 0.83],
        [0, 0.41, 0.154, 1],
        [1, 0.39, 0.066, 0.75],
        [-0.65, 0.71, 0.023, 0.88],
        [0.65, 0.71, 0.023, 0.99],
        [0, 1, -0.12, 1.22],
      ]) {
        const p = base
          .clone()
          .addScaledVector(dir, len * v)
          .addScaledVector(right, len * x * 0.297)
          .addScaledVector(n, len * fold);
        const normal = n
          .clone()
          .addScaledVector(right, 0.37 * x)
          .addScaledVector(dir, v - 0.27)
          .normalize();
        mesh.vertex(p, normal, color, x, v, k);
      }
      mesh.indices.push(
        i,
        i + 2,
        i + 1,
        i,
        i + 3,
        i + 2,
        i + 1,
        i + 2,
        i + 4,
        i + 2,
        i + 3,
        i + 5,
        i + 4,
        i + 2,
        i + 6,
        i + 2,
        i + 5,
        i + 6,
      );
      const shoulder = base.clone().addScaledVector(dir, len * 0.092);
      const tip = base
        .clone()
        .addScaledVector(dir, len)
        .addScaledVector(n, -0.12 * len);
      const k = far.positions.length / 3;
      far.vertex(shoulder.clone().addScaledVector(right, -0.345 * len), n, color, -1, 0.09, 0.69);
      far.vertex(shoulder.addScaledVector(right, 0.345 * len), n, color, 1, 0.09, 0.72);
      far.vertex(tip, n, color, 0, 1, 1.19);
      far.indices.push(k, k + 1, k + 2);
    }
  }
  return { near: mesh.finish(), distant: far.finish() };
}

export function sprays(lot, shapes, skin) {
  const { buds, rand } = lot;
  const object = new Object3D();
  const leaves = new InstancedMesh(shapes.near, skin.leaves, buds.length);
  leaves.name = 'shoots';
  leaves.customDepthMaterial = skin.depth;
  leaves.castShadow = leaves.receiveShadow = true;
  for (let i = buds.length - 1; i >= 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [buds[j], buds[i]] = [buds[i], buds[j]];
    const { p, dir, size, color } = buds[i];
    object.position.copy(p);
    object.quaternion.setFromUnitVectors(up, dir);
    object.rotateY(rand() * turn);
    object.scale.setScalar(size);
    object.updateMatrix();
    leaves.setMatrixAt(i, object.matrix);
    leaves.setColorAt(i, color);
  }
  leaves.computeBoundingSphere();
  leaves.boundingSphere.radius += 0.06;
  return leaves;
}

function spray(lot, p, a, tilt, size, hex, light) {
  const dir = offset(a, Math.sin(tilt), Math.cos(tilt));
  lot.buds.push({ p, dir, size, color: paint(hex, light * (0.74 + 0.59 * lot.rand())) });
}

function apple(mesh, p, col) {
  const stem = shift(p, 0, -0.038, 0);
  mesh.rod(p, stem, 0.0024, 0.002, paint(0x51331c), 4);
  const c = shift(stem, 0, -0.032, 0);
  const lower = shift(c, 0, -0.036, 0);
  mesh.rod(stem, c, 0.023, 0.042, col, 7, true);
  mesh.rod(c, lower, 0.042, 0.024, col, 7, true);
}

// Sweep a single fluted trunk through the bend. The ridges broaden at the
// root collar so that the base meets the ground instead of standing on stilts.
function stock(lot, foot, size, phase) {
  const { wood } = lot;
  const rings = [
    [0, -0.116, 0, 0.213],
    [0, 0.055, 0, 0.164],
    [0.014, 0.18, -0.008, 0.132],
    [0.066, 0.5, -0.05, 0.112],
    [0.046, 0.71, -0.049, 0.101],
    [-0.016, 0.9, -0.028, 0.105],
    [-0.06, 1.14, 0.033, 0.116],
    [-0.053, 1.23, 0.04, 0.131],
    [-0.02, 1.34, 0.04, 0.052],
  ];
  const n = 20;
  const start = wood.positions.length / 3;
  const bark = paint(0x73614d);
  for (let j = 0; j < rings.length; j++) {
    const [x, y, z, r] = rings[j];
    const p = shift(foot, x * size, y * size, z * size);
    for (let i = 0; i < n; i++) {
      const a = phase + (turn * i) / n;
      const ridge = 0.65 * Math.cos(5 * a + y) + 0.35 * Math.cos(7 * a - 2 * y);
      const radius = size * r * (1 + ridge * (0.06 + 0.33 * Math.exp(-5 * Math.max(0, y))));
      const normal = offset(a + 0.13 * Math.sin(5 * a + y), 1, j < 3 ? 0.37 : 0.04).normalize();
      wood.vertex(bud(p, a, radius, 0), normal, bark, i / n, y, (0.86 + 0.25 * ridge) * (j < 2 ? 0.55 : 1));
      const k = start + j * n + i,
        l = start + j * n + ((i + 1) % n);
      if (j) wood.indices.push(k - n, k, l - n, l - n, k, l);
    }
  }
}

// Cup-trained fruit tree. Keep the low spreading scaffold and the cut
// leaders visible through the gaps in the canopy and in the winter pass.
export function orchard(lot, x, z, size, leaf, fruit = false) {
  const { wood, rand } = lot;
  const foot = pos(x, lot.ground(x, z), z);
  const branch = (a, b, r, t, n = 6) =>
    wood.rod(a, b, r * size, t * size, paint(0x73614e, 0.7 + rand() * 0.5), n, true);
  const bend = shift(foot, 0.046 * size, 0.71 * size, -0.049 * size);
  const fork = shift(foot, -0.053 * size, 1.23 * size, 0.04 * size);
  const phase = turn * rand();
  stock(lot, foot, size, phase);
  lot.post(foot, 0.162 * size, foot.y - 0.14, bend.y);
  lot.segment(bend, fork, 0.109 * size, bend.y - 0.03, fork.y + 0.08);
  for (let j = 0; j < 7; j++) {
    const a = phase + j * 2.4;
    branch(shift(foot, 0, 0.119 * size, 0), bud(foot, a, 0.39 * size, -0.072), 0.074, 0.015, 6);
    const inner = j >= 5,
      r = inner ? 0.46 : 1;
    const knee = bud(fork, a, (0.32 + rand() * 0.39) * r * size, (0.26 + rand() * 0.41) * size);
    const joint = bud(knee, a + 0.56, 0.61 * r * size, (inner ? 1.02 : 0.31 + rand() * 0.57) * size);
    branch(fork, knee, 0.075, 0.058, 9);
    branch(knee, joint, 0.058, 0.035, 8);
    lot.segment(fork, knee, 0.069 * size, fork.y - 0.06, knee.y + 0.056);
    lot.segment(knee, joint, 0.047 * size, knee.y - 0.044, joint.y + 0.034);
    for (let i = 0; i < 6; i++) {
      const az = a + i * 2.4;
      const from = i === 0 ? knee : joint;
      const tip = bud(from, az, (0.31 + rand() * 0.49) * size, (i === 0 ? 0.34 : 0.24 + rand() * 0.64) * size);
      const elbow = bud(from.clone().lerp(tip, 0.5), az + 1.6, 0.096 * size, -0.087 * size);
      branch(from, elbow, 0.026, 0.018);
      branch(elbow, tip, 0.019, 0.011, 5);
      for (let k = 0; k < 6; k++) {
        const theta = az + k * 2.39;
        const root = k < 2 ? elbow : tip;
        const p = bud(root, theta, size * (0.135 + rand() * 0.32), size * (rand() * 0.66 - 0.13));
        branch(root, p, 0.0085, 0.0029, 4);
        const light = 0.29 + (0.42 * (p.y - foot.y)) / (size * 4) + (0.24 * Math.hypot(p.x - x, p.z - z)) / size;
        spray(lot, p, theta, 0.46 + rand() * 1.34, size * (0.97 + rand() * 0.36), leaf, light);
        spray(lot, root.clone().lerp(p, 0.64), theta + 1.8, 0.4 + rand() * 1.64, size * 1.12, leaf, light * 0.83);
        if (fruit && rand() < 0.19) apple(lot.flowers, p, paint(rand() > 0.36 ? 0xd3542d : 0xf4b949));
      }
    }
  }
}

export function shrub(lot, x, z, h, r, leaf) {
  const { rand, wood } = lot;
  const root = pos(x, lot.ground(x, z) - 0.028, z);
  const bark = paint(0x71583e),
    n = Math.ceil(6 + r * 5);
  for (let i = 0; i < n; i++) {
    const a = i * 2.4,
      radius = r * Math.sqrt((i + 0.5) / n);
    const center = bud(root, a, 0.48 * radius, h * (0.35 + rand() * 0.18));
    wood.rod(root, center, 0.018, 0.009, bark, 5);
    for (let j = 0; j < 6; j++) {
      const b = a + rand() * 2.9 - 1.45;
      const end = bud(center, b, 0.47 * radius, h * (0.235 + rand() * 0.356 - (0.31 * radius) / r));
      wood.rod(center, end, 0.009, 0.0023, bark, 4);
      const k = 0.48 + rand() * 0.19 + Math.min(0.53, h * 0.24);
      spray(lot, end, b, rand() * 1.24, k, leaf, 0.67 + rand() * 0.6);
      spray(lot, center.clone().lerp(end, 0.52), b + 0.94, 1.25, k, leaf, 0.53 + rand() * 0.29);
    }
  }
  if (h > 0.9) lot.post(root, r * 0.35, root.y, root.y + h * 0.72);
}

export function bloom(mesh, p, hex, rand, size) {
  const axis = offset(rand() * turn, 0.6 + rand(), 1).normalize();
  const u = axis.clone().cross(up).normalize(),
    v = axis.clone().cross(u);
  const point = (a, r, h) =>
    p
      .clone()
      .addScaledVector(u, r * Math.cos(a) * size)
      .addScaledVector(v, r * Math.sin(a) * size)
      .addScaledVector(axis, h * size);
  for (let j = 0; j < 7; j++) {
    const a = (j * turn) / 7;
    const q = point(a, 0.79, 0.27 + rand() * 0.25);
    const center = point(a, 0.35, 0.08);
    const color = paint(hex, 0.86 + rand() * 0.33);
    mesh.face(p, point(a - 0.49, 0.76, 0.14), q, center, color, 0.44);
    mesh.face(p, center, q, point(a + 0.49, 0.76, 0.14), color, 0.44);
  }
  mesh.rod(p, point(0, 0, 0.26), 0.22 * size, 0.159 * size, paint(0xfac851), 5, true);
}

// The courtyard on the bend is cobbled. Set the roots in a low bed,
// with a course of old bricks just above the soil on all four sides.
export function planter(lot, from, to, start, end, depth) {
  const ground = (x, z) => lot.ground(x, z) + 0.103;
  const point = (u, v, rise) => {
    const x = from + (to - from) * u;
    const z = start + (end - start) * u + depth * (v - 0.5);
    return pos(x, ground(x, z) + rise, z);
  };
  const slab = (l, r, a, b, rise, color) => {
    const corners = [point(l, a, rise), point(l, b, rise), point(r, b, rise), point(r, a, rise)];
    lot.stone.slab(...corners, 0.162, color);
    lot.support(...corners);
  };
  const du = 0.091 / (to - from),
    dv = 0.091 / depth;
  const brick = (i) => paint(0x9a6f50, 0.94 + Math.sin(i * 3.78) * 0.18);
  const n = Math.round((to - from) / 0.267);
  for (let i = 0; i < n; i++) {
    const l = i / n,
      r = (i + 1) / n;
    slab(l, r, dv, 1 - dv, 0, paint(0x614735, 0.82 + Math.cos(i * 2.45) * 0.11));
    slab(l, r, 0, dv, 0.025, brick(i));
    slab(l, r, 1 - dv, 1, 0.025, brick(i + 3));
  }
  const m = Math.round((depth - 0.182) / 0.267);
  for (let j = 0; j < m; ++j) {
    const a = dv + (j / m) * (1 - 2 * dv),
      b = dv + ((j + 1) / m) * (1 - 2 * dv);
    slab(0, du, a, b, 0.025, brick(j));
    slab(1 - du, 1, a, b, 0.025, brick(j + 5));
  }
  return { ...lot, ground };
}

// Uneven ribbons of soil, rosettes at the edge, groups of taller perennials.
export function border(lot, from, to, side, colors, depth = 0.68) {
  const { stone, rand, flowers } = lot;
  const count = Math.ceil((to - from) * 3.1);
  const at = (x, d, h) => {
    const z = edge(x, side) + side * (0.21 + d);
    return pos(x, lot.ground(x, z) + h, z);
  };
  let a = at(from, 0.145, 0.055),
    b = at(from, depth + 0.19, 0.065);
  for (let i = 1; i <= count; i++) {
    const x = from + ((to - from) * i) / count;
    const c = at(x, 0.145, 0.055),
      d = at(x, depth + 0.12 + rand() * 0.113, 0.066);
    stone.slab(a, b, d, c, 0.142, paint(0x614934, 0.69 + rand() * 0.41));
    lot.support(a, b, d, c);
    a = c;
    b = d;
    const root = at(x - 0.14, 0.393 + rand() * (depth - 0.32), 0.063);
    const h = 0.52 + rand() * 0.376;
    const leaf = i % 3 === 0 ? 0x718442 : 0x507039;
    for (let j = 0; j < 8; j++)
      spray(lot, root, j * 2.4, rand() * 1.64, 0.53 + rand() * 0.56, leaf, 0.67 + rand() * 0.47);
    if (rand() < 0.09) continue;
    const color = colors[Math.floor((x - from) * 0.86) % colors.length];
    for (let j = 0; j < 6; j++) {
      const stem = bud(root, j * 2.4, 0.046 + 0.137 * rand(), h * (0.62 + rand() * 0.47));
      flowers.rod(root, stem, 0.005, 0.002, paint(0x587535), 4);
      spray(lot, root.clone().lerp(stem, 0.56), j * 2.4, 1.09, 0.64, leaf, 0.92);
      bloom(flowers, stem, color, rand, 0.046 + rand() * 0.039);
      if (j === 0 && x > 7 && x < 13 && side === 1) lot.perches.push(stem);
    }
  }
}
