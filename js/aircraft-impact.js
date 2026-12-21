// Sweep the Gripen from its previous pose to the next. At maximum speed a
// single physics step can span 34.5 m. All tests compete on the same 0..1
// time interval, including the motion of the tips as the aircraft banks.
import { Euler, Matrix4, Vector3 } from 'three';
import { hullParts } from './carhull.js';
import { boxHit } from './interior-ray.js';
import { CHUNK } from './config.js';
import { landmarkSolids, solidHas } from './landmarks.js';
import { palacPart } from './palac/plan.js';

// Local x, y, z and clearance radius, in metres (airframes/gripen.js).
// Keep the narrow boarding width separate from the swept delta wing.
const points = [
  [0, -0.05, -7.12, 0.28],
  [0, 0, -6.25, 0.48],
  [0, 0, -5.3, 0.55],
  [0, 0, -4.25, 0.6],
  [0, 0.82, -3.45, 0.53],
  [0, 0, -3.1, 0.64],
  [0, 0, -1.9, 0.75],
  [0, 0, -0.55, 0.86],
  [0, 0, 0.9, 0.85],
  [0, 0, 2.3, 0.8],
  [0, 0, 3.7, 0.76],
  [0, 0, 5, 0.7],
  [0, 0, 6.2, 0.63],
  [0, 1.1, 3.45, 0.5],
  [0, 1.9, 4.1, 0.49],
  [0, 2.73, 4.7, 0.41],
];
for (const s of [-1, 1]) {
  points.push([s * 1.05, 0.24, -3.36, 0.47], [s * 1.65, 0.21, -2.83, 0.43], [s * 2.22, 0.16, -2.24, 0.39]);
  for (let i = 0; i <= 5; i++) {
    const x = 1.15 + i * 0.58;
    points.push([s * x, -0.12, -0.6 + i * 0.8, 0.43], [s * x, -0.12, 4.58, 0.36]);
  }
}
const wheels = [
  [0, -1.12, -3.97, 0.23],
  [1.29, -1.03, 1.53, 0.32],
  [-1.29, -1.03, 1.53, 0.32],
];
const probes = [...points, ...wheels].map(([x, y, z, r]) => ({
  local: new Vector3(x, y, z),
  r,
  start: new Vector3(),
  delta: new Vector3(),
}));
const angles = new Euler(),
  before = new Matrix4(),
  after = new Matrix4();
const parts = [],
  seen = new Set(),
  direction = new Vector3();
function pose(m, a) {
  return m.makeRotationFromEuler(angles.set(a.pitch, a.heading, a.roll, 'YXZ')).setPosition(a.x, a.y, a.z);
}

// Intersect a finite stem or an ellipsoidal crown in scaled coordinates.
function treeTime(p, x, y, z, rx, ry, stem) {
  const a = p.start,
    d = p.delta,
    w = rx + p.r,
    h = ry + p.r;
  const u = (a.x - x) / w,
    v = (a.z - z) / w,
    k = stem ? 0 : (a.y - y) / h;
  const dx = d.x / w,
    dz = d.z / w,
    dy = stem ? 0 : d.y / h;
  const A = dx * dx + dz * dz + dy * dy,
    B = u * dx + v * dz + k * dy,
    C = u * u + v * v + k * k - 1;
  const det = B * B - A * C;
  if (det < 0 || (A < 1e-12 && C > 0)) return Infinity;
  let enter = 0,
    exit = 1;
  if (A >= 1e-12) {
    const root = Math.sqrt(det);
    enter = Math.max(0, (-B - root) / A);
    exit = Math.min(1, (-B + root) / A);
  }
  if (stem) {
    if (Math.abs(d.y) < 1e-9) {
      if (Math.abs(a.y - y) > h) return Infinity;
    } else {
      const t = (y - a.y) / d.y,
        span = h / Math.abs(d.y);
      enter = Math.max(enter, t - span);
      exit = Math.min(exit, t + span);
    }
  }
  return enter <= exit ? enter : Infinity;
}

