import * as THREE from 'three';
import { radial, stream, Surface } from './trees-form.js';

const tau = Math.PI * 2;
const up = new THREE.Vector3(0, 1, 0);

// Three separate petiole-bearing axes. Close to the eye the blade has a
// raised central vein. Farther away only that subpixel fold is omitted.
// Both index buffers address the same leaves in the same positions.
export function shoots() {
  const mesh = new Surface(), far = [], curl = [], rand = stream(638);
  for (let j = 0; j < 3; j++) {
    const branch = j * 2.09;
    const axis = radial(branch, j ? 0.174 : 0.047, j ? 0.137 : 0.262);
    // Two tapering facets keep a shoot connected when one is edge-on.
    for (let face = 0; face < 2; face++) {
      const side = radial(branch + Math.PI / 2, 0.0026, 0);
      if (face) side.applyAxisAngle(axis.clone().normalize(), Math.PI / 2);
      const n = new THREE.Vector3().crossVectors(side, axis).normalize();
      const stem = mesh.pos.length / 3;
      for (const sign of [-1, 1]) mesh.point(side.clone().multiplyScalar(sign), n, 0.5, 0.12, 0.11, 0.086, 0.027);
      mesh.point(axis, n, 0.5, 0.12, 0.16, 0.14, 0.042);
      mesh.index.push(stem, stem + 1, stem + 2);
      if (!face) far.push(stem, stem + 1, stem + 2);
      curl.push(0, 0, 0, 0, 0, 0, 0, 0, 0);
    }

    for (let i = 0; i < 8; i++) {
      const t = (i + 1) / 8;
      const base = axis.clone().multiplyScalar(t);
      const az = branch + (i % 2 ? 1 : -1) * (1.42 - 0.63 * t) + rand() * 0.82;
      const along = radial(az, 1, 0.97 * t - 0.61 + 0.52 * rand()).normalize();
      const right = radial(az + Math.PI * 0.5, 1, 0).applyAxisAngle(along, (rand() - 0.5) * 1.13);
      const normal = new THREE.Vector3().crossVectors(right, along).normalize();
      const size = (0.078 + rand() * 0.032) * (1.035 - 0.33 * t ** 3);
      const width = size * (0.40 + 0.064 * rand());
      const age = 0.81 + 0.28 * t + 0.15 * rand();
      const red = age * (0.124 + 0.077 * rand());
      const green = age * (0.214 + 0.062 * rand());
      const fold = 0.067 + 0.07 * rand();
      const o = mesh.pos.length / 3;
      for (let v = 0; v <= 1; v++) {
        for (let u = -1; u <= 1; u++) {
          const p = base.clone()
            .addScaledVector(along, (v - 0.04) * size)
            .addScaledVector(right, u * width)
            .addScaledVector(normal, size * (fold - 0.18 * v));
          // Pull the shoulders forward and the wings back from the tip.
          // Relax this bend before dropping the central ridge at distance.
          const wing = Math.abs(u);
          const offset = along.clone()
            .multiplyScalar(wing * (0.045 - 0.24 * v) * size)
            .addScaledVector(right, -u * v * width * 0.10)
            .addScaledVector(normal, size * (0.11 * wing * v - fold * (1 - wing)));
          curl.push(offset.x, offset.y, offset.z);
          const n = normal.clone()
            .addScaledVector(right, -0.49 * u)
            .addScaledVector(along, 0.79 * v - 0.23)
            .normalize();
          const light = 0.71 + 0.45 * v + 0.07 * u;
          mesh.point(p, n, 0.5 + u * 0.5, v, red * light, green * light, age * 0.025 * light);
        }
      }
      mesh.index.push(o, o + 1, o + 3, o + 3, o + 1, o + 4, o + 1, o + 2, o + 4, o + 4, o + 2, o + 5);
      far.push(o, o + 2, o + 3, o + 3, o + 2, o + 5);
    }
  }
  const near = mesh.finish();
  near.setAttribute('curl', new THREE.Float32BufferAttribute(curl, 3));
  const distant = near.clone();
  distant.setIndex(far);
  return { near, distant };
}

export function foliage(shoot, material, buds, seed) {
  const mesh = new THREE.InstancedMesh(shoot.near, material, buds.length);
  const object = new THREE.Object3D(), c = new THREE.Color();
  const rand = stream(seed);
  // A repeatable scatter order lets us thin the distant canopy a few
  // shoots at a time without ever cutting out one whole side of the tree.
  const order = buds.slice();
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[j], order[i]] = [order[i], order[j]];
  }
  order.forEach(({ p, d }, i) => {
    object.position.copy(p);
    object.quaternion.setFromUnitVectors(up, d);
    object.rotateY(rand() * tau);
    object.scale.setScalar(0.69 + rand() * 0.44);
    object.updateMatrix();
    mesh.setMatrixAt(i, object.matrix);
    const edge = THREE.MathUtils.smoothstep(Math.hypot(p.x, p.z), 0.53, 2.04);
    const sky = THREE.MathUtils.smoothstep(p.y, 2.66, 5.53);
    const k = (0.35 + 0.48 * edge + 0.49 * sky) * (0.67 + rand() * 0.57);
    mesh.setColorAt(i, c.setRGB(k * (0.9 + 0.22 * sky), k, k * (1.28 - 0.44 * sky)));
  });
  mesh.computeBoundingSphere();
  return mesh;
}
