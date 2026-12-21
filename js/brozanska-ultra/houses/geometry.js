import { BufferGeometry, Color, Float32BufferAttribute, Mesh, Vector3 } from 'three';

export const UP = new Vector3(0, 1, 0);
export const v = (x, y, z) => new Vector3(x, y, z);
export const along = (a, u, d) => a.clone().addScaledVector(u, d);
export const tint = (hex, gain = 1) => new Color(hex).multiplyScalar(gain);
export const ZINC = 1, MORTAR = 2, STUCCO = 3, CLAY = 4, STACK = 5, LEAVES = 6, TIMBER = 7, NICHE = 8, FLAGSTONE = 9;

const side = v(), normal = v(), color = new Color();

// One indexed batch per building. All dimensions below are metres. Store a
// finish and two local coordinates for masonry courses, splash and seams.
export class Batch {
  pos = [];
  normals = [];
  colors = [];
  data = [];
  indices = [];
  flowers = [];

  face(a, b, c, d, paint, type = 0, uv) {
    const start = this.pos.length / 3;
    normal.subVectors(b, a).cross(side.subVectors(c, a)).normalize();
    if (normal.lengthSq() < .5) return;
    color.set(paint);
    let j = 0;
    for (const p of [a, b, c, d]) {
      if (!p) break;
      this.pos.push(p.x, p.y, p.z);
      this.normals.push(normal.x, normal.y, normal.z);
      this.colors.push(color.r, color.g, color.b);
      this.data.push(type, uv?.[j++] ?? 0, uv?.[j++] ?? 0);
    }
    const list = type===LEAVES ? this.flowers : this.indices;
    list.push(start, start + 1, start + 2);
    if (d) list.push(start, start + 2, start + 3);
  }

  // A beam between arbitrary points. The upright guide also supports raking
  // flashings and rafters. The faces wind outwards, including the end grain.
  bar(a, b, height, depth, paint, type = 0, guide = UP) {
    const u = b.clone().sub(a).normalize();
    const out = u.clone().cross(guide);
    if (out.lengthSq() < .00001) out.set(0, 0, 1);
    const y = out.normalize().clone().cross(u).multiplyScalar(height * .5);
    out.multiplyScalar(depth * .5);
    const corners = p => [along(p,y,-1).sub(out), along(p,y,1).sub(out),
      along(p,y,1).add(out), along(p,y,-1).add(out)];
    const A = corners(a), B = corners(b);
    for (let i=0; i<4; i++) {
      const j = (i+1)%4;
      this.face(A[i], A[j], B[j], B[i], paint, type);
    }
    this.face(A[3], A[2], A[1], A[0], paint, type);
    this.face(...B, paint, type);
  }

  pipe(a, b, r, paint, n = 8, end = false, type = ZINC) {
    const u = b.clone().sub(a).normalize();
    const dx = u.clone().cross(Math.abs(u.y) > .95 ? v(1,0,0) : UP).normalize();
    const dy = u.clone().cross(dx);
    let p = along(a,dx,r), q = along(b,dx,r);
    for (let i=1; i<=n; i++) {
      const t = 2 * Math.PI * i/n;
      const offset = dx.clone().multiplyScalar(r*Math.cos(t)).addScaledVector(dy,r*Math.sin(t));
      const s = a.clone().add(offset), h = b.clone().add(offset);
      this.face(p,s,h,q,paint,type);
      if (end) this.face(q,h,b,null,paint,type);
      p = s;
      q = h;
    }
  }

  mesh(material, name) {
    const g = new BufferGeometry();
    for (const [k, data] of Object.entries({ position:this.pos, normal:this.normals, color:this.colors, finish:this.data }))
      g.setAttribute(k, new Float32BufferAttribute(data, 3));
    // End the draw before the flowers when the season changes. Their
    // shadows leave at the same time and the trough stays on the sill.
    g.userData.bareCount = this.indices.length;
    g.setIndex(this.indices.concat(this.flowers));
    g.computeBoundingSphere();
    const mesh = new Mesh(g, material);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    return mesh;
  }
}

// The perimeter normal points out for either ring winding. Each pane is
// associated with its own face, including short returns on projecting bays.
export function elevations(plan, pieces) {
  const ring = plan.ring;
  const area = ring.reduce((s,[x,z],i) => {
    const [X,Z] = ring[(i+1)%ring.length];
    return s+x*Z-z*X;
  },0);
  const edges = ring.map(([x,z], i) => {
    const [X,Z] = ring[(i+1)%ring.length];
    const a = v(x, plan.y0, z), u = v(X-x,0,Z-z), len = u.length();
    u.normalize();
    const n = v(u.z,0,-u.x).multiplyScalar(Math.sign(area));
    const at = (s,y,d=0) => along(a,u,s).addScaledVector(n,d).addScaledVector(UP,y);
    const door = plan.entrance?.i === i ? { s:len*plan.entrance.t, w:plan.entrance.w } : null;
    return {i, len, a, u, n, at, door, panes:[], pipes:[]};
  }).filter(e => e.len >= .2 && !plan.rows?.party?.[e.i]);
  for (const p of pieces) {
    if (p.kind !== 'glass' || p.leaf !== 'ext' || p.plain) continue;
    for (const e of edges) {
      if (e.u.x*Math.cos(p.yaw)-e.u.z*Math.sin(p.yaw) < .9999) continue;
      const rel = v(p.x,p.y,p.z).sub(e.a);
      const s = rel.dot(e.u), depth = -rel.dot(e.n);
      if (s < 0 || s > e.len || depth < .02 || depth > .46) continue;
      e.panes.push({p,s,depth,y:rel.y});
      break;
    }
  }
  return edges;
}
