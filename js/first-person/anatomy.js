// Millimetres in the right hand's frame. Y runs from little finger to index,
// +X through the back of the hand. The wheel passes through the origin.
// Every pose uses the same rings, including the nail beds and joint folds.
import * as THREE from 'three';
import { cabinMaterial } from '../cabin-light.js';

export const WRIST = new THREE.Vector3(0.012, -0.006, 0.078);

function surface() {
  const pos = [],
    color = [],
    indices = [];
  function tube(n, rows, sample, reverse = false) {
    const base = pos.length / 3;
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < n; i++) {
        const [x, y, z, shade, flush = 0] = sample(j, (i * Math.PI * 2) / n, i);
        pos.push(x * 0.001, y * 0.001, z * 0.001);
        color.push(shade * (1 + 0.07 * flush), shade * (1 - 0.12 * flush), shade * (1 - 0.085 * flush));
        if (!j) continue;
        const a = base + (j - 1) * n + i,
          b = base + (j - 1) * n + ((i + 1) % n);
        if (reverse) indices.push(a, b, a + n, b, b + n, a + n);
        else indices.push(a, a + n, b, b, a + n, b + n);
      }
  }
  function finish() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
  }
  return { tube, finish };
}

// Centreline from the web through MCP, PIP and DIP to the fingertip.
// Transport the section along the curve. A fixed world-space ellipse
// would flatten out at the tightest part of a curled knuckle.
function digit(shape, points, width, thumb) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const axis = thumb ? new THREE.Vector3(0.25, 1, -0.38).normalize() : new THREE.Vector3(0, 1, 0);
  const rows = [
    [0, 0.83, 0.68],
    [0.14, 1.08, 0.94],
    [0.24, 1.13, 1.03],
    [0.3, 1, 0.97],
    [0.425, 0.92, 0.95],
    [0.467, 0.99, 1],
    [0.49, 1.01, 0.84],
    [0.51, 1.05, 1],
    [0.54, 1, 0.94],
    [0.62, 0.86, 0.98],
    [0.7, 0.84, 0.97],
    [0.735, 0.9, 0.82],
    [0.76, 0.94, 0.98],
    [0.79, 0.86, 0.92],
    [0.85, 0.85, 1],
    [0.91, 0.83, 1],
    [0.96, 0.68, 0.99],
    [0.99, 0.39, 0.98],
    [1, 0.015, 0.96],
  ].map(([t, r, c]) => {
    const tangent = curve.getTangent(t);
    const dorsal = new THREE.Vector3().crossVectors(tangent, axis).normalize();
    if (thumb) dorsal.negate();
    const across = new THREE.Vector3().crossVectors(dorsal, tangent);
    return { p: curve.getPoint(t), dorsal, across, r: r * width, c };
  });
  const point = new THREE.Vector3();
  shape.tube(12, rows.length, (j, a) => {
    const { p, dorsal, across, r, c } = rows[j];
    const top = Math.cos(a),
      side = Math.sin(a);
    const nail = j >= 14 && j <= 16 && top > 0.8;
    point
      .copy(p)
      .addScaledVector(dorsal, r * top * (nail ? 1.06 : 1))
      .addScaledVector(across, r * side * 0.94);
    const shade = c * (0.83 + 0.14 * top - 0.12 * side * side) * (nail ? 1.59 : 1);
    return [point.x, point.y, point.z, shade, nail ? -0.8 : j < 3 || j > 13 ? 0.85 : 0.45];
  });
}

