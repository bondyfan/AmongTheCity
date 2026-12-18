// One upholstered model instanced across all thirty rows. Soft shoulders and
// bolsters are separate from the hard shell, pocket and folded tray behind it.
import * as T from 'three';
import { AIRLINER as A, SEAT, SEATS } from './airliner-layout.js';
import { Bag, boxAt } from './airliner-geom.js';

export function seatGeometry() {
  const b = new Bag(),
    cy = SEAT.cushionY;
  const box = (x, y, z, w, h, d, c) => b.add(boxAt(x, y, z, w, h, d), c);
  const pad = (x, y, z, w, h, d, c, angle = 0) => {
    // Chamfer the edges with one intermediate ring around each face.
    const g = new T.BoxGeometry(w, h, d, 3, 3, 3),
      p = g.attributes.position;
    const r = Math.min(w, h, d, 0.105) * 0.34,
      v = new T.Vector3(),
      a = new T.Vector3();
    const max = new T.Vector3(w / 2 - r, h / 2 - r, d / 2 - r),
      min = max.clone().negate();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      for (const k of ['x', 'y', 'z']) if (Math.abs(v[k]) < max[k]) v[k] = Math.sign(v[k]) * max[k];
      a.copy(v).clamp(min, max);
      v.sub(a).normalize().multiplyScalar(r).add(a);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    b.add(g.rotateX(angle).translate(x, y, z), c);
  };
  const navy = 0x172b49,
    fabric = 0x22466a,
    steel = 0x8594a2,
    shell = 0x35475e;
  for (const s of [-1, 1]) {
    box(s * 0.15, 0.2, 0.04, 0.028, 0.4, 0.094, steel);
    box(s * 0.15, 0.036, 0.018, 0.05, 0.058, 0.4, 0x242933);
    box(s * 0.223, 0.532, 0.136, 0.045, 0.24, 0.065, shell);
    box(s * 0.223, 0.638, -0.012, 0.051, 0.056, 0.415, 0x303642);
    box(s * 0.223, 0.646, -0.215, 0.041, 0.022, 0.021, steel);
  }
  box(0, 0.37, 0, 0.42, 0.058, 0.414, shell);
  pad(0, cy, 0, 0.438, 0.104, 0.456, fabric);
  pad(0, 0.858, 0.215, 0.443, 0.76, 0.105, navy, 0.095);
  pad(0, 0.844, 0.163, 0.325, 0.598, 0.068, fabric, 0.095);
  pad(0, 1.211, 0.212, 0.397, 0.253, 0.139, 0x152940);
  box(0, 1.249, 0.14, 0.263, 0.146, 0.016, 0xece9db);
  box(0, 1.19, 0.13, 0.264, 0.017, 0.007, 0x2d98ac);
  for (const s of [-1, 1]) box(s * 0.16, 0.86, 0.149, 0.007, 0.51, 0.008, 0x6c9fb5);
  // Passenger-facing side of the seat one row ahead.
  box(0, 1.049, 0.295, 0.384, 0.244, 0.034, 0x101827);
  box(0, 1.048, 0.314, 0.348, 0.198, 0.009, 0x183853);
  box(0, 0.79, 0.282, 0.383, 0.226, 0.03, steel);
  box(0, 0.79, 0.299, 0.356, 0.201, 0.01, 0xc4cbd0);
  box(0, 0.891, 0.311, 0.062, 0.032, 0.018, 0x364353);
  box(0.014, 0.605, 0.281, 0.25, 0.105, 0.021, 0xf4ead8);
  box(0.014, 0.64, 0.294, 0.244, 0.018, 0.007, 0xe55043);
  box(0, 0.527, 0.301, 0.359, 0.156, 0.033, 0x192939);
  box(0, 0.601, 0.323, 0.36, 0.013, 0.009, 0x476375);
  return b.build();
}

export function makeSeats(material, floorY = A.floorY) {
  const mesh = new T.InstancedMesh(seatGeometry(), material, SEATS.length);
  const m = new T.Matrix4();
  SEATS.forEach((s, i) => mesh.setMatrixAt(i, m.makeTranslation(s.x, floorY, s.z)));
  return mesh;
}
