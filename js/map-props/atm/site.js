import { distPointToSegment, pointInPolygon, polygonArea } from '../../geo.js';
import { propFacing } from '../../furniture.js';
import { entranceOf } from '../../interiors.js';
import { nearestSeg } from '../../roadsegments.js';
import { bayAt, vergeAt } from '../../streets.js';
import { segDist } from '../../roofclear.js';

// The datum is the wall plane for a built-in terminal, the centre of the
// footprint otherwise. Keep the 90 cm hood and the user's standing room clear.
const HALF = .46;
const WALK = new Set(['footway', 'pedestrian', 'path']);
const RADII = { bench: 1, picnic: 1.6, shelter: 2, recycling: 2, bikerack: 1.2,
  locker: 1.6, vending: .66, charger: .6, billboard: 1.65, cabinet: .5 };

function inside(b, x, z) {
  return b.o?.length >= 3 && pointInPolygon(x, z, b.o) &&
    !b.i?.some(hole => pointInPolygon(x, z, hole));
}

function offset(p, u, v) {
  return [p.x + p.nz * u + p.nx * v, p.z - p.nx * u + p.nz * v];
}

function nearLine(points, a, b, pad, closed = false) {
  if (!points?.length) return false;
  const x0 = Math.min(a[0], b[0]) - pad, x1 = Math.max(a[0], b[0]) + pad;
  const z0 = Math.min(a[1], b[1]) - pad, z1 = Math.max(a[1], b[1]) + pad;
  for (let i = closed ? 0 : 1, j = closed ? points.length - 1 : 0; i < points.length; j = i++) {
    const c = points[j], d = points[i];
    if ((c[0] < x0 && d[0] < x0) || (c[0] > x1 && d[0] > x1) ||
        (c[1] < z0 && d[1] < z0) || (c[1] > z1 && d[1] > z1)) continue;
    if (segDist(a, b, c, d) < pad) return true;
  }
  return false;
}

function room(p, cell, taken, node) {
  const wall = !!p.host;
  const base = offset(p, 0, wall ? .2 : 0), user = offset(p, 0, .86);
  const left = offset(p, -HALF, wall ? .045 : -.4), right = offset(p, HALF, wall ? .045 : -.4);
  const approach = wall ? offset(p, 0, .49) : base;
  // The host itself can wrap around a corner and close the approach.
  for (const list of [cell.buildings, cell.water, cell.pools]) for (const b of list ?? []) {
    if (!b.o || b.y > 2.1) continue;
    if (inside(b, ...base) || inside(b, ...user)) return false;
    for (const ring of [b.o, ...b.i ?? []]) {
      if (nearLine(ring, left, right, .025, true) ||
          nearLine(ring, approach, user, HALF, true)) return false;
    }
    if (!wall && list === cell.buildings && nearLine(b.o, base, user, 2.5, true)) {
      const door = entranceOf({ ...b }, cell.roads, cell.buildings);
      if (door && distPointToSegment(door.x, door.z, ...base, ...user) < door.w / 2 + .75) return false;
    }
  }
  const gap = {};
  let paved = cell.paved?.some(b => inside(b, ...user));
  for (const r of cell.roads ?? []) {
    if (r.br || r.tun || !r.p?.length) continue;
    const half = (r.w || 3) * .5;
    const s = nearestSeg(r, ...base, half + 4, gap);
    if (gap.d === Infinity) continue;
    if (!r.d && WALK.has(r.t)) {
      // Allow the customer on the walk, but keep the machine off its axis.
      if (gap.d < (wall ? .58 : Math.min(1.7, half + .52))) return false;
      if (gap.d < half + 1.65) paved = true;
      continue;
    }
    const verge = vergeAt(r, s, gap.e > 0 ? 1 : 0);
    const walk = verge.u && verge.t === 1 ? Math.min(1.05, verge.w) : 0;
    if (walk && gap.d < half + verge.w + 1.6) paved = true;
    if (gap.d < half + bayAt(r, s, gap.e) + (wall ? .53 : .65) + walk) return false;
    const t = nearestSeg(r, ...user, half + 4, gap);
    if (gap.d < half + bayAt(r, t, gap.e) + .42) return false;
  }
  for (const r of cell.rails ?? []) if (!r.br && !r.tun && nearLine(r.p, base, user, 2.7)) return false;
  for (const f of cell.barriers ?? []) if (nearLine(f.p, base, user, .5)) return false;
  const close = (x, z, radius) => distPointToSegment(x, z, ...base, ...user) < radius + HALF;
  let apron = .62;
  for (const f of cell.furniture ?? []) {
    if (f === node) continue;
    if (f.k === 'atm' && f.p?.[0] && Math.hypot(f.p[0][0]-p.x, f.p[0][1]-p.z) < 3.5) apron = .465;
    if (f.k !== 'atm' && f.p?.[0] && close(...f.p[0], RADII[f.k] ?? .31)) return false;
  }
  for (const list of [cell.trees, cell.signs, cell.crossings]) {
    for (const f of list ?? []) if (f.p?.[0] && close(...f.p[0], list === cell.crossings ? 1.5 : .35)) return false;
  }
  for (const q of taken) if (segDist(base, user, q.base, q.user) < .96) return false;
  p.base = base;
  p.user = user;
  p.apron = paved ? 0 : apron;
  return true;
}