function hand(pose) {
  const shape = surface();
  const closed = pose === 'fist',
    loose = pose === 'rest',
    wide = pose === 'release' || pose === 'slide';
  const trigger = pose === 'trigger',
    wheel = pose === 'wheel' || pose === 'slide';
  const phone = pose === 'phone', key = pose === 'key';
  const handle = pose === 'grip' || trigger || wheel || wide || phone || key;
  // Wrist bones, heel, thenar eminence, metacarpals and scalloped knuckles.
  const knuckle = handle ? 30 : 17;
  const palm = [
    [96, 12, -6, 0, 0, 0.51],
    [89, 12, -6, 21, 30, 0.63],
    [77, 12, -6, 22, 31, 0.85],
    [73, 12, -6, 21, 31, 0.76],
    [69, 12, -5, 21, 32, 0.98],
    [58, 13, -4, 23, 36, 1],
    [45, 16, -3, 23, 40, 1],
    [32, handle ? 22 : 17, -2, 20, 42, 1],
    [19, handle ? 29 : 17, -1, 15, 43, 1],
    [8, knuckle, 0, 14, 43, 1],
    [0, knuckle, 0, 13, 42, 1.04],
    [-5, knuckle, 0, 10, 40, 0.98],
    [-8, knuckle, 0, 3, 36, 0.86],
    [-8, knuckle, 0, 0, 0, 0.8],
  ];
  shape.tube(40, palm.length, (j, a) => {
    const [z, x, y, w, h, shade] = palm[j],
      u = Math.cos(a),
      v = Math.sin(a);
    const edge = Math.pow(Math.abs(v), 3);
    const fingerY = h * v;
    const tendon = Math.cos((fingerY - 10) * 0.307);
    const back = Math.max(u, 0) * Math.min(1, j / 6);
    const bumps = back * (j >= 9 ? 2.4 : 1.14) * tendon;
    const heel = j > 3 && j < 8 ? Math.max(0, -u) * v * 5 : 0;
    return [
      x + w * u * (1 + 0.47 * v * v) + bumps - heel,
      y + fingerY,
      z + Math.max(0, j - 7) * (0.92 * edge - 1.1 * v - 0.4 * tendon),
      shade * (0.85 + 0.133 * u + back * tendon * 0.083),
      j >= 9 ? 0.9 : 0.15,
    ];
  });
  for (let i = 0; i < 4; i++) {
    const y = [30, 10, -10, -28][i],
      r = [11.7, 11.7, 10.9, 9.6][i];
    const d = [-2, -3, 0, 6][i],
      spread = (1.5 - i) * 3;
    let joints;
    if (closed)
      joints = [
        [15, -6],
        [-12, -7],
        [-18, 14],
        [-4, 23],
      ];
    else if (loose)
      joints = [
        [17, -5],
        [5 - i * 3, -37 + i],
        [-17 - i * 2, -43 + i * 4],
        [-31, -35 + i * 6],
      ];
    else if (key)
      // Pad of the index against the fob. Curl the other three fingers
      // under it, leaving the blade clear beyond the first knuckle.
      joints = i === 0
        ? [[31,-5],[29,-31],[20,-48],[18,-34]]
        : [[30,-5],[14,-24],[-9,-19],[-15,-3]];
    else if (phone)
      joints = [
        [32,-5],
        [17,-24],
        [-8,-26],
        [-34+i*3,-24],
      ];
    else if (trigger && !i)
      joints = [
        [33, -4],
        [29, -37],
        [8, -54],
        [-4, -48],
      ];
    else if (wide)
      joints = [
        [32, -5],
        [30, -40],
        [17, -61],
        [1, -70],
      ];
    else
      joints = [
        [30, -6],
        [6, -32],
        [-20, -23],
        [-28, -5],
      ];
    const points = [[knuckle - 1, y * 0.91, 14 + d]];
    for (let k = 0; k < 4; k++) {
      const [x, z] = joints[k];
      const s = wide || loose ? spread * k * 0.72 : -y * k * 0.017;
      points.push([x + (trigger ? 2 : 0), y + s - (trigger && !i ? 8 : 0), z + d * (1 + k * 0.13)]);
    }
    digit(shape, points, r, false);
  }
  let thumb;
  if (closed)
    thumb = [
      [1, 12, 56],
      [-7, 27, 35],
      [-19, 31, 18],
      [-30, 16, 6],
      [-30, -5, 2],
    ];
  else if (key)
    thumb = [[9,12,54],[-5,29,30],[-18,40,9],[-21,42,-19],[-18,37,-49]];
  else if (phone)
    thumb = [
      [9,12,54],
      [1,26,38],
      [-9,33,23],
      [-20,31,15],
      [-31,24,12],
    ];
  else if (loose)
    thumb = [
      [1, 12, 53],
      [-5, 31, 34],
      [-14, 43, 12],
      [-22, 44, -11],
      [-25, 38, -27],
    ];
  else if (wide)
    thumb = [
      [6, 12, 56],
      [-6, 31, 40],
      [-24, 48, 30],
      [-42, 56, 22],
      [-54, 58, 14],
    ];
  else
    thumb = [
      [9, 12, 54],
      [2, 27, 37],
      [-15, 38, 26],
      [-24, 51, 13],
      [-26, 59, -4],
    ];
  digit(shape, thumb, 14.4, true);
  const g = shape.finish();
  if (wheel) {
    // Drop the heel below the grip without tilting the finger joints off the rim.
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = THREE.MathUtils.smoothstep(p.getZ(i), 0.022, 0.092);
      p.setXY(i, p.getX(i) + 0.016 * t, p.getY(i) - 0.042 * t);
    }
    g.computeVertexNormals();
  }
  return g;
}

