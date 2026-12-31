import { transitDestination } from '../transit/network.js';

export const distance = (a,b) => Math.hypot(a.x-b.x, a.z-b.z);

export function asHome(home) {
  return home && { kind: 'home', id: home.id, name: home.name, region: home.region, x: home.x, z: home.z };
}

// An old phone screen is only a selection, never an authority on a position.
export function destination(ctx, selection, activeHome) {
  const { kind, id, region } = selection ?? {};
  if (!id || !region || region !== ctx.regionId()) return null;
  const target = kind === 'home' ? asHome(activeHome())
    : kind === 'transit' ? transitDestination(ctx, id) : null;
  if (!target || target.id !== id || target.region !== region ||
      !Number.isFinite(target.x) || !Number.isFinite(target.z) ||
      selection.x !== target.x || selection.z !== target.z) return null;
  return target;
}