export function fighterImpact(from, jet, world, dt) {
  pose(before, from);
  pose(after, jet);
  const count = jet._gear.visible ? probes.length : points.length;
  for (let i = 0; i < count; i++) {
    const p = probes[i];
    p.start.copy(p.local).applyMatrix4(before);
    p.delta.copy(p.local).applyMatrix4(after).sub(p.start);
  }
  const x = (from.x + jet.x) / 2,
    z = (from.z + jet.z) / 2;
  const reach = 8 + Math.hypot(jet.x - from.x, jet.z - from.z) / 2;
  const low = Math.min(from.y, jet.y) - 8,
    high = Math.max(from.y, jet.y) + 8;
  let best = 1,
    hit = null;
  function offer(p, t, kind, car = null) {
    if (!(t >= 0 && t <= best) || (hit && t === best)) return;
    best = t;
    hit = {
      t,
      kind,
      car,
      x: p.start.x + p.delta.x * t,
      y: p.start.y + p.delta.y * t,
      z: p.start.z + p.delta.z * t,
    };
  }

  // The slab test takes a non-unit direction here so distance is frame time.
  const box = {};
  function sweepBox(cx, cy, cz, hw, hh, hl, yaw, car = null, dx = 0, dz = 0) {
    box.x = cx;
    box.y = cy;
    box.z = cz;
    box.yaw = yaw;
    for (let i = 0; i < count; i++) {
      const p = probes[i];
      box.hx = hw + p.r;
      box.hy = hh + p.r;
      box.hz = hl + p.r;
      direction.copy(p.delta);
      direction.x -= dx;
      direction.z -= dz;
      const h = boxHit(box, p.start, direction, best);
      if (h) offer(p, h.distance, car ? 'vehicle' : 'building', car);
    }
  }
  for (const c of world.jetVehicles?.() ?? world.carHulls?.() ?? []) {
    if (!c || c === jet || c.gone || c.mesh?.visible === false) continue;
    const distance = (c.speed || 0) * dt,
      range = reach + (c.len ?? 5) + Math.abs(distance);
    if (Math.abs(c.x - x) > range || Math.abs(c.z - z) > range) continue;
    const fighter = c.mesh?.userData?.kind === 'fighter',
      heli = c.rotorSpeed != null;
    const y = (c.y ?? c.mesh?.position?.y ?? 0) - (fighter ? 1.35 : 0);
    const height = fighter
      ? 4.45
      : heli
        ? 2.8
        : (c.tallY ?? c.height ?? world.vehicleHeight?.(c.kind) ?? (c.len > 6 ? 3.5 : 1.55));
    if (y > high || y + Math.max(height, c._tr ? 4 : 0) < low) continue;
    if (fighter) {
      sweepBox(c.x, c.y, c.z, 1.05, 1, 7.3, c.heading, c);
      sweepBox(
        c.x + 3.6 * Math.sin(c.heading),
        c.y - 0.12,
        c.z + 3.6 * Math.cos(c.heading),
        4.2,
        0.22,
        1.35,
        c.heading,
        c,
      );
      continue;
    }
    if (heli) {
      sweepBox(c.x, y + height / 2, c.z, 1.1, height / 2, 3.8, c.heading, c);
      continue;
    }
    const n = hullParts(c, parts),
      yaw = c.heading || 0;
    for (let j = 0; j < n; j++) {
      const b = parts[j];
      const top = j === 1 ? 4 : height; // curtain-side trailer, semitrailer.js
      sweepBox(
        b.x,
        y + top / 2,
        b.z,
        b.hw,
        top / 2,
        b.hl,
        Math.atan2(b.sh, b.ch),
        c,
        -Math.sin(yaw) * distance,
        -Math.cos(yaw) * distance,
      );
    }
  }

  world.trunks?.visitTrees(x, z, reach, (tx, tz, r, base, h, cx, cz, rx, ry) => {
    if (
      base > high ||
      base + h + ry < low ||
      Math.hypot(cx - x, cz - z) > reach + rx + Math.hypot(tx - cx, tz - cz)
    )
      return;
    for (let i = 0; i < count; i++) {
      const p = probes[i];
      if (base + h >= low) offer(p, treeTime(p, tx, base + h / 2, tz, r, h / 2, true), 'tree');
      if (base + h - ry <= high) offer(p, treeTime(p, cx, base + h, cz, rx, ry, false), 'tree');
    }
  });

  // Close the vertical sides of each footprint, including courtyard walls.
  // A descent through a roof or climb into a skyway can miss every side.
  function wall(ring, bot, top) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, az] = ring[j],
        [bx, bz] = ring[i];
      if (
        Math.min(ax, bx) > x + reach ||
        Math.max(ax, bx) < x - reach ||
        Math.min(az, bz) > z + reach ||
        Math.max(az, bz) < z - reach
      )
        continue;
      sweepBox(
        (ax + bx) / 2,
        (bot + top) / 2,
        (az + bz) / 2,
        Math.hypot(bx - ax, bz - az) / 2,
        (top - bot) / 2,
        0,
        Math.atan2(az - bz, bx - ax),
      );
    }
  }
  function prism(s, base) {
    const bot = base + s.bot,
      top = base + s.top;
    if (top < low || bot > high) return;
    wall(s.ring, bot, top);
    if (s.holes) for (const hole of s.holes) wall(hole, bot, top);
    for (let i = 0; i < count; i++) {
      const p = probes[i],
        a = p.start,
        d = p.delta;
      if (Math.abs(d.y) < 1e-9) continue;
      const t = ((d.y < 0 ? top + p.r : bot - p.r) - a.y) / d.y;
      if (t >= 0 && t <= best && solidHas(s, a.x + t * d.x, a.z + t * d.z)) offer(p, t, 'building');
    }
  }
  const index = world.city?.chunkIndex;
  seen.clear();
  if (index)
    for (let a = Math.floor((x - reach) / CHUNK); a <= Math.floor((x + reach) / CHUNK); a++) {
      for (let b = Math.floor((z - reach) / CHUNK); b <= Math.floor((z + reach) / CHUNK); b++) {
        const cell = index.get(a + ',' + b);
        if (!cell) continue;
        for (const f of cell.buildings) {
          if (seen.has(f) || (world.interiors?.palac?.ready && palacPart(f))) continue;
          seen.add(f);
          const lm = landmarkSolids(f);
          const bb = f._bb;
          if (
            !lm &&
            bb &&
            (bb.minX > x + reach || bb.maxX < x - reach || bb.minZ > z + reach || bb.maxZ < z - reach)
          )
            continue;
          if (lm) {
            const base = world._base(f);
            for (const s of lm) prism(s, base);
          } else if (!world.interiors?.hidden?.has(f._id)) {
            prism({ ring: f.o, holes: f.i, top: f.h, bot: f.y ?? 0 }, world._base(f));
          }
        }
      }
    }
  // Active shells, broken walls, shops and the mall have their own geometry.
  if (world.interiors?.traceImpact)
    for (let i = 0; i < count; i++) {
      const p = probes[i],
        length = p.delta.length();
      if (length < 1e-8) continue;
      const h = world.interiors.traceImpact(
        p.start,
        direction.copy(p.delta).divideScalar(length),
        length * best + p.r,
      );
      if (h) offer(p, Math.max(0, (h.distance - p.r) / length), 'building');
    }
  return hit;
}
