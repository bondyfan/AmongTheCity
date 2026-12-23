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

// Only the starting edge matters. A van can later turn into a quiet road.
// Timetabled buses, police and the island fleet use their own schedules.
export function townKind(speed, rare, business, model) {
  if (rare < ROADSTER_SHARE) return 'roadster';
  if (speed >= FAST_EDGE && business < COMMERCIAL_SHARE)
    return commercial[Math.floor(model * commercial.length)];
  return passengerKind(model);
}

export const parkedKinds = ['sedan', 'hatch', 'octaviaCombi', 'suv', 'van', 'picasso'];
