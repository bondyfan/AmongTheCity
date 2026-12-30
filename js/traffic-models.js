import { unpackLook } from './carlook.js';

// Keep each existing car on its original trip unless it becomes a Picasso.
// Reserve the last 1/17 of each interval for the MPV, on all clients.
const passenger = [
  'octaviaCombi', 'octavia', 'fabia', 'fabia', 'octaviaCombi', 'bmw', 'mercedes', 'tesla',
];

export function passengerKind(u) {
  const slot = u * passenger.length, i = Math.floor(slot);
  return slot - i >= 16 / 17 ? 'picasso' : passenger[i] ?? 'octavia';
}
export const ROADSTER_SHARE = 1 / 450;
export const COMMERCIAL_SHARE = .22;
export const FAST_EDGE = 50 / 3.6;
const commercial = ['van', 'van', 'truck', 'van'];

// The eight equally likely variants already travel with the tractor in
// saves and co-op. Reattaching the same trip must restore the same load.
export function trailerType(look) {
  const { variant } = unpackLook(look);
  return variant < 5 ? 'curtain' : variant < 7 ? 'tanker' : 'carrier';
}

// Motorways have their own population (mwKind). Elsewhere only start
// articulated vehicles on a wide through road, clear of short junctions.
function semiShare(speed, { road, len }) {
  if (road.rb || !(road.w >= 7 && len >= 40)) return 0;
  const fast = speed >= 70 / 3.6;
  switch (road.t) {
    case 'trunk': return fast ? .15 : .01;
    case 'primary': return fast ? .06 : .01;
    case 'secondary': return fast ? .025 : 0;
    default: return 0;
  }
}

// Only the starting edge matters. A van can later turn into a quiet road.
// Timetabled buses, police and the island fleet use their own schedules.
export function townKind(speed, rare, business, model, czech = true, edge = null) {
  if (rare < ROADSTER_SHARE) return 'roadster';
  if (speed >= FAST_EDGE && business < COMMERCIAL_SHARE) {
    // A small part of the existing van traffic. Same seeds and road schedules.
    if (czech && model < (speed >= 70/3.6 ? .11 : .06)) return 'ranger';
    return commercial[Math.floor(model * commercial.length)];
  }
  // Keep the existing vans, pickups and rigid trucks. Replace a slice
  // of the passenger draw without increasing the number of vehicles.
  if (speed >= FAST_EDGE && edge && business < COMMERCIAL_SHARE + semiShare(speed,edge)) return 'semi';
  return passengerKind(model);
}

export const parkedKinds = ['sedan', 'hatch', 'octaviaCombi', 'suv', 'van', 'picasso'];
