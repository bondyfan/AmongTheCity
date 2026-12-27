// One listener probe for the whole street. Coordinates are absolute metres,
// y is the walker's feet (including a moving lift), never the chase camera.
import { distPointToSegment, pointInPolygon } from './geo.js';
import { local } from './panel-plan.js';
import { toWorld } from './airport-plan.js';
import { PRG, SEZ, LGG, inHall } from './airport-halls.js';
import { arcadeOpening } from './soundscapes/venues.js';

const near = (distance, reach) => Math.max(0, 1 - distance / reach);
const within = (r, u, v) => r && u >= r.u0 && u <= r.u1 && v >= r.v0 && v <= r.v1;

function depth(ring, x, z) {
  let d = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j], b = ring[i];
    d = Math.min(d, distPointToSegment(x, z, a[0], a[1], b[0], b[1]));
  }
  return d;
}

// Flat windows are clipped to the room by the plan generator. In other
// buildings use the shell's spatial grid, including its rotated shop fronts.
function glassDistance(m, floor, flat, u, v, x, z) {
  let d = Infinity;
  if (flat) {
    const du = u - flat.door.u, dv = flat.depth - flat.side * (v - flat.door.v);
    for (const w of flat.windows) {
      d = Math.min(d, Math.hypot(Math.max(0, w.left - du, du - w.right), dv + w.reach));
    }
  } else {
    m._cellsAround?.(x, z, 4, ids => {
      for (const i of ids) {
        const p = m.pieces[i];
        if (p.kind !== 'glass' || p.dead || p.y <= floor.y || p.y >= floor.y + m.plan.sH) continue;
        const dx = Math.cos(p.yaw) * p.hx, dz = -Math.sin(p.yaw) * p.hx;
        d = Math.min(d, distPointToSegment(x, z, p.x - dx, p.z - dz, p.x + dx, p.z + dz));
      }
    });
  }
  return d;
}

// A pressure ratio for the low end and a low-pass corner for the detail.
// A doorway or a hole admits a much brighter direct component than glass.
function room(gain, hz, opening, inside) {
  return { gain: gain + (0.9 - gain) * opening, hz: hz + (13000 - hz) * opening ** 2, inside };
}

// Only an actual hole transmits a direct sound. Bound the 3D query sphere
// by both slabs, including for short storeys and half-height landings.
function throughGlass(sim, x, floor, z, height) {
  const radius = Math.min(1.8, height * 0.49);
  const y = floor + Math.min(height / 2, 1.8);
  if (!sim?.brokenWindowNear?.(x, y, z, radius)) return 0;
  return sim.brokenWindowNear(x, y, z, radius * 0.6) ? 0.8 : 0.53;
}

function building(sim, m, x, y, z) {
  const { plan: p, house } = m;
  const level = Math.max(0, (y - p.y0) / p.sH);
  const fi = Math.min(p.floors.length - 1, Math.floor(level + 0.06));
  const floor = p.floors[fi];
  const { u, v } = local(p.fr, x, z);
  const flat = floor.units?.find(r => within(r, u, v));
  const stair = p.block ? p.block.cores.some(c => within(c.shaft, u, v)) : within(p.core?.shaft, u, v);
  const lift = house?.ride;
  const wall = near(depth(p.ring, x, z), 8);
  const glass = near(glassDistance(m, floor, flat, u, v, x, z), 5);
  const doorK = d => house?.read(d).hp === 0 ? 1 : house?.opening(d) ?? 0;
  let opening = 0, indirect = 0;
  for (const d of floor.doors ?? []) {
    if (d.role === 'lift') continue;
    const dist = Math.hypot(u - d.u, v - d.v);
    if (dist > 8) continue;
    const k = doorK(d);
    if (d.role === 'entry') {
      // A closed second leaf isolates the lobby even with the street door open.
      const screen = floor.doors.find(s => s.role === 'vestibule' && Math.abs(s.u - d.u) < 0.2);
      const through = screen && v > screen.v ? 0.12 + 0.88 * doorK(screen) : 1;
      opening = Math.max(opening, k * through * near(dist, 7) ** 2);
    } else if ((!flat || flat.door === d) && (d.role === 'flat' || d.role === 'vestibule')) {
      indirect = Math.max(indirect, k * near(dist, 4));
    }
  }
  // The generic generator cuts a permanent opening, with no animated leaf.
  if (!fi && !house && p.entrance) opening = near(Math.hypot(x - p.entrance.x, z - p.entrance.z), 6) ** 2;
  if (stair) {
    for (const d of p.floors[0].doors ?? []) {
      if (d.role === 'entry') indirect = Math.max(indirect, doorK(d) * near(Math.hypot(u - d.u, v - d.v), 12) / (1 + level));
    }
  }
  if (!lift) {
    // Account for the reveal between the inside face and exterior glass.
    const reveal = flat ? flat.side * 0.38 : 0;
    const height = (p.floors[fi + 1]?.y ?? p.top) - floor.y;
    opening = Math.max(opening, throughGlass(sim, x + reveal * p.fr.vx, floor.y, z + reveal * p.fr.vz, height));
    if (m.openCasements) for (const w of m.openCasements) {
      if (w.leaf.y<floor.y || w.leaf.y>=floor.y+height) continue;
      const range=Math.hypot(w.x-x,w.leaf.y-y-1.5,w.z-z);
      opening=Math.max(opening,.86*Math.sin(w.angle)*near(range,4.2));
    }
  }
  // The street reaches an open stairwell without traversing each slab.
  const height = 1 / (1 + level * (stair ? 0.045 : 0.12));
  const body = lift ? 0.027 : stair ? 0.094 : flat ? 0.079 : 0.047;
  const gain = (body + wall * 0.058 + glass * 0.14 + indirect * 0.095) * height;
  const hz = (225 + wall * 180 + glass * 770 + indirect * 480 + (stair ? 105 : 0)) * Math.sqrt(height);
  return room(gain, hz, opening, (sx, sy, sz) =>
    (sy == null || (sy >= floor.y - 0.1 && sy < floor.y + p.sH)) &&
    pointInPolygon(sx, sz, p.ring) && !p.holes?.some(h => pointInPolygon(sx, sz, h)));
}

