import * as T from 'three';
import { fixtures, curtainZ } from './fitting-walk.js';
import { storeColors, lettering, paint } from './boutique-sign.js';

function boards(g, w, h) {
  let seed = 58587;
  function rand() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  g.fillStyle = '#775f4d';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 16; i++)
    for (let j = -1; j < 2; j++) {
      const x = i * 64,
        z = j * 512 + (i % 3) * 171;
      g.fillStyle = 'hsl(' + (27 + rand() * 6) + ' 35% ' + (58 + rand() * 14) + '%)';
      g.fillRect(x + 1, z + 1, 63, 511);
      g.fillStyle = '#fff5d651';
      g.fillRect(x + 1, z + 1, 2, 511);
      for (let n = 0; n < 65; n++) {
        const u = x + rand() * 64,
          a = z + rand() * 360;
        g.beginPath();
        g.moveTo(u, a);
        g.quadraticCurveTo(u + rand() * 8 - 4, a + 80, u, a + rand() * 230);
        g.strokeStyle = rand() < 0.5 ? '#4627121f' : '#fff4dd30';
        g.lineWidth = 0.2 + rand() * 1.7;
        g.stroke();
      }
    }
}

function tee() {
  const shape = new T.Shape();
  for (const [x, y] of [
    [-0.065, 0.33],
    [-0.215, 0.283],
    [-0.345, 0.088],
    [-0.24, 0.037],
    [-0.193, 0.095],
    [-0.208, -0.32],
    [0.208, -0.32],
    [0.193, 0.095],
    [0.24, 0.037],
    [0.345, 0.088],
    [0.215, 0.283],
    [0.065, 0.33],
  ])
    if (!shape.curves.length && x === -0.065) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  shape.quadraticCurveTo(0, 0.222, -0.065, 0.33);
  const geo = new T.ExtrudeGeometry(shape, {
    depth: 0.052,
    bevelSegments: 2,
    bevelThickness: 0.012,
    bevelSize: 0.012,
  });
  geo.translate(0, 0, -0.026);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i);
    p.setZ(i, p.getZ(i) + Math.sin(54 * x + y * 1.7) * 0.01 * (0.4 - y));
  }
  geo.computeVertexNormals();
  return geo;
}

