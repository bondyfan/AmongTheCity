// Plan coordinates: u along the frontage, +v from the street into the house.
// No scene objects or mutable gameplay state are kept on a streamed feature.
import { INTERIOR as I } from './config.js';
import { flatWindows, roomExtension } from './panel-windows.js';
import { pointInPolygon } from './geo.js';

const clamp = (x, a, b) => Math.max(a, Math.min(x, b));
const rect = (u0, v0, u1, v1) => ({ u0, v0, u1, v1 });
export function local(fr, x, z) {
  return { u: (x - fr.cx) * fr.ux + (z - fr.cz) * fr.uz, v: (x - fr.cx) * fr.vx + (z - fr.cz) * fr.vz };
}
const colours = {
  slab: [0x568378, 0xb6ccc0, 0xaaa79c, 0x774832],
  tower: [0x3c617b, 0xb1c4cf, 0x979fa3, 0x75442d],
  point: [0x985139, 0xe3c39a, 0xb6a995, 0x704232],
  narrow: [0x557056, 0xc3caab, 0xadaea0, 0x875531],
};
const names = [
  'Novákovi',
  'Dvořáková',
  'Šimkovi',
  'Černý',
  'Veselá',
  'Procházkovi',
  'Jelínek',
  'Horákovi',
  'Pokorná',
  'Kovářovi',
  'Růžička',
  'Svobodovi',
  'Králová',
  'Hájek',
  'Malí',
  'Fialovi',
  'Beneš',
  'Kučerová',
];

// Find an inscribed rectangle for stepped, angled and courtyard outlines.
// The histogram stack tries every contiguous band, in linear time per row.
function interiorBounds(p) {
  const { hu, hv } = p.fr,
    mx = hu - (hu < 4 ? 0.32 : 0.52),
    mz = hv - (hv < 3.25 ? 0.32 : 0.52);
  if (!p.holes?.length && p.area / (4 * hu * hv) > 0.986) return rect(-mx, -mz, mx, mz);
  const rings = [p.ring, ...(p.holes || [])].map((r) =>
    r.map(([x, z]) => {
      const { u, v } = local(p.fr, x, z);
      return [u, v];
    }),
  );
  const holes = rings.slice(1);
  const nx = Math.min(100, Math.ceil(mx * 3)),
    nz = Math.min(64, Math.ceil(mz * 3));
  const du = (2 * mx) / nx,
    dv = (2 * mz) / nz,
    heights = new Int32Array(nx + 1);
  let best = null,
    score = 0;
  for (let j = 0; j < nz; j++) {
    const v = -mz + (j + 0.5) * dv,
      stack = [];
    for (let i = 0; i <= nx; i++) {
      const u = -mx + (i + 0.5) * du;
      const inside = i < nx && pointInPolygon(u, v, rings[0]) && !holes.some((r) => pointInPolygon(u, v, r));
      const h = (heights[i] = inside ? heights[i] + 1 : 0);
      let start = i;
      while (stack.length && stack.at(-1).h > h) {
        const prev = stack.pop();
        start = prev.start;
        const x0 = -mx + start * du + (start ? 0.42 : 0),
          z0 = -mz + (j + 1 - prev.h) * dv + (j + 1 > prev.h ? 0.42 : 0);
        const x1 = -mx + i * du - (i < nx ? 0.42 : 0),
          z1 = -mz + (j + 1) * dv - (j + 1 < nz ? 0.42 : 0);
        const w = x1 - x0,
          d = z1 - z0;
        if (w >= 6.65 && d >= 4.82 && w * d > score) {
          score = w * d;
          best = rect(x0, z0, x1, z1);
        }
      }
      if (h && (!stack.length || stack.at(-1).h < h)) stack.push({ start, h });
    }
  }
  return best;
}

function section(c, front, back, hall, steps, mirror) {
  const stairU = c + (mirror ? 1 : -1) * 1.02,
    liftU = c + (mirror ? -1 : 1) * 1.45;
  const shaft = rect(stairU - 1.45, front, stairU + 1.45, back);
  const ls = rect(liftU - 1.02, front, liftU + 1.02, front + 2.06);
  return {
    c,
    stairU,
    liftU,
    shaft,
    steps,
    run: shaft,
    land: rect(c - 2.47, hall, c + 2.47, front),
    lift: { shaft: ls, doorOnV1: false, side: mirror ? -1 : 1 },
  };
}

