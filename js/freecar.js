import { region } from './regions.js';
const MAHE = region().id === 'mahe';
export const LOAN_CAR = Object.freeze({ kind: MAHE ? 'miniHatch' : 'golf4', color: 0x2061aa });
// A loan car on foot in solo free play. Kept separate from the player's
// purchased car, the streamed parking stalls and the shared co-op fleet.
import { footprintClear } from './parkspot.js';
import { tilesReady } from './startplace.js';
import { unlock } from './carlocks.js';
import { fill } from './fuel.js';

const angles = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8];
const straight = [0], turns = [0, Math.PI / 2, -Math.PI / 4, Math.PI / 4];
const strict = { rails: true };
const plaza = { rails: true, paths: false };

function level(terrain, x, z, h) {
  if (!terrain?.heightAt) return true;
  const y = terrain.heightAt(x, z), s = Math.sin(h), c = Math.cos(h);
  for (const l of [-2.3, 2.3]) for (const w of [-0.95, 0.95]) {
    const px = x + s * l + c * w, pz = z + c * l - s * w;
    if (Math.abs(terrain.heightAt(px, pz) - y) > 0.45) return false;
  }
  return true;
}

// Prefer the driver's door facing the player, in view and within E range.
// A pedestrian square can have paths across it. Never relax the road,
// wall, water, rail or obstacle checks to make the search succeed.
export function loanSpot(world, at, cars, accept = null) {
  const { city, terrain, poles } = world;
  const left = region().drive === 'left';
  const nearby = [];
  const gardenClear = world.gardens?.parkingTest?.();
  const levelAt = left && world.surfaceY ?
    {heightAt:(x,z)=>world.surfaceY(x,z,terrain?.heightAt(x,z)).y} : null;
  for (const c of cars) {
    if (Math.hypot(c.x - at.x, c.z - at.z) < 55) nearby.push(c);
  }
  for (const r of [2.8, 3.25, 4.5, 6, 8, 11, 15, 20, 27, 35, 44]) {
    for (const opts of [strict, plaza]) for (const a of angles) {
      const h = (at.heading ?? 0) + Math.PI / 2 + a * Math.PI / 8;
      const x = at.x + Math.cos(h) * r, z = at.z - Math.sin(h) * r;
      if (nearby.some(c => Math.hypot(c.x - x, c.z - z) < 3 + (c.len ?? 5) / 2)) continue;
      if (poles?.near(x, z, 2.9).length) continue;
      if (left && world.trunksNear?.(x,z,2.85,undefined,[])) continue;
      for (const turn of (r < 4 ? straight : turns)) {
        const facing = h + turn + (left ? Math.PI : 0);
        if (left && (terrain?.heightAt?.(x,z) < .95 ||
          (world.footing && !level(world.footing,x,z,facing)) ||
          (levelAt && (!level(levelAt,x,z,facing) ||
            Math.abs(levelAt.heightAt(x,z)-world.walkY(x,z)) > .24)))) continue;
        if (!level(terrain, x, z, facing)) continue;
        if (!footprintClear(city, x, z, facing, 5, 2.2, opts)) continue;
        // Room to open the driver's door and to pull forward out of the bay.
        const s = Math.sin(facing), c = Math.cos(facing);
        if (!footprintClear(city, x - (left ? -1 : 1) * 1.65 * c, z + (left ? -1 : 1) * 1.65 * s, facing, 1, 0.85, { lanes: false })) continue;
        if (!footprintClear(city, x - 3.3 * s, z - 3.3 * c, facing, 1.8, 1.95, { lanes: false })) continue;
        if (gardenClear && !gardenClear(x,z,facing)) continue;
        if (accept && !accept(x, z, facing)) continue;
        return { x, z, h: facing };
      }
    }
  }
  return null;
}

export class FreeCar {
  constructor(world, vehicles, parked) {
    this.world = world;
    this.vehicles = vehicles;
    this.parked = parked;
    this.car = null;
    this.pending = null;
  }

  request(pos, heading) {
    const old = this.car;
    // Once bought, the car belongs to the garage and survives every respawn.
    if (old && !old.owned) {
      const index = this.parked.indexOf(old);
      if (index >= 0) {
        this.parked.splice(index, 1);
        this.vehicles.remove(old);
      }
    }
    this.car = null;
    this.pending = { x: pos.x, z: pos.z, heading };
    this.delay = 0;
  }

  update(dt) {
    if (!this.pending || (this.delay -= dt) > 0) return null;
    this.delay = 0.2;
    const at = this.pending, { city, terrain } = this.world;
    // A distant hospital can still be streaming after the death card lifts.
    if (!tilesReady(city, at.x, at.z, 52) || (terrain?.ready && !terrain.ready(at.x, at.z))) return null;
    const spot = loanSpot(this.world, at, this.vehicles.cars);
    if (!spot) { this.delay = 3; return null; }
    this.pending = null;
    const car = this.vehicles.add(LOAN_CAR.kind, spot.x, spot.z, spot.h, LOAN_CAR.color);
    // The single free-play loan slot can move to a new hospital on respawn.
    car.parkOrigin = 'loan';
    unlock(car);
    fill(car, Infinity);
    this.parked.push(car);
    this.car = car;
    return car;
  }
}
