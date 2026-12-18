import * as T from 'three';
import { Bag, boxAt } from './airliner-geom.js';
import { AIRLINER as A, WINDOW, ROW_Z } from './airliner-layout.js';

// A swept moulding. Each station is [half-width, half-height, depth, colour].
// Round corners with straight sides let the last station meet a rectangular hole.
export function mould(stations, radius, point = (x, y, d) => [x, y, d]) {
  const b = new Bag();
  const rings = stations.map(([w, h, depth, colour], j) => {
    const ring = [],
      r = Math.min(radius, w, h, j === stations.length - 1 ? 0.001 : Infinity);
    for (let k = 0; k < 4; k++)
      for (let i = 0; i <= 5; i++) {
        const t = ((k + i / 5) * Math.PI) / 2;
        const x = (k === 0 || k === 3 ? 1 : -1) * (w - r) + r * Math.cos(t);
        const y = (k < 2 ? 1 : -1) * (h - r) + r * Math.sin(t);
        ring.push(point(x, y, depth));
      }
    return { ring, colour };
  });
  for (let j = 1; j < rings.length; j++) {
    const a = rings[j - 1].ring,
      c = rings[j].ring,
      v = [];
    for (let i = 0; i < a.length; i++) {
      const n = (i + 1) % a.length;
      v.push(...a[i], ...c[i], ...c[n], ...a[i], ...c[n], ...a[n]);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(v, 3));
    b.add(g, rings[j - 1].colour);
  }
  return b.build();
}

export function portTrim(bag, side, z) {
  const w = WINDOW.width / 2,
    h = WINDOW.height / 2;
  const g = mould(
    [
      [w - 0.026, h - 0.023, 0.004, 0x263344],
      [w - 0.024, h - 0.021, 0.019, 0x75808a],
      [w - 0.019, h - 0.016, 0.024, 0xc0c8ce],
      [w - 0.008, h - 0.005, 0.048, 0xe9ebed],
      [w + 0.016, h + 0.019, 0.062, 0xf7f5f0],
      [w + 0.024, h + 0.027, 0.061, 0xb6bfc7],
      [w + 0.031, h + 0.034, 0.026, 0xd5dce1],
      [w + 0.042, h + 0.045, 0.013],
    ],
    WINDOW.radius,
    (x, y, d) => [side * (A.fuselageHalfWidth - A.lining - d), A.floorY + WINDOW.centreAbove + y, z + x * side]
  );
  // Colours are already linear in the mould.
  for (const [k, attr] of [
    ['pos', 'position'],
    ['nrm', 'normal'],
    ['col', 'color'],
  ])
    bag[k].push(...g.attributes[attr].array);
}

// Row numbers in a single atlas and a single draw. The labels face the aisle.
export function rowSigns() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d'),
    v = [],
    uv = [];
  ctx.textAlign = 'center';
  ROW_Z.forEach((z, i) => {
    const x = (i % 4) * 256,
      y = Math.floor(i / 4) * 64;
    ctx.fillStyle = '#192e49';
    ctx.fillRect(x, y, 256, 64);
    ctx.font = 'bold 44px sans-serif';
    ctx.fillStyle = i === 13 ? '#ffca57' : '#f5faff';
    ctx.fillText(String(i + 1), x + 128, y + 48);
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('A B C', x + 45, y + 39);
    ctx.fillText('D E F', x + 211, y + 39);
    for (const side of [-1, 1])
      for (const [a, b] of [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 0],
        [1, 1],
        [0, 1],
      ]) {
        v.push(side * 0.547, A.floorY + 1.65 + b * 0.082, z + side * (a - 0.5) * 0.32);
        uv.push((x + 1 + a * 254) / c.width, 1 - (y + 63 - b * 62) / c.height);
      }
  });
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(v, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return new T.Mesh(g, new T.MeshBasicMaterial({ map }));
}

export function lockers(bag) {
  for (const s of [-1, 1]) {
    const box = (x, y, z, w, h, d, c, tilt = 0) => {
      const g = new T.BoxGeometry(w, h, d).rotateZ(tilt * s).translate(s * x, A.floorY + y, z);
      bag.add(g, c);
    };
    box(1.05, 1.75, -0.1, 0.97, 0.4, 23.5, 0x6c7989);
    box(0.48, 1.92, -0.1, 0.1, 0.036, 23.6, 0xb5e0fd);
    box(0.19, 0.008, -0.15, 0.016, 0.009, 23.6, 0x9ba4ad);
    for (let i = 0; i < ROW_Z.length; i++) {
      const z = ROW_Z[i];
      if (!(i % 2)) {
        const d = (ROW_Z[i + 2] ?? z + 1.52) - z,
          mid = z + d / 2 - 0.38;
        box(0.582, 1.732, mid, 0.065, 0.336, d - 0.012, 0xd1d8dd);
        box(0.652, 1.56, mid, 0.073, 0.189, d - 0.012, 0x9ba8b5, 0.89);
        box(0.542, 1.8, mid, 0.021, 0.047, 0.236, 0x4d6074);
        box(0.527, 1.81, mid, 0.013, 0.024, 0.191, 0xbac7cd);
      }
      box(1.18, 1.52, z, 0.86, 0.06, 0.22, 0x8192a5);
      for (const x of [0.91, 1.17, 1.43]) {
        bag.add(new T.CylinderGeometry(0.047, 0.036, 0.022, 10).translate(s * x, A.floorY + 1.481, z), 0x445667);
        box(x, 1.484, z + 0.072, 0.082, 0.021, 0.033, 0xffefd4);
      }
      if (i === 13) box(0.209, 0.011, z, 0.035, 0.01, 0.68, 0xe8a543);
    }
    for (const z of [-14.45, -13.1, ...(s < 0 ? [12.26] : [])]) {
      for (const y of [0.5, 1.26, 1.68]) {
        box(0.297, y, z, 0.022, y === 0.5 ? 0.92 : 0.37, 1.28, 0x5b6876);
        for (const dz of [-0.314, 0.314]) {
          box(0.276, y, z + dz, 0.025, y === 0.5 ? 0.885 : 0.339, 0.602, 0xadb9c4);
          box(0.257, y + 0.08, z + dz, 0.02, 0.055, 0.16, 0x343f4d);
          box(0.241, y + 0.08, z + dz, 0.014, 0.028, 0.1, 0xd64132);
        }
      }
    }
  }
}
