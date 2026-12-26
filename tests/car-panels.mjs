// Measure the metal that reaches the game. Work in metres and sample actual
// triangle interiors so changing the number of Blender stations is harmless.
import { closeSync, openSync, readFileSync, readSync } from 'node:fs';
import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, Raycaster } from '../libs/three.module.js';

export function readPaint(file) {
  const magic = Buffer.alloc(4);
  const fd = openSync(file, 'r');
  try { readSync(fd, magic, 0, 4, 0); } finally { closeSync(fd); }
  if (magic.toString() !== 'OCT1') return null;
  const b = readFileSync(file);
  let at = 8 + b.readUInt32LE(4);
  const parts = JSON.parse(b.subarray(8, at));
  const main = parts.filter(p => p.kind === 'paint' && !p.wheel).sort((a,b) => b.count-a.count)[0];
  for (const p of parts) {
    if (p === main) {
      const positions = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        for (let j = 0; j < 3; j++) positions[3*i+j] = b.readInt16LE(at + i*12 + j*2) / 12000;
      }
      const index = new Uint16Array(b.buffer, b.byteOffset + at + p.count*12, p.indices);
      return new BufferGeometry().setAttribute('position', new BufferAttribute(positions, 3))
        .setIndex(new BufferAttribute(index, 1));
    }
    at += (p.kind === 'plate' || p.kind === 'badge' ? 16 : 12) * p.count + 2 * p.indices;
  }
  throw Error('Missing painted shell in ' + file);
}

export function panels(geometry) {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const shell = new Mesh(geometry, new MeshBasicMaterial({ side: DoubleSide }));
  const ray = new Raycaster();
  function hit(x, y, z, dy, dz) {
    ray.ray.origin.set(x, y, z);
    ray.ray.direction.set(0, dy, dz);
    const first = ray.intersectObject(shell, false)[0];
    if (!first) throw Error(`Open panel at x=${x}, y=${y}, z=${z}`);
    return first.point;
  }
  return {
    half: (max.x - min.x) / 2,
    // Infer the height range of the two faces from the centre of the
    // exported shell. Do not sample the windscreen of a low sports car.
    band(rear) {
      const pos = geometry.attributes.position;
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        const depth = rear ? max.z - pos.getZ(i) : pos.getZ(i) - min.z;
        if (depth > .105 || Math.abs(pos.getX(i)) > .08) continue;
        lo = Math.min(lo, pos.getY(i));
        hi = Math.max(hi, pos.getY(i));
      }
      if (!(hi > lo)) throw Error('Missing centre section');
      return [lo, hi];
    },
    top: (x, z) => hit(x, max.y + 1, z, -1, 0).y,
    front: (x, y) => -hit(x, y, min.z - 1, 0, 1).z,
    rear: (x, y) => hit(x, y, max.z + 1, 0, -1).z,
  };
}

// Largest distance from a straight chord, measured along the sampling axis.
export function bow(fn, start, end, steps = 20) {
  const a = fn(start), b = fn(end);
  let worst = 0;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    worst = Math.max(worst, Math.abs(fn(start + (end-start)*t) - (a + (b-a)*t)));
  }
  return worst;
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
