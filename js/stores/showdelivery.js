import { laneSide } from '../regions.js';
import { loanSpot } from '../freecar.js';
import { tilesReady } from '../startplace.js';
import { footprintClear } from '../parkspot.js';

// Reuse the game's full car, door and pull-out tests. For a sale keep the
// entrance free, include peers and avoid placing a car on the deck overhead.
export function handoverSpot(h, place, replacing = null) {
  const { world, player, vehicles } = h;
  const { x, z } = place;
  if (!tilesReady(world.city, x, z, 52) || !world.terrain.ready(x, z)) return null;
  const obstacles = [...vehicles.cars].filter(c=>c!==replacing);
  for (const lot of world.stores.sales?.lots?.values() ?? []) {
    if (lot.terrace) obstacles.push(lot.terrace);
  }
  for (const r of world.stores.peers?.values() ?? []) {
    obstacles.push({ x:r.x, z:r.z, len:r.state?.veh ? 6 : 0 });
  }
  const at = { x, z, heading: 0 };
  const door = world.stores.list.find(r => r.key === place.key);
  if (door) at.heading = Math.atan2(-door.site.nx, -door.site.nz);
  function accessible(a, b, heading) {
    if (!world.terrain.ready(a,b) || Math.hypot(a-player.pos.x,b-player.pos.z) < 3) return false;
    if (door) {
      const dx=a-door.doorX, dz=b-door.doorZ;
      if (Math.abs(dx*door.site.ux + dz*door.site.uz) < 5 && Math.hypot(dx,dz)<11) return false;
    }
    if (world.trunksNear?.(a,b,2.85,undefined,[])) return false;
    // Keep an unobstructed walk from the marker to the driver's side.
    const side = laneSide();
    const dx = a - side * 1.65 * Math.cos(heading) - x;
    const dz = b + side * 1.65 * Math.sin(heading) - z;
    if (!footprintClear(world.city,x+dx/2,z+dz/2,Math.atan2(dx,dz),Math.hypot(dx,dz),.55,{lanes:false})) return false;
    const y = world.surfaceY(a,b).y;
    if (!Number.isFinite(y) || Math.abs(y-world.terrain.heightAt(a,b)) > 1) return false;
    const fx=a-Math.sin(heading)*4, fz=b-Math.cos(heading)*4;
    return !obstacles.some(c=>Math.hypot(c.x-fx,c.z-fz)<1.5+(c.len??5)/2)
      && footprintClear(world.city,fx,fz,heading,3.2,2.2,{lanes:false,rails:true});
  }
  // A narrow driveway can lie between two of the normal 22.5° probes.
  // Keep the walk, door, terrain and pull-out tests for the finer pass.
  return loanSpot(world,at,obstacles,accessible) ??
    loanSpot(world,{x,z,heading:at.heading+Math.PI/16},obstacles,accessible);
}
