// Metres, facing down the central aisle. Two banks of five with a continuous
// passage behind each one. The visit has its own eye, never city coordinates.
export const edge = 9.6, depth = 24, height = 3.9;
export const bench = { x: 0, z: -depth + .47, w: 3.4, d: .94 };
export const bays = Array.from({ length: 10 }, (_, index) => {
  const side = index % 2 ? 1 : -1;
  return {
    index, side, number: String(index + 1).padStart(2, '0'),
    x: side * 5.65, z: -4 - 4 * Math.floor(index / 2), yaw: side * Math.PI / 2,
  };
});
export const atBench = pos => Math.abs(pos.x) < 2 && pos.z < -depth + 2.45;
export const atExit = pos => Math.abs(pos.x) < 1.55 && pos.z >= -.78;

function distanceTo(pos, box) {
  return Math.hypot(Math.max(0, Math.abs(pos.x - box.x) - box.w / 2),
    Math.max(0, Math.abs(pos.z - box.z) - box.d / 2));
}

export function nearest(pos, boxes) {
  let nearest = null, best = 1.85;
  for (const box of boxes) {
    const d = distanceTo(pos, box);
    if (d < best) { nearest = box; best = d; }
  }
  return nearest;
}

const clamp = (x, low, high) => Math.min(high, Math.max(low, x));
export function walk(pos, boxes, dx, dz, radius = .38) {
  // Substeps also keep sprinting into the side of a car safe on slow frames.
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / .16));
  for (let i = 0; i < steps; i++) {
    for (const axis of ['x', 'z']) {
      const current = pos[axis];
      pos[axis] = axis === 'x'
        ? clamp(pos.x + dx / steps, -edge + radius, edge - radius)
        : clamp(pos.z + dz / steps, -depth + radius, -radius);
      if (distanceTo(pos, bench) < radius || boxes.some(box => distanceTo(pos, box) < radius))
        pos[axis] = current;
    }
  }
}
