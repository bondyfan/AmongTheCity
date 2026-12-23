// Street view of the real ground-floor plan. Only the structure is temporary:
// the detailed model will supply its own slabs, partitions and flights.
import { INTERIOR as I } from './config.js';
import { panelStairs } from './panel-structure.js';

export function lobbyStructure(p, add, items) {
  const f = p.floors[0], { b, tile } = p.block;
  const u = (b.u0 + b.u1) / 2, v = (b.v0 + b.v1) / 2;
  const width = b.u1 - b.u0, depth = b.v1 - b.v0;
  add(u, -0.07, v, width, 0.14, depth, tile);
  add(u, f.h + 0.06, v, width, 0.12, depth, 0xdcd9cc);
  for (const door of f.doors) {
    if (!door.entry) continue;
    const a = door.angle, c = Math.cos(a), s = Math.sin(a);
    // Bridge the thickness of the facade at the threshold.
    add(door.u - s * 0.29, -0.066, door.v + c * 0.29, door.width, 0.12, 0.62, tile, false, 'paint', a);
  }
  for (const wall of f.walls) {
    const { u0, v0, u1, v1, gaps } = wall;
    const du = u1 - u0, dv = v1 - v0, t = I.wallT * (wall.kind === 'core' ? 1.5 : 1);
    function segment(a, b, base = 0) {
      if (a >= b || base >= f.h) return;
      const mid = (a + b) / 2;
      add(u0 + du * mid, (f.h + base) / 2, v0 + dv * mid, Math.abs(du) * (b - a) || t,
        f.h - base, Math.abs(dv) * (b - a) || t, p.pal.wall);
    }
    let prev = 0;
    for (const [a, b] of gaps) {
      segment(prev, a);
      segment(a, b, I.doorH);
      prev = b;
    }
    segment(prev, 1);
  }
  panelStairs(items, p, f, (out, x, y, z, hx, hy, hz, yaw, col) =>
    out.push({ x, y, z, hx, hy, hz, yaw, col, style: 'paint' }));
}

// Detail follows the room that belongs to this door. A shallow plan can
// have only the side screens, with no second door or separate floor.
export function vestibuleFinish(at, door, floor, variant) {
  const room = floor.rooms.find(r => r.kind === 'vestibule' &&
    (r.entry ? r.entry === door.entry : Math.abs((r.u0 + r.u1) / 2 - door.u) < .01));
  if (!room) return;
  const compact = !!room.entry;
  const end = room.v1 - door.v;
  const width = compact ? door.width : room.u1 - room.u0 - .16;
  const tiles = compact ? 2 : Math.max(3, Math.round(end / .76));
  const pitch = (end - .16) / tiles;
  // Join the shell bridge and occupied slab without changing collision.
  const colours = [0x827d72, 0x7d8480, 0x8c8275, 0x867f75];
  for (let j = 0; j < tiles; j++) {
    const z = -.08 - (j + .5) * pitch;
    at(0, .003, z, width, .015, pitch - .006, colours[variant], 'entryStone');
  }
  if (compact) {
    for (const s of [-1, 1]) {
      at(s * 1.37, .1, -.81, .075, .19, .68, 0x495451);
      at(s * 1.37, 2.01, -.81, .075, .049, .68, 0x495451);
    }
    return;
  }
  // Existing letterboxes sit 44 cm from the inner opening. Clip the
  // surrounds to the same bank, without adding solids to its front.
  for (const s of [-1, 1]) {
    const x = s * 1.436;
    for (const y of [.65, 1.551]) at(x, y, 1.076 - end, .238, .04, 1.636, 0x826b51, 'entryMetal');
    for (const z of [.266, 1.886]) at(x, 1.101, z - end, .238, .878, .025, 0xa39d90, 'entryMetal');
    for (let i = 0; i < 5; i++) {
      const z = .44 + i * .318 - end;
      for (let j = 0; j < 4; j++) {
        const y = .78 + j * .213;
        at(s * 1.31, y + .064, z, .04, .013, .246, 0xbdb7a5, 'entryMetal');
        at(s * 1.308, y - .035, z, .013, .04, .121, 0xf1e8ce);
        at(s * 1.3, y - .035, z, .005, .006, .047 + ((i + j + variant) % 4) * .014, 0x807b72);
      }
    }
    const depth = end - .54;
    at(s * 1.527, .147, -.45 - depth / 2, .024, .023, depth, 0x6d6960);
  }
  at(0, .035, .56 - end, 1.34, .009, .806, variant & 1 ? 0x554940 : 0x806346, 'rubber');
  at(0, .016, -end, 1.54, .02, .108, 0xb6b6af, 'entryMetal');
}