// One indexed draw per hand, no bone or geometry allocation during animation.
export function handGeometry() {
  const g = hand('rest');
  for (const pose of ['fist', 'grip', 'release', 'trigger', 'wheel', 'slide', 'phone', 'key']) {
    const target = hand(pose);
    for (const attr of ['position', 'normal']) {
      const a = target.attributes[attr];
      a.name = pose;
      (g.morphAttributes[attr] ??= []).push(a);
    }
  }
  return g;
}

// The wrist enters the ribbed cuff. Irregular folds taper off towards
// the elbow where the two sleeves meet. Z along the forearm, from wrist.
export function sleeveGeometry(upper = false) {
  const s = surface();
  const profile = upper
    ? [
        [-48, 0, 0.6],
        [-37, 38, 0.78],
        [-14, 55, 0.91],
        [18, 57, 0.95],
        [72, 59, 1],
        [134, 64, 0.96],
        [220, 66, 1],
        [280, 69, 0.9],
        [310, 51, 0.7],
        [328, 0, 0.7],
      ]
    : [
        [-4, 0, 0.4],
        [-7, 31, 0.57],
        [-6, 36, 0.84],
        [-3, 38, 1],
        [1, 38, 0.86],
        [4, 38, 1],
        [33, 40, 0.89],
        [35, 41, 0.63],
        [37, 45, 0.8],
        [42, 50, 1.07],
        [49, 51, 1],
        [61, 48, 0.85],
        [65, 46, 0.63],
        [76, 52, 0.97],
        [97, 54, 1],
        [106, 52, 0.88],
        [119, 53, 0.95],
        [159, 56, 1],
        [191, 57, 1],
        [214, 54, 0.85],
        [226, 56, 0.92],
        [251, 57, 1],
        [275, 54, 0.92],
        [301, 38, 0.88],
        [315, 0, 0.8],
      ];
  s.tube(
    upper ? 16 : 32,
    profile.length,
    (j, a, i) => {
      const [z, r, c] = profile[j],
        rib = !upper && j < 8;
      const fold = Math.sin(a * 3 + z * 0.035) + 0.6 * Math.cos(5 * a + 0.03 * z);
      const f = rib ? 0 : fold * Math.min(1, r / 35);
      const radius = r + (rib ? (i % 2 ? 0.42 : -0.42) : 1.6 * f);
      const seam = i === 1 ? 0.75 : 1;
      return [
        Math.cos(a) * radius * 0.93,
        Math.sin(a) * radius,
        z + 5 * f,
        c * seam * (rib ? (i % 2 ? 0.91 : 0.64) : 1 + f * 0.08),
      ];
    },
    true,
  );
  return s.finish();
}

