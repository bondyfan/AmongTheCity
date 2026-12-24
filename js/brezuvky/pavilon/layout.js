// The published counts and photos constrain this layout, not the room numbers.
// u goes from the hall towards a long wall, v south from a room's north wall.
export const LEVEL = 3.32;
export const DEPTH = 5.5;
export const FLIGHT = { low: 4.46, high: 1.12, width: 1.26, steps: 17 };
export const SUITE = { low: 41.9, high: 45.8, z0: 10.64, z1: 12.02, steps: 18 };
export const RAIL = 2.67;

function room(id, side, z0, z1, windowZ, loft, fabric, duvet) {
  const x = side < 0 ? 46.15 : 48.35;
  const span = z1 - z0;
  return { id, side, x, z0, z1, span, windowZ, loft, fabric, duvet,
    entry: 3.35, stair: span - FLIGHT.width };
}

export const rooms = [
  room(1, -1, -11.2, -4.85, -8, true, 0xb69b87, 0x5169a2),
  room(2,  1, -11.2, -5.4, -8.3, true, 0x677289, 0x824463),
  room(3, -1, -4.85, 1.45, -1.7, true, 0x883b4a, 0x808eac),
  room(4,  1, -5.4, .45, -2.5, true, 0x596e67, 0xe7be96),
  room(5, -1, 1.45, 8.15, 4.6, false, 0x863a45, 0x4d67a2),
  room(6,  1, .45, 6.3, 3.4, true, 0x4b5066, 0x446a79),
  room(7,  1, 6.3, 12.1, 9.2, false, 0x533026, 0x759186),
  room(8, -1, 12.1, 18, 14.4, false, 0x9d5262, 0x6a7192),
  room(9,  1, 12.1, 18, 15, false, 0x9f4c38, 0x586899),
];

function height(x, stair, max) {
  const t = (x - stair.low) / (stair.high - stair.low);
  if (t <= 0) return 0;
  const y = Math.ceil(Math.min(1, t) * stair.steps) * LEVEL / stair.steps;
  return y <= max + .001 ? y : 0;
}

export function floorY({x, z, y = 0, maxY = y + .55}) {
  if (x < 40.65 || x > 53.85 || z < -11.2 || z > 18) return 0;
  const upstairs = maxY >= LEVEL - .001 ? LEVEL : 0;
  if (z >= SUITE.z1) return upstairs;
  if (z >= SUITE.z0 && x <= 48.35) return height(x, SUITE, maxY);
  for (const r of rooms) {
    if (!r.loft || z < r.z0 || z >= r.z1) continue;
    const u = (x - r.x) * r.side;
    if (u < 0 || u > DEPTH) continue;
    if (z >= r.z0 + r.stair) return height(u, FLIGHT, maxY);
    return u <= RAIL ? upstairs : 0;
  }
  return 0;
}