// In a stepped building the longest edge need not be the best frontage.
// Try both axes without mutating the frame used by the fallback planner.
function fit(p, e) {
  const f = p.fr;
  const axes = [{ ...f }, { ...f, ux: f.vx, uz: f.vz, vx: -f.ux, vz: -f.uz, hu: f.hv, hv: f.hu }];
  // In a terrace the two long walls can both belong to neighbours. Prefer
  // rows along the exposed facades, and keep the original axis on a tie.
  if (p.rows.party?.some(Boolean)) {
    let along = 0, across = 0;
    for (let i = 0; i < p.ring.length; i++) {
      if (p.rows.party[i] > 0) continue;
      const a = p.ring[i], b = p.ring[(i + 1) % p.ring.length];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      along += Math.abs(dx * f.ux + dz * f.uz);
      across += Math.abs(dx * f.vx + dz * f.vz);
    }
    if (across > along * 1.15) axes.reverse();
  }
  for (const fr of axes) {
    if (fr.hu < 3.32 || fr.hv < 2.73) continue;
    if (e.nx * fr.vx + e.nz * fr.vz > 0) {
      for (const k of ['ux', 'uz', 'vx', 'vz']) fr[k] *= -1;
    }
    fr.yaw = Math.atan2(-fr.uz, fr.ux);
    const b = interiorBounds({ ...p, fr });
    if (!b || b.u1 - b.u0 < 6.65 || b.v1 - b.v0 < 4.82) continue;
    // The inscribed grid samples cell centres. On a shallow jog a room can
    // still end inside the masonry. Keep the row behind the inner wall face.
    if (p.ring.length > 4 || p.area < 3.99 * fr.hu * fr.hv) {
      let lo = b.v0, hi = b.v1;
      for (const point of p.ring) {
        const { u, v } = local(fr, ...point);
        if (u < b.u0 - 0.53 || u > b.u1 + 0.53) continue;
        if (Math.abs(v - b.v0) < 0.4) lo = Math.max(lo, v + I.extT + I.linT);
        if (Math.abs(v - b.v1) < 0.4) hi = Math.min(hi, v - I.extT - I.linT);
      }
      if (hi - lo >= 4.82) { b.v0 = lo; b.v1 = hi; }
    }
    return { fr, b };
  }
}

// The approach from the street needs all addresses, but no floors or flats.
// Use the identical fit on both sides of the detail transition.
export function panelFront(p) {
  const { entrance: e, storeys } = p;
  if (!e || storeys < 2) return false;
  const fitted = fit(p, e);
  if (!fitted) return false;
  const { fr, b } = fitted;
  const w = b.u1 - b.u0,
    d = b.v1 - b.v0;
  const type = d < 8.5 ? 'narrow' : w / d > 1.85 ? 'slab' : storeys >= 9 ? 'tower' : 'point';
  const [ink, paint, tile, wood] = colours[type];
  const seed = Math.abs(Math.imul(Math.round(fr.cx * 10), 7919) ^ (Math.round(fr.cz * 10) * 97));
  const ent = local(fr, e.x, e.z);
  const entrances = [e];
  // Long slabs have multiple addresses on the same elevation. Keep the
  // surveyed primary entrance, and cut extra bays only on that same edge.
  if (w > 51 && e.len > w * 0.84 && Math.abs(ent.u) < 3 && ent.v < b.v0) {
    const count = Math.floor((w - 10) / 40);
    for (let n = 1; n <= count; n++)
      for (const sign of [-1, 1]) {
        const t = 0.5 + (sign * n) / (2 * count + 1);
        const a = p.ring[e.i],
          z = p.ring[(e.i + 1) % p.ring.length];
        entrances.push({ ...e, t, x: a[0] + (z[0] - a[0]) * t, z: a[1] + (z[1] - a[1]) * t });
      }
  }
  return { fr, b, type, ink, paint, tile, wood, seed, ent, entrances };
}

export function panelPlan(p) {
  const layout = panelFront(p);
  if (!layout) return false;
  planFloors(p, layout);
  if (p.occupants || layout.entrances.length !== 1) return true;

  // A shallow row house may have just one exposed side, with the stairs
  // occupying that entire frontage. Retry only an otherwise empty plan.
  const { fr, b, ent } = layout;
  const reverse = {
    ...layout,
    fr: { ...fr, ux: -fr.ux, uz: -fr.uz, vx: -fr.vx, vz: -fr.vz, yaw: Math.atan2(fr.uz, -fr.ux) },
    b: rect(-b.u1, -b.v1, -b.u0, -b.v0),
    ent: { u: -ent.u, v: -ent.v },
  };
  const narrow = b.u1 - b.u0 < 12.5;
  for (const candidate of narrow ? [layout, reverse] : [reverse]) {
    const trial = { ...p, floors: [] };
    planFloors(trial, candidate, candidate === layout);
    if (!trial.occupants) continue;
    const { u, v } = candidate.ent;
    const { front, cores } = trial.block;
    if (v > front - 0.6 && Math.abs(cores[0].c - u) < 2.98) continue;
    Object.assign(p, trial);
    break;
  }
  return true;
}

