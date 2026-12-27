import { mix32 } from '../carlook.js';
import { busRotation } from '../ads/campaigns.js';

// A finite palette of warm whites reserved for the city fleet. The existing
// 24-bit paint survives the traffic pool, a save and the co-op vehicle proxy.
// Never key a wrap by the mesh, player, spawn point or first loaded stop.
const whites = Array.from({length:48}, (_,i) =>
  0xe9e9e5 + ((i >> 4) << 16) + (((i >> 2) & 3) << 8) + (i & 3));
export function scheduledPaint(line, seed, fallback) {
  if (line.trolley || line._route?.nw !== 'MHD Pardubice') return fallback;
  return whites[mix32(seed) % whites.length];
}

export function fleetIndex(kind, color) {
  return kind === 'bus' ? whites.indexOf(color) : -1;
}

export function livery(index, rotation = busRotation) {
  if (index < 0 || index >= whites.length) return null;
  const {coverage, wide, ids} = rotation;
  // Permute the fleet before thresholding, independently of campaign choice.
  const rank = (index * 19 + 7) % whites.length;
  const count = Math.round(whites.length * coverage);
  const number = 101 + index;
  if (rank >= count || !ids.length) return {number, format:'plain', id:null};
  const format = rank < Math.round(count * wide) ? 'wide' : rank % 4 < 2 ? 'rear' : 'short';
  return {number, format, id:ids[index % ids.length]};
}
