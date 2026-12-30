import * as THREE from 'three';

// Bake fixed plates, fittings and trim into one indexed, vertex-coloured mesh
// per moving assembly. All dimensions in metres, nose at -Z.
export function parts(finish) {
  const pos = [], normal = [], color = [], index = [], joints = [], weights = [];
  const detail = [];
  let bone = null;
  const tint = new THREE.Color();
  function vertex(x,y,z) {
    pos.push(x,y,z);
    color.push(tint.r,tint.g,tint.b);
    if (bone !== null) {
      joints.push(bone,0,0,0);
      weights.push(1,0,0,0);
    }
  }
  function add(g, hex, x, y, z, rx = 0, ry = 0, rz = 0) {
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    if (rz) g.rotateZ(rz);
    const offset = pos.length / 3;
    const p = g.attributes.position;
    tint.setHex(hex);
    finish?.(hex,p.count);
    for (let i = 0; i < p.count; i++) vertex(x+p.getX(i), y+p.getY(i), z+p.getZ(i));
    normal.push(...g.attributes.normal.array);
    for (const i of g.index.array) index.push(i + offset);
    g.dispose();
  }
  return {
    attach(i) { bone = i; },
    // Keep fine fittings at the end of the same index buffer. A distant
    // vehicle can stop at the main silhouette without swapping meshes.
    close(fn) {
      const start = index.length;
      fn();
      detail.push(...index.splice(start));
    },
    // Convex facets and flush lettering need only the exposed surface.
    face(c, points) {
      const start = pos.length/3, [p,q,r] = points;
      const x=q[0]-p[0], y=q[1]-p[1], z=q[2]-p[2];
      const u=r[0]-p[0], v=r[1]-p[1], w=r[2]-p[2];
      const nx=y*w-z*v, ny=z*u-x*w, nz=x*v-y*u;
      const length = Math.hypot(nx,ny,nz);
      tint.setHex(c);
      finish?.(c,points.length);
      for (const point of points) {
        vertex(...point);
        normal.push(nx/length,ny/length,nz/length);
      }
      for (let i=2;i<points.length;i++) index.push(start,start+i-1,start+i);
    },
    box(c, w, h, d, ...pose) { add(new THREE.BoxGeometry(w, h, d), c, ...pose); },
    tube(c, r, h, ...pose) { add(new THREE.CylinderGeometry(r, r, h, 14), c, ...pose); },
    oval(c, w, h, d, ...pose) { add(new THREE.SphereGeometry(1, 8, 6).scale(w, h, d), c, ...pose); },
    // Slopes at the sides and ends are real surfaces, including their normals.
    plate(c, w, h, d, x, y, z, topW, topD, shift = 0) {
      const g = new THREE.BoxGeometry(w, h, d);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) * topW / w, h / 2, p.getZ(i) * topD / d + shift);
      }
      g.computeVertexNormals();
      add(g, c, x, y, z);
    },
    geometry() {
      const g = new THREE.BufferGeometry();
      for (const [k, a] of Object.entries({ position: pos, normal, color })) {
        g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3));
      }
      if (joints.length) {
        g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(joints, 4));
        g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
      }
      if (detail.length) {
        g.userData.responseBaseCount = index.length;
        index.push(...detail);
      }
      g.setIndex(index);
      g.computeBoundingSphere();
      return g;
    },
  };
}