function planFloors(p, layout, switchEnd = false) {
  const { fr, b, type, ink, paint, tile, wood, seed, ent, entrances } = layout;
  p.fr = fr;
  const { storeys, sH } = p;
  const w = b.u1 - b.u0, d = b.v1 - b.v0;
  const steps = Math.ceil(sH / 0.36);
  // True facade faces in plan coordinates. A stepped footprint can continue
  // several metres past the inscribed rectangle at the end of a row.
  const sides = [p.ring, ...(p.holes ?? [])].flatMap(ring => {
    const points = ring.map(([x, z]) => local(fr, x, z));
    return points.map((a, i) => [a, points[(i + 1) % points.length]]);
  });
  const windowsFor = flatWindows(p, sides);
  const rowDepths = new Map();
  const flush = (x0, x1, v, side) => sides.some(([a, z]) => {
    if (Math.min(a.u, z.u) > x0 || Math.max(a.u, z.u) < x1 || Math.abs(z.u - a.u) < 0.1) return false;
    const inset = x => side * (a.v + (z.v - a.v) * (x - a.u) / (z.u - a.u) - v);
    return Math.min(inset(x0), inset(x1)) >= 0 && Math.max(inset(x0), inset(x1)) < I.extT + I.linT + 0.2;
  });
  const back = b.v1 - 0.09,
    front =
      back -
      Math.min(d - 1.74, Math.max(3.88, steps * 0.284 + 1.27), type === 'tower' ? Math.max(3.83, d * 0.44) : 5.8);
  const hall = front - Math.min(front - b.v0 - 0.1, type === 'tower' ? 3.15 : type === 'point' ? 2.65 : 2.24);
  const middle = (hall + front) / 2;
  const offsets = entrances.map((door) => local(fr, door.x, door.z)).sort((a, b) => a.u - b.u);
  const cores = offsets.map(({ u }, i) => {
    const centre = (b.u0 + b.u1) * 0.5;
    let c = entrances.length === 1 ? (type === 'tower' ? centre : clamp(u, centre - w * 0.12, centre + w * 0.12)) : u;
    if (w < 12.5) c = switchEnd ? b.u1 - 2.51 : b.u0 + 2.51;
    if (ent.v >= front - 0.57 && Math.abs(ent.u - c) < 3.15) c = ent.u > centre ? b.u0 + 2.51 : b.u1 - 2.51;
    return section(c, front, back, hall, steps, (seed + i) % 2 === 1);
  });
  // Point towers have a bank of paired lifts either side of the stairs.
  const lifts = [...cores];
  if (type === 'tower' && w > 14 && d > 10 && cores.length === 1) {
    const c = cores[0],
      side = -c.lift.side,
      x = c.stairU + side * 2.47;
    const shaft = rect(x - 1.02, front, x + 1.02, front + 2.06);
    if (shaft.u0 > b.u0 && shaft.u1 < b.u1) {
      c.extra = { liftU: x, lift: { shaft, doorOnV1: false, side } };
      lifts.push(c.extra);
    }
  }
  const primary = cores.reduce((a, b) => (Math.abs(a.c - ent.u) < Math.abs(b.c - ent.u) ? a : b));
  p.core = primary;
  p.lift = primary.lift;
  p.block = { type, b, front, hall, middle, back, ink, paint, tile, wood, seed, cores, lifts, entrances };
  p.pal = { ...p.pal, floor: tile, wall: 0xe9e5d9, trim: ink };
  p.label = 'Panelový dům';
  let no = 0;
  for (let fi = 0; fi < storeys; fi++) {
    const y = p.y0 + fi * sH + (fi ? 0 : I.groundLift),
      h = sH - I.slabT - (fi ? 0 : I.groundLift);
    const floor = {
      y,
      h,
      walls: [],
      open: [],
      rooms: [],
      rails: [],
      doors: [],
      lamps: [],
      props: [],
      units: [],
      corridorV: middle,
    };
    p.floors.push(floor);
    const { walls, doors, rooms, lamps } = floor;
    const wall = (u0, v0, u1, v1, kind = 'wall', gap, width = 1.22) => {
      const len = Math.hypot(u1 - u0, v1 - v0);
      if (len < 0.08) return;
      const gaps = gap === undefined ? [] : [[(gap - width / 2) / len, (gap + width / 2) / len]];
      walls.push({ u0, v0, u1, v1, hTop: h, kind, gaps });
    };
    const lamp = (u, v, room = false) => lamps.push({ u, v, room, id: 'L' + fi + '.' + lamps.length });
    const door = (u, v, role, width, side = 1, extra = {}) => {
      const item = { id: 'D' + fi + '.' + doors.length, fi, u, v, role, width, side, ...extra };
      doors.push(item);
      return item;
    };
    rooms.push({ ...rect(b.u0, hall, b.u1, front), kind: fi ? 'corridor' : 'lobby' });
    for (const core of cores) {
      const { shaft: s } = core;
      if (fi) floor.open.push(s);
      wall(s.u0, front, s.u0, back, 'core');
      wall(s.u1, front, s.u1, back, 'core');
      wall(s.u0, back, s.u1, back, 'core');
      if (fi === 0) rooms.push({ ...s, kind: 'stairs' });
      if (fi < storeys - 1) floor.stair = { rect: s, steps: steps * 2, axis: 'v', y0: y, y1: p.y0 + (fi + 1) * sH };
    }
    for (const core of lifts) {
      const { lift, liftU } = core,
        l = lift.shaft;
      if (fi) floor.open.push(l);
      wall(l.u0, front, l.u1, front, 'core', 1.02, 1.28);
      wall(l.u0, l.v1, l.u1, l.v1, 'core');
      const outside = lift.side === 1 ? l.u1 : l.u0;
      wall(outside, front, outside, back, 'core');
      door(liftU, front, 'lift', 1.28, 1, { core });
      lamp(liftU, middle);
    }
    const nl = Math.ceil(w / 5.6);
    for (let j = 0; j < nl; j++) {
      const u = b.u0 + ((j + 0.5) * w) / nl;
      if (!lamps.some((l) => Math.abs(l.u - u) < 2.4)) lamp(u, middle);
    }
    if (fi) {
      // Continuous end walls also close the short ends of the landing.
      for (const u of [b.u0, b.u1]) {
        if (!cores.some(core => Math.abs(Math.abs(u - core.c) - 2.47) < 0.14))
          wall(u, b.v0 - 0.18, u, back + 0.21, 'partition');
        else wall(u, b.v0 - 0.18, u, front, 'partition');
      }
    }
    if (!fi) {
      for (const entry of entrances) {
        const { u, v } = local(fr, entry.x, entry.z);
        const angle = Math.atan2(entry.nx, entry.nz) - fr.yaw;
        door(u, v, 'entry', entry.w, 1, { angle, entry });
        if (v < b.v0 && hall - v > 2.16 && u > b.u0 + 1.65 && u < b.u1 - 1.65 && Math.cos(angle) > 0.94) {
          const end = Math.min(hall, v + (type === 'tower' ? 3.8 : 2.8));
          for (const x of [u - 1.62, u + 1.62]) wall(x, b.v0 - 0.12, x, hall);
          wall(u - 1.62, end, u + 1.62, end, 'wall', 1.62, 1.58);
          door(u, end, 'vestibule', 1.58);
          rooms.push({ ...rect(u - 1.62, b.v0, u + 1.62, end), kind: 'vestibule' });
          lamp(u, (b.v0 + end) * 0.5);
        } else {
          // A shallow or end-on entrance shares the landing. The glazed
          // screens flank the path rather than cutting across the corridor.
          rooms.push({ ...rect(u - 1.4, v, u + 1.4, v + 1.65), kind: 'vestibule', entry });
          floor.compact = true;
        }
      }
    }
    if (!fi && !floor.compact) {
      // Close off the service space on either side of the entrance paths.
      let at = b.u0;
      for (const { u } of offsets) {
        wall(at, hall, u - 1.62, hall);
        at = u + 1.62;
      }
      wall(at, hall, b.u1, hall);
    }
    // A row of flats, or storage rooms on the ground floor. Leave a
    // continuous strip straight in from each door, also used by residents.
    function row(lo, hi, side) {
      // An entrance along a projecting wing may lie beyond the landing.
      lo = Math.max(b.u0, lo);
      hi = Math.min(b.u1, hi);
      const minDepth = side > 0 ? back - front : hall - b.v0,
        line = side > 0 ? front : hall;
      if (hi - lo < 1.59 || minDepth < 2.52) return;
      if (!fi && ent.v > front - 0.64 && ent.u >= lo - 1 && ent.u <= hi + 1) return;
      const n = Math.max(1, Math.round((hi - lo) / (fi ? (type === 'tower' ? 6.6 : 8.1) : 6)));
      const span = (hi - lo) / n;
      const key = side + '/' + lo;
      if (fi && !rowDepths.has(key)) {
        const depths = [];
        for (let j = 0; j < n; j++) {
          const a = lo + span * j;
          depths.push(minDepth + roomExtension(sides, a, a + span, line + side * minDepth, side));
        }
        rowDepths.set(key, depths);
      }
      const depths = fi && rowDepths.get(key);
      for (let j = 0; j < n; j++) {
        const a = lo + span * j,
          z = a + span,
          u = a + span * 0.5,
          depth = fi ? depths[j] : minDepth,
          end = line + side * depth;
        const r = rect(a, Math.min(end, line), z, Math.max(end, line));
        wall(a, line, z, line, 'wall', span / 2);
        // Run partitions into the facade reveal, including the last 11 cm
        // behind the rear row. At a recess the outer skin is too far away:
        // return the wall across the end of the room instead.
        const edge = end + side * 0.23;
        if (j) {
          const far = fi ? Math.max(depths[j - 1], depth) : depth;
          wall(a, line, a, line + side * (far + 0.23), fi ? 'partition' : 'wall');
        }
        if (depth > minDepth) {
          const start = line + side * minDepth;
          if (!j) wall(a, start, a, edge, 'partition');
          if (j === n - 1) wall(z, start, z, edge, 'partition');
        }
        const leaf = door(u, line, 'cellar', 1.22, side, {
          num: 0, name: fi ? 'Komora' : j ? 'Sklepy' : 'Kočárkárna',
        });
        if (!fi) {
          rooms.push({ ...r, kind: 'storage' });
          continue;
        }
        const unit = { ...r, door: leaf, span, depth, side };
        if (span >= 6.7 && depth >= 3.25) unit.split = a + Math.min(3, span * 0.36);
        unit.windows = windowsFor(fi, unit);
        if (!flush(a, z, end, side)) {
          const v = end + side * I.wallT / 2;
          const gaps = unit.windows.map(({ left, right }) => [0.5 + left / span, 0.5 + right / span]);
          const pane = unit.windows[0];
          walls.push({ u0: a, u1: z, v0: v, v1: v, hTop: h, kind: 'partition', gaps,
            sill: pane?.base, lintel: pane?.top });
        }
        // A shared wall can leave a whole bay landlocked. Keep the door
        // and shelves accessible without putting a resident behind it.
        if (!unit.windows.length) {
          rooms.push({ ...r, kind: 'storage' });
          lamp(u, line + side * depth * 0.56);
          continue;
        }
        leaf.role = 'flat';
        leaf.num = ++no;
        leaf.name = names[(seed + no * 5) % names.length];
        unit.variation = (seed + no * 7) % 11;
        rooms.push({ ...r, kind: 'living' });
        floor.units.push(unit);
        lamp(u, line + side * depth * 0.56, true);
        // Enclosed bedroom at the window end of wide units.
        if (unit.split != null) {
          const split = unit.split;
          const bath = depth > 5.85;
          wall(split, line, split, edge, 'partition', bath ? 3.11 : depth * 0.46, 1.25);
          if (bath) {
            unit.bath = true;
            const face = line + side * 2.21;
            wall(a, face, split, face, 'partition', (split - a) * 0.64, 1.02);
            rooms.push({ ...rect(a, Math.min(line, face), split, Math.max(line, face)), kind: 'bath' });
            lamp((a + split) * 0.5, line + side * 1.14, true);
          }
          rooms.push({ ...rect(a, r.v0, split, r.v1), kind: 'bedroom' });
        }
      }
    }
    let from = b.u0;
    for (const core of cores) {
      row(from, Math.min(core.c - 2.47, core.extra?.lift.shaft.u0 ?? Infinity), 1);
      from = Math.max(core.c + 2.47, core.extra?.lift.shaft.u1 ?? -Infinity);
    }
    row(from, b.u1, 1);
    if (fi) row(b.u0, b.u1, -1);
  }
  p.occupants = no;
}