function ground(p, terrain, y) {
  // Sample again at the actual site. A mapped point on the wrong side of
  // a kerb, or just inside a building, need not have the pavement's height.
  const height = ([x, z]) => terrain?.heightAt ? terrain.heightAt(x, z) : y;
  const rear = p.host ? .035 : -.37, front = p.host ? .145 : .19;
  const levels = [height(p.base)];
  for (const u of [-.38, .38]) {
    levels.push(height(offset(p, u, rear)), height(offset(p, u, front)));
  }
  const low = Math.min(...levels), high = Math.max(...levels);
  if (!(high - low <= .23 && Math.abs(height(p.user) - high) <= .28)) return null;
  if (p.apron) {
    const r = p.apron, back = p.host ? 0 : -.46;
    const corners = [[-r,1.31],[r,1.31],[r,back],[-r,back]];
    const heights = corners.map(([u,v]) => height(offset(p,u,v)));
    if (heights.every(t => Math.abs(t - high) < .16)) {
      p.pad = corners.map(([u,v], i) => [u, heights[i] - high + .075, v - front]);
    }
  }
  return { ...p, h: Math.atan2(p.nx, p.nz), y: high, bottom: low - .045 };
}

function locate(x, y, z, h, f, cell, terrain, taken) {
  const meta = f?.meta ?? {};
  if (/^(yes|true|1|room|area|corridor)$/i.test(meta.indoor) ||
      /^(indoors?|underground|roof|rooftop|underwater)$/i.test(meta.location)) return null;
  const wall = /wall|facade|building/i.test([meta.support, meta.location].join(' '));
  const free = !wall && /^(ground|free_?standing|pedestal)$/i.test(meta.support);
  const fx = Math.sin(h), fz = Math.cos(h), candidates = [];
  let enclosed = false, byWall = false;
  for (const host of cell.buildings ?? []) {
    if (!host.o || host.y > 2.1) continue;
    const within = inside(host, x, z);
    enclosed ||= within;
    if (free || host._lm || host._stopShelter || host.t === 'roof' ||
        host.y > .45 || host.h < 2.05) continue;
    for (const ring of [host.o, ...host.i ?? []]) {
      const outer = ring === host.o, area = polygonArea(ring);
      if (Math.abs(area) < 1) continue;
      const sign = Math.sign(area) * (outer ? 1 : -1);
      let door;
      for (let i = 0; i < ring.length; i++) {
        const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
        const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
        const d = distPointToSegment(x, z, ax, az, bx, bz);
        if (d > (wall ? 2.4 : within ? 1.8 : 1.25)) continue;
        byWall = true;
        if (L < 1.04 || (outer && host._pw?.[i])) continue;
        const nx = sign * dz / L, nz = -sign * dx / L;
        if (!within && (x - ax) * nx + (z - az) * nz < -.12) continue;
        const along = ((x - ax) * dx + (z - az) * dz) / L;
        // entranceOf normally caches on the building. A furniture pass must
        // neither write that cache nor decide the door for a neighbouring cell.
        if (outer && Math.abs(area) >= 14) door ??= entranceOf({ ...host }, cell.roads, cell.buildings);
        const clear = door?.i === i ? door.w / 2 + .75 : 0;
        const centre = clear ? door.t * L : 0;
        const slots = [along, along - 1, along + 1];
        if (clear) slots.push(centre - clear, centre + clear);
        for (const slot of slots) {
          const a = Math.min(L - .51, Math.max(.51, slot));
          if (Math.abs(a - along) > 1.95 || Math.abs(a - centre) < clear - .001) continue;
          const px = ax + a * dx / L, pz = az + a * dz / L;
          const cost = Math.hypot(px - x, pz - z) - .36 * (nx * fx + nz * fz);
          candidates.push({ x: px, z: pz, nx, nz, host, cost });
        }
      }
    }
  }
  if (wall || byWall || enclosed) {
    candidates.sort((a, b) => a.cost - b.cost || a.x - b.x || a.z - b.z);
  } else {
    // A survey on a footway centreline may be set back to its edge. Never
    // drag an isolated point out of a traffic lane or over to a distant wall.
    const gap = {};
    let back = 0;
    for (const r of cell.roads ?? []) {
      if (r.d || r.br || r.tun || !r.p || !WALK.has(r.t)) continue;
      nearestSeg(r, x, z, 2, gap);
      back = Math.max(back, Math.min(1.75, (r.w || 3) / 2 + .57) - gap.d);
    }
    candidates.push({ x: x - fx * back, z: z - fz * back, nx: fx, nz: fz });
  }
  for (const p of candidates) {
    if (!room(p, cell, taken, f)) continue;
    const site = ground(p, terrain, y);
    if (site) return site;
  }
  return null;
}

export function atmSite(x, y, z, h, f, cell = {}, terrain) {
  const taken = [];
  // Adjacent terminals can snap to the very same spot beside a door.
  // Re-evaluate the earlier nodes in their stable tile order, without a
  // mutable reservation table surviving a rebuild or a worker transfer.
  for (const other of cell.furniture ?? []) {
    if (other === f || (f?._id != null && f._id === other._id)) break;
    if (other.k !== 'atm' || !other.p?.[0]) continue;
    const [a, b] = other.p[0];
    if (Math.hypot(a - x, b - z) > 6) continue;
    const site = locate(a, y, b, propFacing(cell, other), other, cell, terrain, taken);
    if (site) taken.push(site);
  }
  return locate(x, y, z, h, f, cell, terrain, taken);
}
