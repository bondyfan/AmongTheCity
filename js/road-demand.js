// A line lives in the chunk of its first point. Its priority comes from
// the nearest cell it crosses, even if its owner only draws a ground shell.
import { CHUNK } from './config.js';

export function roadDemand(world, focus) {
  const x = Math.floor(focus.x / CHUNK), z = Math.floor(focus.z / CHUNK);
  const r = world.viewChunks, hold = world._streamHold;
  const homes = new Map();
  function visit(key, ring) {
    const cell = world.city.chunkIndex.get(key);
    if (!cell) return;
    for (const list of [cell.roads, cell.rails, cell.barriers]) {
      for (const f of list ?? []) {
        const owner = f._home;
        if (!owner || f._runway || owner === key) continue;
        if (ring < (homes.get(owner) ?? Infinity)) homes.set(owner, ring);
      }
    }
  }
  for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++)
    visit((x + dx) + ',' + (z + dz), Math.max(Math.abs(dx), Math.abs(dz)));
  if (hold) for (const [key, cell] of hold.cells)
    if (cell.lod === 'full') visit(key, cell.ring);

  const needed = new Map();
  for (const [key, ring] of homes) {
    const [cx, cz] = key.split(',').map(Number);
    const ownerRing = Math.max(Math.abs(cx - x), Math.abs(cz - z));
    // The full chunk will draw its own roads. Only bridge the wait for
    // close crossings owned farther away, never duplicate the first ring.
    if (ownerRing <= r && (ownerRing <= 1 || ring > 1) && !world._farRibbons?.has(key)) continue;
    needed.set(key, ring);
  }
  return { x, z, r, hold, needed: new Map([...needed].sort((a,b) => a[1] - b[1])) };
}

export function roadReady(world, key) {
  if (world._detail.get(key) === 'full')
    return !world._stale?.has(key) && !world._inflight?.get(key)?.stale;
  // A null slot can be either an empty result or an unfinished worker.
  return world._farRibbons?.has(key) && !world._ribbonFlights?.has(key) && !world._dirtyRibbons?.has(key);
}

// Report the same distant owners and full-detail cells that readyFull awaits.
// The plan can be absent while the terrain is being baked again.
export function roadProgress(world) {
  const plan = world._roadPlan;
  if (!plan) return null;
  let ready = 0;
  for (const key of plan.needed.keys()) if (roadReady(world, key)) ready++;
  for (let dx = -plan.r; dx <= plan.r; dx++) for (let dz = -plan.r; dz <= plan.r; dz++) {
    const key = (plan.x + dx) + ',' + (plan.z + dz);
    if (world._detail.get(key) === 'full' && !world._stale.has(key)) ready++;
  }
  return { ready, total: plan.needed.size + (2 * plan.r + 1) ** 2 };
}
