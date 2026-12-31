import { CHUNK, INTERIOR } from '../../config.js';
import { safeFoot } from '../../police-station/transfer.js';
import { tilesReady } from '../../startplace.js';
import { nearestSeg } from '../../roadsegments.js';

const reach = 3 * CHUNK;
const keyAt = (p, size) => Math.floor(p.x / size) + ',' + Math.floor(p.z / size);

function cellsAt(target) {
  const cx = Math.floor(target.x / CHUNK), cz = Math.floor(target.z / CHUNK);
  const cells = new Map();
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
    const x = cx + dx, z = cz + dz;
    cells.set(x + ',' + z, { cx: x, cz: z, ring: Math.max(Math.abs(dx), Math.abs(dz)), lod: 'full' });
  }
  return cells;
}

// The regular streamer owns all work, including road grading and worker
// meshes. Keep the player, camera and the eviction centre at the origin.
export function prepareArrival(world, target) {
  const { city, terrain } = world, { x, z } = target;
  if (world._streamHold || !city.tileAt?.(Math.floor(x / city.tile), Math.floor(z / city.tile)))
    throw Error('Unavailable landing');
  let hold = { cells: new Map(), focus: target };
  const cells = cellsAt(target);
  const key = keyAt(target, terrain.tile);
  terrain.ensure(x, z, reach, { prefetch: true });
  const lease = city.holdTiles(x, z, reach);
  let indexed = false, failed = false;
  lease.ready.then(() => { indexed = true; }, () => { failed = true; });
  world._streamHold = hold;
  return {
    ready() {
      if (failed || world._streamHold !== hold || terrain.grids.get(key) === null)
        throw Error('Landing interrupted');
      if (!indexed || !terrain.ready(x,z) || !tilesReady(city,x,z,reach)) return false;
      // Same bounded-survey rule as CityWorld.readyFull. An unfinished
      // bake can still invalidate groups, even after it wrote its grid.
      const graded = terrain._conformed?.has(key) ||
        (!terrain._pending?.size && terrain._conformTried?.get(key) === (terrain._loads ?? 0));
      if (!graded || world._bake?.key === key) return false;
      // Changing the hold identity also refreshes CityWorld's road plan.
      if (hold.cells !== cells) world._streamHold = hold = { cells, focus: target };
      if (!world.ready(target)) return false;
      for (const k of cells.keys()) {
        if (world._detail.get(k) !== 'full' || world._stale.has(k) || world._inflight.get(k)?.stale) return false;
      }
      return true;
    },
    release() {
      if (world._streamHold === hold) delete world._streamHold;
      lease.release();
    },
  };
}

function checkFoot(ctx, x, z) {
  const { world } = ctx;
  const p = safeFoot(world,x,z);
  if (!p || ctx.waterPlay?.waters?.entry(x,z,p.y)) return null;
  // Walking across tram tracks is legal in the game. Spawning on them
  // is unsafe even when no tram has streamed in yet.
  const near = {};
  for (const rail of world.city.chunkIndex.get(keyAt(p,CHUNK)).rails ?? []) {
    if (rail.t !== 'tram' || rail.tunnel || !rail.p?.length) continue;
    nearestSeg(rail,x,z,2,near);
    if (near.d < 1.9) return null;
  }
  const y = world.supportY(x,z,p.y + INTERIOR.stepUp);
  if (!Number.isFinite(y) || Math.abs(y-p.y) > INTERIOR.stepUp) return null;
  return { ...p, y };
}

export function landing(ctx, target) {
  // A parked car or a lamp may cover the exact point. A home must stay
  // beside its door, while a tram stop may need a few metres to the kerb.
  if (target.kind !== 'home' && target.kind !== 'transit') return null;
  const rings = target.kind === 'transit' ? [0,1.3,2.6,4,6,8,10] : [0,.8,1.6];
  for (const r of rings) {
    for (let i=0; i<(r ? 12 : 1); i++) {
      const a = i * Math.PI / 6;
      const p = checkFoot(ctx, target.x+r*Math.cos(a), target.z+r*Math.sin(a));
      if (p) return { ...p, heading: target.heading ?? ctx.player.heading };
    }
  }
  return null;
}

export function arrive(ctx, p) {
  const { player } = ctx;
  const { y, vy, speed, heading, grounded } = player;
  const origin = { ...player.pos, y, vy, speed, heading, grounded };
  function pose(at) {
    player.pos.x = at.x;
    player.pos.z = at.z;
    player.y = at.y;
    player.vy = at.vy;
    player.heading = at.heading;
    player.speed = at.speed;
    player.grounded = at.grounded;
    if (player.mesh) {
      player.mesh.position.set(at.x, at.y, at.z);
      player.mesh.rotation.y = at.heading;
    }
  }
  try {
    pose({ ...p, vy: 0, speed: 0, grounded: true });
    ctx.camReset();
    ctx.career.transferred();
  } catch (error) {
    pose(origin);
    ctx.camReset();
    throw error;
  }
}
