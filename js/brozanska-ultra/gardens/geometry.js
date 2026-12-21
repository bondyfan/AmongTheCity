import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three';

// Street coordinates in metres. +x runs from the crossing towards the bend,
// +z towards the yellow house. Keep elevation absolute, as in the city mesh.
export const angle = Math.atan2(0.1987, -0.98005);
const c = Math.cos(angle),
  s = Math.sin(angle);
export const pos = (x, y, z) => new Vector3(x, y, z);
export const shift = (p, x, y, z) => pos(p.x + x, p.y + y, p.z + z);
export const up = pos(0, 1, 0);
export const worldPoint = (p) => [1618.75 + p.x * c + p.z * s, p.y, -3755.06 - p.x * s + p.z * c];
export function streetPoint(x, z, y) {
  x -= 1618.75;
  z += 3755.06;
  return pos(x * c - z * s, y, x * s + z * c);
}

export const paint = (hex, light = 1) => new Color(hex).multiplyScalar(light);

// Indexed batches, with flat faces for stone and steel, radial normals on
// tapered branches. UV is in metres on panels and normalized on leaves.
export class Batch {
  positions = [];
  normals = [];
  colors = [];
  uv = [];
  indices = [];

  vertex(p, n, color, u, v, k = 1) {
    this.positions.push(p.x, p.y, p.z);
    this.normals.push(n.x, n.y, n.z);
    this.colors.push(color.r * k, color.g * k, color.b * k);
    this.uv.push(u, v);
  }

  face(a, b, d, e, color, base = 1, w = 1, h = 1) {
    const n = b.clone().sub(a).cross(d.clone().sub(a)).normalize();
    const i = this.positions.length / 3;
    this.vertex(a, n, color, 0, 0, base);
    this.vertex(b, n, color, w, 0, base);
    this.vertex(d, n, color, w, h);
    this.indices.push(i, i + 1, i + 2);
    if (e) {
      this.vertex(e, n, color, 0, h);
      this.indices.push(i, i + 2, i + 3);
    }
  }

  // Top rim a,b,d,e in winding order, with independently sloping edges.
  slab(a, b, d, e, depth, color, taper = 1, base = 0.62, paver = false) {
    const mid = a.clone().lerp(d, 0.5);
    const foot = (p) => pos(mid.x + (p.x - mid.x) * taper, p.y - depth, mid.z + (p.z - mid.z) * taper);
    const A = foot(a),
      B = foot(b),
      D = foot(d),
      E = foot(e);
    this.face(a, b, d, e, color, 1, paver ? -1 : 1);
    this.face(A, B, b, a, color, base);
    this.face(B, D, d, b, color, base);
    this.face(D, E, e, d, color, base);
    this.face(E, A, a, e, color, base);
    this.face(E, D, B, A, color);
  }

  beam(a, b, width, height, color, taper, base) {
    const k = (0.5 * width) / Math.hypot(b.x - a.x, b.z - a.z);
    const x = (b.z - a.z) * k,
      z = (a.x - b.x) * k,
      h = height / 2;
    this.slab(
      shift(a, -x, h, -z),
      shift(b, -x, h, -z),
      shift(b, x, h, z),
      shift(a, x, h, z),
      height,
      color,
      taper,
      base,
    );
  }

  box(p, width, height, depth, color, taper) {
    this.beam(shift(p, -width / 2, 0, 0), shift(p, width / 2, 0, 0), depth, height, color, taper);
  }

  rod(a, b, r, tip, color, sides = 6, cap = false) {
    const t = b.clone().sub(a).normalize();
    const u = pos(0, 0, 1);
    if (Math.abs(t.z) > 0.9) u.copy(up);
    u.cross(t).normalize();
    const v = t.clone().cross(u);
    const n = new Vector3(),
      p = new Vector3();
    const start = this.positions.length / 3;
    for (let j = 0; j < sides; j++) {
      const ph = (j * Math.PI * 2) / sides;
      n.copy(u).multiplyScalar(Math.cos(ph)).addScaledVector(v, Math.sin(ph));
      this.vertex(p.copy(a).addScaledVector(n, r), n, color, j / sides, 0, 0.74);
      this.vertex(p.copy(b).addScaledVector(n, tip), n, color, j / sides, 1);
      const i = start + j * 2,
        k = start + ((j + 1) % sides) * 2;
      this.indices.push(i, k, i + 1, k, k + 1, i + 1);
      if (cap && j > 0 && j < sides - 1) this.indices.push(start, k, i, start + 1, i + 1, k + 1);
    }
  }

  finish() {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.normals, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.indices);
    g.computeBoundingSphere();
    return g;
  }
}

// Convert only when sampling the city or registering one of our shapes.
// The same corners feed the support surface and the two triangles we draw.
export function site(world, contacts) {
  const remove = [];
  function reusable(add) {
    let drop=add();
    const clear=()=>{ drop?.(); drop=null; };
    clear.restore=()=>{ drop ??= add(); };
    remove.push(clear);
  }
  function ground(x, z, paving = false) {
    const [X, , Z] = worldPoint({ x, z });
    const h = world.terrain.heightAt(X, Z);
    return paving ? world.heightAt(X, Z, h + 0.85, 0) : h;
  }
  return {
    ground,
    // Sample ownership while the surveyed garden is batched. The same
    // piece can contain masonry, enamel, wire and several collision shapes.
    beginFence(a, b, kind) {
      const start = remove.length;
      const names = ['stone','metal','wire'];
      const first = names.map(name => this[name].indices.length);
      const point = p => {
        const [x,y,z] = worldPoint(p);
        return {x,y,z};
      };
      return () => {
        const spans = [];
        names.forEach((name,i) => {
          const end = this[name].indices.length;
          if (end > first[i]) spans.push({name,start:first[i],end});
        });
        const drops = remove.slice(start);
        (this.parts ??= []).push({a:point(a),b:point(b),kind,spans,clear:()=>drops.forEach(drop=>drop()),
          restore:()=>drops.forEach(drop=>drop.restore?.())});
      };
    },
    segment(a, b, r, lo, hi) {
      const [x, , z] = worldPoint(a),
        [bx, , bz] = worldPoint(b);
      reusable(()=>contacts.segment(x, z, bx, bz, r, lo, hi));
    },
    post(a, r, lo, hi) {
      const [x, , z] = worldPoint(a);
      reusable(()=>contacts.disc(x, z, r, lo, hi));
    },
    support(a, b, d, e) {
      const A = worldPoint(a),
        B = worldPoint(b),
        D = worldPoint(d),
        E = worldPoint(e);
      remove.push(contacts.triangle(A, B, D), contacts.triangle(A, D, E));
    },
    clear() {
      for (const drop of remove) drop();
      remove.length = 0;
    },
  };
}
