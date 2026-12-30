import { climate } from './climate.js';
import { chunkKey, pointInPolygon } from './geo.js';
import { SURF } from './surfaces.js';
import { mudAt } from './offroad-contact.js';

function inside(area, x, z) {
  const bb = area._sbb;
  if (bb && (x < bb[0] || x > bb[2] || z < bb[1] || z > bb[3])) return false;
  if (!area.o || !pointInPolygon(x, z, area.o)) return false;
  if (area.i) for (const hole of area.i) if (pointInPolygon(x, z, hole)) return false;
  return true;
}

// Photographic terrain has no SURF attribute. Resolve only the current
// parcel and its holes, with sealed yards taking priority over greenery.
function parcel(world, x, z) {
  const cell = world.city?.chunkIndex?.get(chunkKey(x, z));
  if (cell?.water) for (const area of cell.water) if (inside(area, x, z)) return null;
  if (cell?.paved) for (const area of cell.paved) if (inside(area, x, z)) {
    if (area.s === 'grass') return SURF.grass;
    if (area.s === 'dirt') return SURF.dirt;
    return area.s === 'gravel' ? SURF.gravel : SURF.paving;
  }
  if (cell?.green) for (const area of cell.green) if (inside(area, x, z)) {
    if (area.t === 'wood' || area.t === 'forest') return SURF.forest;
    if (area.t === 'farmyard' || area.t === 'farmland') return SURF.farm;
    return area.t === 'grass' ? SURF.grass : SURF.meadow;
  }
  if (world.ground?.classAt?.(x, z)) return SURF.paving;
  return world.built && !cell ? -1 : SURF.meadow;
}

// surfaceY returns one borrowed object. Read the selected deck just once,
// before any further queries can overwrite it. Keep a track per tyre.
export function readTread(state, p, world, vehicle, x, z, near, detail = false) {
  const track = p.track ??= {};
  track.loose = 0;
  const deck = world.surfaceY(x, z, near, track);
  const road = deck.road, y = deck.y;
  p.x = x; p.z = z; p.y = y;
  p.sx = p.sz = 0;
  p.id = null;
  p.valid = Math.abs(y - near) <= 1.35;
  p.loose = 0;
  if (p.valid && world.circuit?.covers(x,z)) {
    if (!road) { p.id = track.gravel ? SURF.gravel : SURF.grass; p.loose = track.gravel ? .82 : 1; }
    return;
  }
  if (!p.valid || road && !track.loose && !detail) return;
  if (state.elapsed || state.patch.x == null) {
    state.patch.prepare(world, vehicle.x, vehicle.z, state.elapsed);
    state.elapsed = 0;
  }
  if (!state.patch.read(p, world, vehicle, x, z, deck, detail && climate.snow > .05) ||
      p.onWater || (!road && world.interiors?.modelAt?.(x, z))) {
    p.id = null;
    return;
  }
  if (road) {
    if (!track.loose || track.span != null) {
      if (p.id != null && p.id <= SURF.dirt) p.id = null;
      return;
    }
    if (p.id == null || p.id < 0) p.id = track.loose < .45 ? SURF.gravel : SURF.dirt;
    if (p.id <= SURF.gravel) p.loose = track.loose;
  } else {
    if (p.id === -1) p.id = parcel(world, x, z);
    p.loose = p.id != null && (p.id <= SURF.gravel || p.id === SURF.ballast) ? 1 : 0;
  }
}

// Material changes are discrete. Evaluate the continuous water field at
// the moving tyre and filter only the forces, never paint over an edge.
export function seatWheel(p, grounded, dt, reset) {
  p.grounded = !!(grounded && p.valid);
  const exposed = p.grounded && climate.snow < .05;
  p.grass = 0;
  if (exposed && p.loose) {
    if (p.id === SURF.meadow) p.grass = 1;
    if (p.id === SURF.grass) p.grass = .85;
    if (p.id === SURF.forest) p.grass = .38;
  }
  p.mud = exposed && p.loose ? mudAt(p.x, p.z, p.id) : 0;
  if (!exposed || reset || p.soft == null) p.soft = p.mud;
  else if (dt && p.soft !== p.mud) {
    p.soft += (p.mud - p.soft) * (1 - Math.exp(-13 * dt));
    if (p.soft < .0001) p.soft = 0;
  }
  if (!p.grounded) p.slip = p.treadSpeed = 0;
}
