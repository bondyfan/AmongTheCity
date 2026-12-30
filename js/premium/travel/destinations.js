import { SPAWN } from '../../config.js';
import { point, doors, C, S } from '../../praha-nadrazi/plan.js';
import { transitDestination } from '../transit/network.js';

// Outside the doors on the park side, below Wilsonova. A station's railway
// node is on the tracks, sometimes at a completely different elevation.
const [x, z] = point(doors[2], 102);
const stops = [
  { id: 'pardubice', name: 'Pardubice hlavní nádraží', ...SPAWN },
  { id: 'praha', name: 'Praha hlavní nádraží', x, z, heading: Math.atan2(-S, C) },
].map(stop => Object.freeze({ ...stop, kind: 'rail', region: 'cz' }));

export const railDestinations = () => stops.slice();
export const distance = (a,b) => Math.hypot(a.x-b.x, a.z-b.z);

export function stationAt(ctx) {
  if (ctx.regionId() !== 'cz') return null;
  return stops.find(s => distance(s, ctx.player.pos) <= 165) ?? null;
}

export function asHome(home) {
  return home && { kind: 'home', id: home.id, name: home.name, region: home.region, x: home.x, z: home.z };
}

// An old phone screen is only a selection, never an authority on a position.
export function destination(ctx, selection, activeHome) {
  const { kind, id, region } = selection ?? {};
  if (!id || !region || region !== ctx.regionId()) return null;
  const target = kind === 'rail' ? stops.find(s => s.id === id)
    : kind === 'home' ? asHome(activeHome())
    : kind === 'transit' ? transitDestination(ctx, id) : null;
  if (!target || target.id !== id || target.region !== region ||
      !Number.isFinite(target.x) || !Number.isFinite(target.z) ||
      selection.x !== target.x || selection.z !== target.z) return null;
  return target;
}