// Static props batch by geometry, including the hangers, price tags and all
// wall shelving. Texture/material ownership stops at this group's boundary.
export function decorate(scene, name) {
  const root = new T.Group();
  scene.add(root);
  const { ink, paper, velvet } = storeColors(name);
  const dark = ['New Yorker', 'Sinsay', 'Takko Fashion'].includes(name);
  const metal = 0x332f2b,
    white = 0xf5ebdd,
    oak = dark ? 0x755038 : 0xae7951,
    brass = 0xbb8950;
  const palette = dark
    ? [0x28282a, 0x787777, 0xece6da, 0xab443a, 0x503339, 0x252326, 0x46688a, 0x534c3e]
    : [0xece0ca, 0xbc653b, 0x263953, 0x728278, 0x92353b, 0x252326, 0x718da6, 0xc0a482];
  const geometries = {
    box: new T.BoxGeometry(),
    rod: new T.CylinderGeometry(0.5, 0.5, 1, 16),
    round: new T.SphereGeometry(0.5, 12, 10),
    shirt: tee(),
  };
  const groups = {},
    matrix = new T.Object3D();
  function add(shape, x, y, z, w, h, d, c, ry = 0, rz = 0, rx = 0) {
    matrix.position.set(x, y, z);
    matrix.scale.set(w, h, d);
    matrix.rotation.set(rx, ry, rz, 'YXZ');
    matrix.updateMatrix();
    (groups[shape] ??= []).push([matrix.matrix.clone(), new T.Color(c)]);
  }
  const box = (...a) => add('box', ...a),
    rod = (...a) => add('rod', ...a),
    ball = (...a) => add('round', ...a);
  const neon = new T.MeshBasicMaterial({ color: 0xfff5df, toneMapped: false });
  function plane(x, y, z, w, h, map, angle = 0, floor = false, lit = false) {
    const mat = map ? new (lit ? T.MeshBasicMaterial : T.MeshStandardMaterial)({ map, toneMapped: !lit }) : neon;
    const m = new T.Mesh(new T.PlaneGeometry(w, h), mat);
    m.rotation.set(floor ? -Math.PI / 2 : 0, angle, 0, 'YXZ');
    m.position.set(x, y, z);
    root.add(m);
    m.receiveShadow = !lit;
    return m;
  }
  const sign = (label, x, y, z, width, angle = 0, fg = ink, bg = paper, size) =>
    plane(x, y, z, width, width / 4.8, lettering(label, fg, bg, size), angle, false, true);
  const wood = paint(1024, 1024, boards);
  wood.wrapS = wood.wrapT = T.RepeatWrapping;
  wood.repeat.set(3.2, 3.8);
  plane(0, 0, 0.4, 11.6, 16.3, wood, 0, true);
  const shade = paint(128, 128, (g) => {
    const f = g.createRadialGradient(64, 64, 5, 64, 64, 64);
    f.addColorStop(0, '#1c120fc9');
    f.addColorStop(0.64, '#2016115e');
    f.addColorStop(1, '#23141000');
    g.fillStyle = f;
    g.fillRect(0, 0, 128, 128);
  });
  const shadowMat = new T.MeshBasicMaterial({
    map: shade,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  function spot(x, z, w, d) {
    const mesh = new T.Mesh(new T.PlaneGeometry(w, d), shadowMat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.012, z);
    root.add(mesh);
    return mesh;
  }
  for (const f of fixtures) spot(f.x, f.z, f.w * 1.65, f.d * 1.5);
  for (const s of [-1, 1]) {
    box(s * 5.61, 1.9, 0, 0.2, 3.8, 15, 0xe3d7c6);
    box(s * 5.48, 0.08, 0, 0.1, 0.16, 15, metal);
    box(s * 3.13, 1.85, -5.65, 4.62, 3.7, 0.3, dark ? 0x564f49 : 0xe0d4c4);
    box(s * 2.85, 0.08, -5.45, 4.06, 0.16, 0.12, metal);
  }
  box(0, 1.9, -7.2, 12, 3.8, 0.18, 0xc4a992);
  box(0, 3.66, 0, 11.8, 0.2, 15, dark ? 0x403939 : 0xd7cec0);
  // Ceiling tracks, recessed strip lights and adjustable cans.
  for (const x of [-4.3, -1.55, 1.55, 4.3]) {
    box(x, 3.51, 0, 0.067, 0.1, 14, metal);
    for (let i = 0; i < 7; i++) {
      const z = 5.8 - i * 1.85;
      rod(x, 3.39, z, 0.053, 0.18, 0.053, metal);
      rod(x, 3.25, z, 0.167, 0.236, 0.167, metal, 0, -0.23 * Math.sign(x));
      rod(x - 0.025 * Math.sign(x), 3.14, z, 0.14, 0.026, 0.14, 0xffefc9, 0, -0.23 * Math.sign(x));
    }
  }
  for (const x of [-3, 0, 3])
    for (let i = 0; i < 4; i++) plane(x, 3.55, 4.6 - i * 3.1, 0.145, 2.38, null, 0, true).rotation.x = Math.PI / 2;

  function top(x, z, y, c, a = 0, tag = true) {
    const sn = Math.sin(a),
      cs = Math.cos(a);
    rod(x, y + 0.383, z, 0.018, 0.14, 0.018, brass);
    for (const s of [-1, 1])
      box(x + s * cs * 0.098, y + 0.32, z - s * sn * 0.098, 0.21, 0.03, 0.021, oak, a, -s * 0.35);
    add('shirt', x, y, z, 1, 1, 1, c, a);
    if (tag) {
      rod(x + 0.054 * sn, y + 0.213, z + 0.054 * cs, 0.006, 0.136, 0.006, metal);
      box(x + 0.062 * sn, y + 0.138, z + 0.062 * cs, 0.057, 0.086, 0.009, white, a, -0.08);
      box(x + 0.068 * sn, y + 0.134, z + 0.068 * cs, 0.039, 0.015, 0.006, metal, a, -0.08);
    }
  }
  function denim(x, z, y, c) {
    rod(x, y - 0.04, z, 0.018, 0.12, 0.018, brass);
    box(x, y - 0.091, z, 0.39, 0.019, 0.019, metal);
    box(x, y - 0.239, z, 0.358, 0.248, 0.085, c);
    box(x, y - 0.125, z, 0.356, 0.037, 0.093, c);
    for (const s of [-1, 1]) {
      box(x + s * 0.116, y - 0.112, z + 0.044, 0.026, 0.067, 0.025, brass);
      box(x + s * 0.095, y - 0.653, z, 0.155, 0.656, 0.077, c, 0, s * 0.035);
      box(x + s * 0.106, y - 0.97, z, 0.153, 0.045, 0.089, 0x70849a);
    }
    box(x + 0.128, y - 0.154, z + 0.05, 0.073, 0.047, 0.01, oak);
  }
  function pile(x, z, y, c, n = 4) {
    for (let i = 0; i < n; i++) {
      const a = i * 0.058 - 0.072;
      box(x, y + 0.042 + i * 0.082, z, 0.388, 0.079, 0.375, c, a);
      box(x + Math.sin(a) * 0.176, y + 0.041 + i * 0.082, z + 0.176, 0.36, 0.059, 0.052, c, a);
      box(x + 0.102, y + 0.042 + i * 0.082, z + 0.208 - 0.1 * a, 0.048, 0.03, 0.009, white, a);
    }
  }
  for (const s of [-1, 1]) {
    const a = (-s * Math.PI) / 2;
    for (let j = 0; j < 4; j++) {
      const z = -3.48 + 2.68 * j;
      const x = s * 5.14;
      box(s * 5.41, 1.46, z, 0.12, 2.92, 2.58, j % 2 ? 0xb2835f : 0xc9ae91);
      for (const k of [-1, 1]) box(x, 0.98, z + 1.24 * k, 0.05, 2, 0.05, metal);
      for (const h of [0.18, 1.96]) box(x, h, z, 0.69, 0.07, 2.55, oak);
      box(x, 1.67, z, 0.035, 0.038, 2.43, metal);
      for (let i = 0; i < 18; i++) {
        const v = z - 1.024 + i * 0.12;
        if (j === 0) denim(x, v, 1.67, [0x3c495e, 0x2d303c, 0x62718a][Math.floor(i / 6)]);
        else top(x, v, 1.22, palette[(Math.floor(i / 5) + 2 * j + (s + 1)) % 8], 0.12, false);
      }
      for (let i = -2; i <= 2; i++) pile(x, z + i * 0.477, 1.995, palette[(j * 2 + 3 + i) % 8], 3 + (i % 2));
      sign(['DENIM', 'BASICS', 'SPORT', 'OUTDOOR'][j], s * 5.31, 2.68, z, 1.47, a, '#302b26', '#efe5d7', 57);
      spot(x, z, 1.6, 3.47);
    }
    // Entry, electronic security gates and branded welcome mat
    box(s * 1.19, 0.07, 5.75, 0.28, 0.13, 0.64, metal);
    for (const q of [-1, 1]) box(s * 1.19, 0.74, 5.75 + 0.239 * q, 0.061, 1.43, 0.055, 0xaaa79f);
    box(s * 1.19, 1.45, 5.75, 0.061, 0.05, 0.534, metal);
    box(s * 1.19, 1.26, 5.75, 0.074, 0.27, 0.54, 0x4c4845);
  }
  plane(0, 0.008, 5.83, 2.92, 1.23, lettering(name, '#dacbb7', '#373536'), 0, true);
  for (const { x, z, type, w, d } of fixtures) {
    if (type === 'rail') {
      for (const side of [-1, 1]) {
        const u = x + 0.46 * side;
        for (const v of [z - 1.04, z + 1.04]) {
          box(u, 0.808, v, 0.042, 1.59, 0.042, metal);
          box(u, 0.044, v, 0.57, 0.07, 0.095, metal);
        }
        rod(u, 1.57, z, 0.043, 2.14, 0.043, brass, 0, 0, Math.PI / 2);
        for (let i = 0; i < 16; i++) {
          if (x < 0 && side < 0) denim(u, z - 0.91 + i * 0.121, 1.57, i % 8 < 4 ? 0x2d3850 : 0x718499);
          else
            top(
              u,
              z - 0.91 + i * 0.121,
              1.12,
              palette[(Math.floor(i / 4) + (x < 0 ? 1 : 3) + (side + 1)) % 8],
              0.08,
              i === 15,
            );
        }
      }
    } else if (type === 'table') {
      for (const a of [-1, 1])
        for (const b of [-1, 1]) box(x + a * 0.646, 0.44, z + 0.99 * b, 0.055, 0.82, 0.055, metal);
      box(x, 0.19, z, w - 0.19, 0.06, d - 0.26, oak);
      box(x, 0.829, z, w, 0.09, d, white);
      for (let i = -1; i <= 1; i++)
        for (let j = -2; j <= 2; j++) {
          const color = palette[(i + j + 4 + (x > 0 ? 3 : 0)) % 8];
          pile(x + i * 0.47, z + j * 0.447, 0.878, color, 4 - Math.abs(j));
        }
    } else if (type === 'cash') {
      box(x, 0.493, z + 0.57, w, 0.98, 0.79, 0x754836);
      for (let i = -18; i <= 18; i++) box(x + i * 0.068, 0.498, z + 0.98, 0.052, 0.96, 0.04, oak);
      box(x, 1, z + 0.61, w + 0.08, 0.086, 0.875, 0xe7d7bd);
      box(x, 0.13, z + 1, w, 0.045, 0.02, brass);
      box(x, 1.14, z + 0.59, 0.089, 0.215, 0.089, metal);
      box(x, 1.362, z + 0.62, 0.54, 0.367, 0.07, metal, 0, 0, -0.14);
      box(x, 1.362, z + 0.656, 0.43, 0.205, 0.02, 0x524e4b, 0, 0, -0.14);
      box(x - 0.43, 1.105, z + 0.895, 0.16, 0.081, 0.19, metal, 0, 0, 0.21);
      box(x - 0.43, 1.15, z + 0.9, 0.12, 0.02, 0.133, 0x84b7cb, 0, 0, 0.21);
      for (let i = 0; i < 3; i++) {
        const px = x + 0.79 + 0.074 * i,
          pz = z + 0.39 + i * 0.138;
        box(px, 1.28, pz, 0.394, 0.477, 0.13, 0xc8a27a);
        for (const s of [-1, 1]) rod(px + 0.081 * s, 1.563, pz, 0.012, 0.162, 0.012, metal);
        box(px, 1.636, pz, 0.174, 0.017, 0.017, metal);
        sign(name, px, 1.319, pz + 0.069, 0.343, 0, '#49362d', '#cfac88');
      }
      sign(name, x, 2.3, -5.475, 2.97);
      sign('POKLADNA', x + 0.6, 0.66, z + 1.02, 1.1, 0, '#fff4e3', '#38332e', 66);
    } else {
      box(x, 0.185, z, 1.87, 0.33, 0.79, 0x553826);
      for (let i = -1; i <= 1; i++) box(x + i * 0.601, 0.411, z, 0.587, 0.155, 0.808, 0xb7744f);
    }
  }
  // Outfit on the slatted display between the changing rooms and the till.
  for (let i = 0; i < 14; i++) box(1.05 + i * 0.078, 1.38, -5.465, 0.056, 2.73, 0.062, oak);
  sign('NOVÁ KOLEKCE', 1.55, 2.39, -5.397, 1.074, 0, paper, ink, 62);
  top(1.555, -5.27, 1.72, white);
  box(1.555, 1.765, -5.21, 0.396, 0.095, 0.013, velvet);
  denim(1.555, -5.32, 1.449, 0x384353);
  box(1.55, 0.392, -5.294, 1.075, 0.068, 0.37, oak);
  for (const [x, z] of [
    [-2.27, -4.75],
    [-4.34, 5.31],
    [4.32, 5.31],
  ]) {
    rod(x, 0.25, z, 0.45, 0.5, 0.45, 0x986346);
    rod(x, 0.503, z, 0.47, 0.055, 0.47, 0xd09065);
    rod(x, 0.53, z, 0.413, 0.023, 0.413, 0x3f3028);
    for (let k = 0; k < 23; k++) {
      const a = k * 2.4,
        r = (k % 7) * 0.042;
      ball(
        x + Math.sin(a) * r,
        0.88 + 0.12 * Math.cos(k),
        z + Math.cos(a) * r,
        0.144,
        0.92,
        0.058,
        k % 3 ? 0x395439 : 0x748649,
        a,
        0,
        r * 3.8,
      );
    }
    spot(x, z, 1.09, 0.92);
  }
  // Lit fitting-room surround, hooks, stool and a second closed cubicle.
  for (const cx of [0, -3.94]) {
    for (const s of [-1, 1]) {
      box(cx + s * 0.87, 1.43, -6.18, 0.13, 2.86, 1.96, oak);
      box(cx + s * 0.87, 1.37, -5.255, 0.115, 2.74, 0.19, 0x6a4834);
      box(cx + s * 0.868, 1.36, -5.153, 0.024, 2.65, 0.016, 0xffebc3);
    }
    box(cx, 2.89, -5.34, 1.91, 0.54, 0.4, 0x4a372f);
    rod(cx, 2.56, curtainZ, 0.042, 1.73, 0.042, brass, 0, Math.PI / 2);
    sign(cx ? '02' : '01   /   KABINKY', cx, 2.89, -5.132, 1.77, 0, '#fff4dc', '#4a372f', 68);
    box(cx, 0.25, -6.85, 1.33, 0.435, 0.387, oak);
    for (const s of [-1, 1]) rod(cx + s * 0.43, 1.66, -6.99, 0.049, 0.156, 0.049, brass, 0, 0, Math.PI / 2);
  }
  box(0, 0.005, -4.21, 2.58, 0.01, 2.07, 0x7d614f);
  box(0, 0.012, -4.21, 2.48, 0.008, 1.96, 0xab8764);
  box(0, 0.018, -4.21, 2.41, 0.006, 1.89, 0x856c60);
  const actorShadow = spot(0, -4, 1.16, 0.74);
  actorShadow.position.y = 0.024;
  for (const [shape, items] of Object.entries(groups)) {
    const mesh = new T.InstancedMesh(
      geometries[shape],
      new T.MeshStandardMaterial({ roughness: 0.82 }),
      items.length,
    );
    items.forEach(([m, c], i) => {
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c);
    });
    mesh.receiveShadow = mesh.castShadow = true;
    root.add(mesh);
  }
  return { root, actorShadow, velvet };
}
