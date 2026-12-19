// Plan in metres. Origin on the approach pavement, +z to the street, -z to
// the apron. Both the worker's solid walls and the live furniture use it.
function hall(x, z, heading, spec) {
  const c = Math.cos(heading),
    s = Math.sin(heading);
  const point = (u, v) => [x + c * u + s * v, z - s * u + c * v];
  const local = (X, Z) => [c * (X - x) - s * (Z - z), s * (X - x) + c * (Z - z)];
  const [dx, dz] = point(0, spec.row);
  return { x, z, heading, point, local, desk: { x: dx, z: dz, heading }, ...spec };
}

export const PRG = hall(-106659, -8364, 0.97575, {
  id: 'prg',
  left: -54,
  right: 54,
  front: -12,
  back: -98,
  row: -32,
  floor: 362.6,
  foundation: 358.418,
  ceiling: 13,
  columns: [-45, -27, -9, 9, 27, 45],
  doors: [-36, 0, 36],
  banks: [-36, 0, 36],
  seats: [-45, -23, 23, 45],
});
export const LGG = hall(-5205.9, -145896.4, Math.PI / 4, {
  id: 'lgg', left: -58.8, right: 58.8, front: 0, back: -73.5, row: -23,
  floor: 182.28, foundation: 182.1, ceiling: 12,
  columns: [-54, -36, -18, 18, 36, 54], doors: [-36, 0, 36],
  banks: [-36, 0, 36], seats: [-46, -26, -13, 13, 26, 46],
});
export const SEZ = hall(6792.19, -94325.83, -0.6166, {
  id: 'sez',
  left: -33,
  right: 48,
  front: -28,
  back: -87,
  row: -43,
  floor: 5.79,
  foundation: 4.6,
  palms: [-43, -34, -23, -13, 13, 24, 34, 45, 52, 61],
  ceiling: 7,
  columns: [-30, -20, -10, 10, 20, 30, 40],
  doors: [],
  banks: [-19, 0, 19],
  seats: [-28, -12, 12, 30],
});

// A canopy mapped as building=roof is open underneath. The two small
// approaches are levelled with the same stamps on both threads.
export function hallStamp(p) {
  const { left, right, back, front, floor, point } = p;
  const z = p === PRG ? -54 : p === LGG ? -180 : back - 6;
  const start = p === PRG ? front + 4 : p === LGG ? 10 : 1;
  return {
    closed: true,
    mode: 'set',
    base: floor - 0.18,
    pts: [point(left - 4, z), point(right + 4, z), point(right + 4, start), point(left - 4, start)],
    prof: [
      [-55, 0, 1],
      [0, 0, 1],
      [12, 0, 0],
    ],
  };
}

export function inHall(p, x, z, margin = 0) {
  if (Math.abs(x - p.x) > 120 + margin || Math.abs(z - p.z) > 120 + margin) return false;
  const [u, v] = p.local(x, z);
  return u >= p.left - margin && u <= p.right + margin && v >= p.back - margin && v <= p.front + margin;
}

// Keep the stepped, angled outline of the rest of each building. Clip
// perpendicular to the long, straight section at the public hall.
export function wings(p, ring) {
  const parts = [];
  for (const sign of [-1, 1]) {
    const cut = sign < 0 ? p.left : p.right;
    const result = [];
    let a = ring.at(-1),
      da = (p.local(...a)[0] - cut) * sign;
    for (const b of ring) {
      const db = (p.local(...b)[0] - cut) * sign;
      if (da > 0 !== db > 0) {
        const t = da / (da - db);
        result.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
      }
      if (db > 0) result.push(b);
      a = b;
      da = db;
    }
    if (result.length >= 3) parts.push(result);
  }
  return parts;
}

// Ground for the entire footprint (including downhill wings) lies below
// the stamped check-in floor. Use the measured base until heights arrive.
export function hallSolids(p, ring, ground = p.foundation) {
  const offset = p.floor - ground;
  const { left, right, front, back, ceiling, row, point } = p;
  const out = p === LGG ? [] : wings(p, ring).map((ring) => ({ ring, top: p === PRG ? 15.45 : 7.85, bot: 0 }));
  function box(a, b, d, e, top, bot = 0) {
    out.push({
      ring: [point(a, d), point(b, d), point(b, e), point(a, e)],
      top: top + offset,
      bot: bot ? bot + offset : 0,
    });
  }
  box(left, right, back, front, ceiling, ceiling - 0.4);
  box(left, left + 0.22, back, front, ceiling);
  box(right - 0.22, right, back, front, ceiling);
  box(left, right, back, back + 0.25, ceiling);
  if (p.doors.length) {
    let edge = left;
    for (const x of p.doors) {
      box(edge, x - 2, front - 0.2, front, ceiling);
      box(x - 2, x + 2, front - 0.2, front, ceiling, 3.2);
      edge = x + 2;
    }
    box(edge, right, front - 0.2, front, ceiling);
  }
  // Walk-through detector and luggage conveyor beside the middle bank.
  for (const x of [8.05, 9.05]) box(x - .06, x + .06, row - .78, row - .42, 2.16);
  box(10.38, 11.28, row - 2.6, row + 1.4, 1.58);
  // Security glass separates the apron from the public hall.
  box(left, right, row - 6.2, row - 6, 3.6);
  for (const x of p.banks) {
    box(x - 7.3, x + 7.3, row - 2.8, row + 0.45, 1.08);
    for (const dx of [-6, -1.55, 1.55, 6]) box(x + dx - 0.04, x + dx + 0.04, row + 1.4, row + 7.4, 1);
  }
  for (const x of p.columns) for (const z of [front - 1, row - 4]) box(x - 0.23, x + 0.23, z - 0.23, z + 0.23, ceiling);
  if (p === SEZ)
    for (const x of p.columns) {
      for (const v of [-4, -17]) box(x - 0.26, x + 0.26, v - 0.26, v + 0.26, 5);
    }
  if (p === LGG) for (const x of p.doors) {
    for (const s of [-1, 1]) {
      const u = x + s * 2.12;
      box(u - .07, u + .07, -2.7, 0, 3.2);
      for (const dx of [3, 5]) box(x+s*dx-.1, x+s*dx+.1, 4.9, 5.1, .95);
    }
  }
  if (p === PRG) for (let x = -102; x < 137; x += 12) box(x - 0.21, x + 0.21, -8.21, -7.79, 5.3);
  if (p === SEZ) {
    for (const x of p.palms) box(x - 0.75, x + 0.75, -1.19, 0.31, 1);
    for (let x = -53; x < 51; x += 10) box(x - 0.13, x + 0.13, -92.13, -91.87, 5);
  }
  for (const x of p.seats) box(x - 1.9, x + 1.9, front - 6.4, front - 5.6, 0.9);
  return out;
}
