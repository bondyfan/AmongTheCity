import { pointInPolygon, distPointToSegment } from './geo.js';
import { planToWorld } from './interiors.js';
import { clearSpot } from './resident-route.js';

// Rooms are rectangles, but the floor is clipped to the actual facade and
// courtyard. Keep the resident's radius clear of either edge.
function nearEdge(x, z, ring) {
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j], b = ring[i];
    if (distPointToSegment(x, z, a[0], a[1], b[0], b[1]) < 0.45) return true;
  }
  return false;
}

const NO_STAND = new Set(['void', 'corridor']);
export function pickRoom(plan, fi, random = Math.random) {
  const rooms = plan.floors[fi]?.rooms;
  if (!rooms?.length) return null;
  for (let tries = 0; tries < 8; tries++) {
    const r = rooms[(random() * rooms.length) | 0];
    if (NO_STAND.has(r.kind)) continue;
    if ((r.u1 - r.u0) < 1.6 || (r.v1 - r.v0) < 1.6) continue;
    return r;
  }
  return rooms.find(r => !NO_STAND.has(r.kind)) ?? null;
}

// Use the original first draw and the resident's seeded stream for retries.
// Check the slab itself as stairs and atria can cut holes inside the ring.
export function residentSpot(model, fi, room, random = Math.random, occupants) {
  const { plan } = model, { fr, ring, holes } = plan;
  const y = plan.floors[fi].y;
  for (let i = 0; room && i < 10; i++) {
    if (i) room = pickRoom(plan, fi, random);
    if (!room) return null;
    const u = room.u0 + (room.u1 - room.u0) * (0.25 + random() * 0.5);
    const v = room.v0 + (room.v1 - room.v0) * (0.25 + random() * 0.5);
    const spot = planToWorld(fr, u, v, {}), { x, z } = spot;
    if (!pointInPolygon(x, z, ring) || nearEdge(x, z, ring)) continue;
    if (holes?.some(h => h.length >= 3 && (pointInPolygon(x, z, h) || nearEdge(x, z, h)))) continue;
    if (occupants?.some(a=>a.model===model && a.fi===fi && (a.x-x)**2+(a.z-z)**2<.87**2)) continue;
    if (clearSpot(model,x,z,y,.35)) {
      if (room.flat) spot.flat=room.flat;
      return spot;
    }
  }
  return null;
}
