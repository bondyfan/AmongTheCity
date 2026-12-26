import * as T from 'three';

export const v = (x, y, z) => new T.Vector3(x, y, z);
const up = v(0, 1, 0);
const power = (x, p) => Math.abs(x) < 1e-8 ? 0 : Math.sign(x) * Math.pow(Math.abs(x), p);

// Each moving rigid part becomes one indexed mesh, including all its trim.
// Sections are [height, x radius, z radius, x offset, z offset, paint].
// Exponent 1 is an ellipse, smaller values square off the corners.
export class Sculpt {
  xyz = [];
  rgb = [];
  indices = [];
  colour = new T.Color();

  loft(paint, sections, count = 12, exponent = 1, transform = null) {
    const start = this.xyz.length / 3;
    const point = v();
    for (let j = 0; j < count; j++) {
      const a = (j+(count===4 ? .5 : 0)) * Math.PI * 2 / count;
      const dx = power(Math.cos(a), exponent), dz = power(Math.sin(a), exponent);
      for (let i = 0; i < sections.length; i++) {
        const [y, rx, rz = rx, x = 0, z = 0, c = paint] = sections[i];
        point.set(x + rx * dx, y, z + rz * dz);
        transform?.(point);
        this.xyz.push(point.x, point.y, point.z);
        this.colour.setHex(c).toArray(this.rgb, this.rgb.length);
        if (!i) continue;
        const k = start + j * sections.length + i;
        const next = start + ((j + 1) % count) * sections.length + i;
        if (sections[i-1][1]>1e-8) this.indices.push(k - 1, k, next - 1);
        if (rx>1e-8) this.indices.push(next - 1, k, next);
      }
    }
  }

  oval(paint, x, y, z, rx, ry, rz, tilt = 0, n = rx < .017 ? 8 : 12) {
    const rings = [];
    for (let i = 0; i <= 6; i++) {
      const a = Math.PI * (i / 6 - .5);
      rings.push([ry * Math.sin(a), rx * Math.cos(a), rz * Math.cos(a)]);
    }
    const c = Math.cos(tilt), s = Math.sin(tilt);
    this.loft(paint, rings, n, 1, p => p.set(x + p.x*c - p.y*s, y + p.x*s + p.y*c, z + p.z));
  }

  // Squared loft with a narrow bevel and flat caps.
  box(paint, x, y, z, width, height, depth, bevel = .002) {
    const a = width/2, b = height/2, d = depth/2;
    const r = Math.min(bevel, a*.6, b*.6, d*.6);
    this.loft(paint, [
      [y-b, 0, 0, x, z], [y-b, a-r, d-r, x, z],
      [y-b+r, a, d, x, z], [y+b-r, a, d, x, z],
      [y+b, a-r, d-r, x, z], [y+b, 0, 0, x, z],
    ], Math.min(a,b,d)<.006 ? 4 : 8, .022);
  }

  rod(paint, a, b, r, end = r, n = 8) {
    const axis = v().fromArray(b), base = v().fromArray(a);
    axis.sub(base);
    const length = axis.length();
    const rot = new T.Quaternion().setFromUnitVectors(up, axis.normalize());
    this.loft(paint, [[0,0],[0,r],[length,end],[length,0]], n, 1,
      p => p.applyQuaternion(rot).add(base));
  }

  finish(parent, name, material) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.xyz, 3));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    // Broad warm work light, cool fill and a narrow rim. Bake into each
    // part so the close-up also reads without shadow maps or local lights.
    const normal = geometry.attributes.normal;
    for (let i = 0; i < normal.count; i++) {
      const x = normal.getX(i), y = normal.getY(i), z = normal.getZ(i);
      const key = Math.max(0, x * .38 + y * .74 + z * .55);
      const rim = Math.max(0, -x * .66 + y * .35 - z * .66) ** 4;
      const shine = key ** 16;
      const k = .37 + .15*y + .78*key + rim;
      this.rgb[3*i] = this.rgb[3*i]*k + .047*shine + .11*rim;
      this.rgb[3*i+1] = this.rgb[3*i+1]*(k*.93+.06) + .043*shine + .073*rim;
      this.rgb[3*i+2] = this.rgb[3*i+2]*(k*.78+.23) + .039*shine + .048*rim;
    }
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.rgb, 3));
    const mesh = new T.Mesh(geometry, material);
    mesh.name = name;
    parent.add(mesh);
    return mesh;
  }
}