function terminal(airport, x, y, z) {
  const floor = airport.floor(x, z, Infinity);
  if (!Number.isFinite(floor) || y < floor - 0.6 || y >= airport.lid(x, z)) return null;
  let opening = 0;
  if (airport.concourse?.covered(x, z)) {
    const hall = inHall(PRG, x, z) ? PRG : inHall(LGG, x, z) ? LGG : SEZ;
    const [u, v] = hall.local(x, z);
    // Prague has three permanent arches, Mahé an open frontage.
    let gap = Infinity;
    for (const d of hall.doors) gap = Math.min(gap, Math.max(0, Math.abs(u - d) - 2));
    opening = near(Math.hypot(hall.doors.length ? gap : 0, hall.front - v), 10);
  } else {
    for (const d of airport.terminal?.doors ?? []) {
      const door = toWorld(d.u, d.v);
      opening = Math.max(opening, d.k * near(Math.hypot(x - door.x, z - door.z), 8));
    }
  }
  return room(0.115, 610, opening, (sx, sy, sz) => airport.covered(sx, sz));
}

export function indoorSound(world, x, y, z) {
  if (!world || !Number.isFinite(y)) return null;
  const club = world.clubs?.roomSound(x,y,z);
  if (club) return club;
  // Open to the street, but several storeys above the traffic.
  const roof = world.clubs?.duplex;
  if (roof && roof===world.clubs.near && roof.inside(x,z,y) && roof.terrace(x,z,y)) {
    return room(.32,5600,0,(a,b,c)=>roof.inside(a,c,b??y) && Math.abs((b??y)-y)<3.5);
  }
  const shop = world.stores?.at(x, z);
  if (shop) {
    const floor = shop.base + shop.site.floor, lid = world.stores.lid(x, z);
    if (y < floor - 0.6 || y >= lid) return null;
    const front = near(depth(shop.f.o, x, z), 7);
    const opening = Math.max(shop.doorK * near(Math.hypot(x - shop.doorX, z - shop.doorZ), 7),
      throughGlass(world.interiors, x, floor, z, lid - floor));
    return room(0.078 + 0.095 * front, 335 + 510 * front, opening,
      (sx, sy, sz) => pointInPolygon(sx, sz, shop.f.o));
  }
  if (world.airport?.covered(x, z)) return terminal(world.airport, x, y, z);
  const m = world.interiors?.modelAt(x, z);
  if (m && m === world.interiors.palac && y >= m.plan.y0-.65 && y < m.plan.top-.2) {
    const height = m.plan.sH, floor = Math.floor((y-m.plan.y0+.25)/height);
    const glass = throughGlass(world.interiors,x,m.plan.y0+floor*height,z,height);
    return room(.083,460,Math.max(glass,arcadeOpening(x,y,z)),(a,b,c) =>
      m.covered(a,c) && (b == null || Math.floor((b-m.plan.y0+.25)/height)===floor));
  }
  if (m && y >= m.plan.y0 - 0.65 && y < m.plan.top - 0.2) return building(world.interiors, m, x, y, z);
  // A platform canopy alone does not enclose the listener.
  if (world.stationPassages?.inside(x, z, y)) {
    return room(0.115, 485, 0, (sx, sy, sz) => world.stationPassages.inside(sx, sz, sy ?? y));
  }
  return null;
}

// Poll even when stationary (doors, damage, streaming). A teleport or a
// change of transport must invalidate the last room without a cooldown.
export function listenerProbe() {
  let lastWorld, lastX, lastY, lastZ, until = 0, result = null;
  return (world, x, y, z, now) => {
    if (world === lastWorld && now < until && Math.abs(x - lastX) < 2 && Math.abs(z - lastZ) < 2 && Math.abs(y - lastY) < 1) return result;
    lastWorld = world;
    lastX = x; lastY = y; lastZ = z;
    until = now + 80;
    result = indoorSound(world, x, y, z);
    return result;
  };
}