// The pocket mouth runs diagonally down the outer thigh. Fold the fabric
// back underneath the lip to leave a dark opening and a raised double seam.
function pocket(shape,side) {
  const rows=[[-99,-2,.6],[-94,3,.84],[-90,5,.96],[-86,4,.72],[-81,5,.89],
    [-32,7,.82],[-15,9,.85],[-11,10,.53],[-8,10,1.08],[-4,11,.72],
    [0,12,1.14],[2,11,.86],[3,4,.24],[8,-4,.17]];
  shape.tube(28,rows.length,(j,a,i)=>{
    const [offset,r,shade]=rows[j];
    const f=i<=14 ? i/14 : (28-i)/14, angle=.13+f*1.36;
    const z=-210+f*90+offset;
    const d=i>14 ? -12 : i===0 || i===14 ? -3 : r;
    const taper=Math.max(0,Math.min(1,(-z-140)/140));
    return [side*(92-.072*z+(90+d-6*taper)*Math.cos(angle)),
      -525+(82+d-8*taper)*Math.sin(angle),z,shade*(i===1 || i===13 ? .67 : 1)];
  },side>0);
}

// Looking down and sideways from a seat exposes the shoulder sockets.
// Continue the same cloth into the torso, thighs and bent knees. Keep
// the neckline behind the near plane and the knees below the bottom rim.
export function seatedBody() {
  const shape = surface();
  const chest = [
    [-165, 0, 0, 60, 0.53],
    [-182, 132, 68, 65, 0.66],
    [-208, 182, 115, 58, 0.81],
    [-245, 186, 124, 54, 1],
    [-300, 171, 122, 45, 0.93],
    [-380, 159, 115, 38, 0.96],
    [-407, 163, 116, 29, 0.82],
    [-429, 158, 113, 28, 0.76],
    [-440, 162, 117, 25, 0.94],
    [-478, 169, 121, 22, 0.95],
    [-498, 163, 111, 20, 0.62],
    [-526, 0, 0, 20, 0.53],
  ];
  shape.tube(
    32,
    chest.length,
    (j, a, i) => {
      const [y, w, d, z, c] = chest[j];
      const fold = Math.cos(5 * a + 0.03 * y);
      return [w * Math.cos(a), y + fold * 4, z + d * Math.sin(a), c * (i === 24 ? 0.63 : 1 + 0.07 * fold)];
    },
    true,
  );
  const thigh = [
    [-505, -699, 0, 0],
    [-494, -620, 53, 70],
    [-469, -566, 71, 71],
    [-445, -543, 77, 64],
    [-410, -535, 78, 62],
    [-390, -538, 75, 61],
    [-369, -539, 76, 65],
    [-345, -530, 80, 66],
    [-257, -525, 84, 75],
    [-140, -525, 90, 82],
    [35, -525, 94, 83],
    [121, -525, 0, 0],
  ];
  for (const side of [-1, 1])
    shape.tube(
      18,
      thigh.length,
      (j, a, i) => {
        const [z, y, w, h] = thigh[j];
        const f = Math.cos(a * 4 + z * 0.04);
        return [
          side * (92 - 0.072 * z) + w * Math.cos(a),
          y + h * Math.sin(a) + 2 * f,
          z + 4 * f,
          i === 0 || j === 5 ? 0.66 : 0.9 + 0.07 * f,
        ];
      },
      true,
    );
  for (const side of [-1,1]) pocket(shape,side);
  const geo = shape.finish();
  const shade = geo.attributes.color.array.slice();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.98 }));
  cabinMaterial(mesh.material);
  const tint = new THREE.Color();
  let body;
  return {
    mesh,
    fit(seat, cit) {
      mesh.position.copy(seat);
      if (cit === body) return;
      body = cit;
      const attr = geo.attributes.color;
      tint.set(cit.clothes?.coat?.color ?? cit.clothes?.tee?.color ?? cit.avatar?.meta?.top ?? cit.look.jacket ?? 0x455469);
      for (let i = 0; i < attr.count; i++) {
        if (i === chest.length * 32) tint.set(cit.clothes?.legs?.color ?? cit.avatar?.meta?.bottom ?? cit.look.pants ?? 0x353943);
        const q = shade[3 * i];
        attr.setXYZ(i, tint.r * q, tint.g * q, tint.b * q);
      }
      attr.needsUpdate = true;
    },
  };
}
