import * as THREE from 'three';

export const MAT_PAINT = 0, MAT_GLASS = 1, MAT_LAMP = 2;

export const C = {
  red: 0xbd1019, white: 0xebe8e1, cream: 0xffedbd, roof: 0xaaa9a1, dark: 0x26282b,
  metal: 0x55595e, bogie: 0x1c1d1f, head: 0xfff4dc, tail: 0xff2010,
};
const _col = new THREE.Color();

// ---- a bucketed triangle soup: flat normals, vertex colours, one bucket per material
export class Soup {
  constructor() { this.b = [[], [], []].map(() => ({ p: [], c: [] })); }
  tri(m, a, b, c, hex) {
    _col.setHex(hex);
    const B = this.b[m];
    B.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let i = 0; i < 3; i++) B.c.push(_col.r, _col.g, _col.b);
  }
  // a quad a-b-c-d counter-clockwise seen from outside
  quad(m, a, b, c, d, hex) { this.tri(m, a, b, c, hex); this.tri(m, a, c, d, hex); }
  // an axis-aligned box, every face out
  box(m, x0, x1, y0, y1, z0, z1, hex) {
    const v = (x, y, z) => [x, y, z];
    this.quad(m, v(x1, y0, z0), v(x1, y1, z0), v(x1, y1, z1), v(x1, y0, z1), hex);   // +x
    this.quad(m, v(x0, y0, z1), v(x0, y1, z1), v(x0, y1, z0), v(x0, y0, z0), hex);   // -x
    this.quad(m, v(x0, y1, z0), v(x0, y1, z1), v(x1, y1, z1), v(x1, y1, z0), hex);   // +y
    this.quad(m, v(x0, y0, z1), v(x0, y0, z0), v(x1, y0, z0), v(x1, y0, z1), hex);   // -y
    this.quad(m, v(x0, y0, z1), v(x1, y0, z1), v(x1, y1, z1), v(x0, y1, z1), hex);   // +z
    this.quad(m, v(x1, y0, z0), v(x0, y0, z0), v(x0, y1, z0), v(x1, y1, z0), hex);   // -z
  }
  // a square bar of half-thickness r from point a to point b
  bar(m, a, b, r, hex) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const L = Math.hypot(d[0], d[1], d[2]) || 1;
    d[0] /= L; d[1] /= L; d[2] /= L;
    let u = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let s = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
    const sl = Math.hypot(s[0], s[1], s[2]); s = s.map((q) => q / sl * r);
    u = [d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]];
    const P = (p, i, j) => [p[0] + s[0] * i + u[0] * j, p[1] + s[1] * i + u[1] * j, p[2] + s[2] * i + u[2] * j];
    const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
    for (let k = 0; k < 4; k++) {
      const [i0, j0] = corners[k], [i1, j1] = corners[(k + 1) % 4];
      this.quad(m, P(a, i0, j0), P(a, i1, j1), P(b, i1, j1), P(b, i0, j0), hex);
    }
  }
  // A revolved profile, from the inner face to the outside of a wheel or lamp.
  // Rows are [axial distance, radius, colour of the next strip, material].
  lathe(axis, sign, center, profile, n = 12) {
    const point = (angle, [d, r]) => {
      const u = Math.cos(angle) * r, v = Math.sin(angle) * r * sign;
      return axis === 'x' ? [center[0]+d*sign,center[1]+u,center[2]+v]
        : [center[0]+u,center[1]+v,center[2]+d*sign];
    };
    for (let j = 0; j < n; j++) {
      const a = 2*Math.PI*j/n, b = 2*Math.PI*(j+1)/n;
      for (let k = 1; k < profile.length; k++) {
        const p = profile[k-1], q = profile[k], m = p[3] ?? MAT_PAINT;
        if (p[1]) this.tri(m,point(a,p),point(b,p),point(b,q),p[2]);
        if (q[1]) this.tri(m,point(a,p),point(b,q),point(a,q),p[2]);
      }
    }
  }
  geometry() {
    const pos = [], col = [], g = new THREE.BufferGeometry();
    let start = 0;
    for (let m = 0; m < 3; m++) {
      const B = this.b[m];
      for (const q of B.p) pos.push(q);
      for (const q of B.c) col.push(q);
      const n = B.p.length / 3;
      g.addGroup(start, n, m);
      start += n;
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();          // non-indexed: one flat normal per face
    g.computeBoundingSphere();
    return g;
  }
}
