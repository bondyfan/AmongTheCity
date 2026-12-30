import * as T from 'three';
import { furniture } from '../mcdonalds/materials.js';

// Build one coloured geometry per reusable bay. All meshes stay in the
// store's frame so the WebGPU room lights and floor contacts line up.
const block = new T.BoxGeometry();
const drum = new T.CylinderGeometry(.5, .5, 1, 12);
const hoop = new T.TorusGeometry(.41, .09, 6, 18);
const pot = new T.CylinderGeometry(.5, .37, 1, 12);
const foliage = new T.OctahedronGeometry(.5);
export function parts() {
  const pos = [], normal = [], color = [], finish = [], index = [];
  const p = new T.Vector3(), n = new T.Vector3(), q = new T.Quaternion(), e = new T.Euler(), tint = new T.Color();
  // x to the right, a into the shop, y up.
  function add(shape, x, y, a, w, h, d, hex, surface = 0, rz = 0, rx = 0, ry = 0) {
    const base = pos.length/3, attr = shape.attributes;
    q.setFromEuler(e.set(rx, ry, rz));
    tint.setHex(hex);
    for (let i = 0; i < attr.position.count; i++) {
      p.fromBufferAttribute(attr.position, i);
      p.set(p.x*w, p.y*h, p.z*d).applyQuaternion(q);
      n.fromBufferAttribute(attr.normal, i).applyQuaternion(q);
      pos.push(x+p.x, y+p.y, -a+p.z);
      normal.push(n.x, n.y, n.z);
      color.push(tint.r, tint.g, tint.b);
      finish.push(surface);
    }
    const ids = shape.index?.array;
    for (let i = 0; i < (ids?.length ?? attr.position.count); i++) index.push(base + (ids ? ids[i] : i));
  }
  function geometry() {
    const geo = new T.BufferGeometry();
    for (const [k, values, size] of [['position',pos,3], ['normal',normal,3], ['color',color,3], ['finish',finish,1]])
      geo.setAttribute(k, new T.Float32BufferAttribute(values, size));
    geo.setIndex(index);
    return geo;
  }
  const shape = geo => (...args) => add(geo, ...args);
  return { box: shape(block), cyl: shape(drum), hoop: shape(hoop), pot: shape(pot), leaf: shape(foliage), geometry };
}

export function fittings(site, layout, group, lighting) {
  const { r } = layout.room, fl = site.floor + .03;
  const mat = furniture(lighting.uniforms), made = [];
  const matrix = new T.Matrix4(), batches = new Map();
  function instance(id, build, x, a, stretch = 1) {
    if (!batches.has(id)) {
      const kit = parts();
      build(kit);
      batches.set(id, { geo: kit.geometry(), positions: [] });
    }
    batches.get(id).positions.push([x, a, stretch]);
  }
  function finish() {
    for (const [name, { geo, positions }] of batches) {
      const mesh = new T.InstancedMesh(geo, mat, positions.length);
      mesh.name = 'Hobby · ' + name;
      positions.forEach(([x, a, stretch], i) => mesh.setMatrixAt(i,
        matrix.makeScale(1, 1, stretch).setPosition(r.u0+x, fl, r.v1-a)));
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
      made.push(mesh);
    }
    return () => {
      for (const mesh of made) { mesh.removeFromParent(); mesh.dispose(); mesh.geometry.dispose(); }
      mat.dispose();
    };
  }
  return { instance, finish };
}
