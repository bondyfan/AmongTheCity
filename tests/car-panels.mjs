// Measure the native body in metres, sampling actual triangle interiors.
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster } from '../libs/three.module.js';

export function panels(geometry) {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const shell = new Mesh(geometry, new MeshBasicMaterial({ side: DoubleSide }));
  const ray = new Raycaster();
  function hit(x, y, z, dz) {
    ray.ray.origin.set(x, y, z);
    ray.ray.direction.set(0, 0, dz);
    const first = ray.intersectObject(shell, false)[0];
    if (!first) throw Error(`Open panel at x=${x}, y=${y}, z=${z}`);
    return first.point;
  }
  return {
    front: (x, y) => -hit(x, y, min.z - 1, 1).z,
    rear: (x, y) => hit(x, y, max.z + 1, -1).z,
  };
}

// Once a section starts wrapping towards a fender it should not bulge
// back out again. Measure the entire reversal, not just one short step.
export function reversal(face, y, width) {
  let worst = 0;
  for (const side of [-1, 1]) {
    let nearest = face(0, y);
    for (let i = 1; i <= 12; i++) {
      const z = face(side * width * i / 12, y);
      nearest = Math.min(nearest, z);
      worst = Math.max(worst, z - nearest);
    }
  }
  return worst;
}
