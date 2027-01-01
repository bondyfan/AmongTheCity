import { distance } from './route.js';

const commercial = new Set(['bus','trolleybus','truck','semi','van']);
export const PICKUP_RADIUS = 10;
export const wreck = car => car.damage>=1 || car.gone || car.sinking || !car.mesh?.parent;
export const speed = car => Math.max(car.vGround ?? 0,Math.hypot(car.speed, car._lat ?? 0));
export const stopped = car => speed(car)<.45 && Math.abs(car.yaw ?? 0)<.12 && !car.air && !car.airborne;

export function suitableDriver(player,car,body) {
  return !!car && player.inCar===car && player.seat===0 && !commercial.has(car.kind) &&
    !car.proxy && !car.service && !car.hotwire && !car.armourKind && !car.storyWaiting &&
    (!car.seats?.[0] || car.seats[0]===player) && (!car.seats?.[1] || car.seats[1]===body);
}

// Use the passenger's actual position, including after an interrupted run.
// The road pin in front of Palác is almost nine metres from the pavement.
export function pickupHint(ctx,at) {
  const { player,game:{car},world } = ctx;
  if (wreck(car)) return 'Auto je zničené. Najdi jiné.';
  if (!suitableDriver(player,car)) return 'Potřebuješ auto s volným místem vpravo vpředu';
  if (distance(car,at)>PICKUP_RADIUS) return 'Zastav do 10 m od Kuby';
  if (Math.abs(car.y-world.walkY(at.x,at.z))>1.6 || Math.abs(car.y-world.walkY(car.x,car.z))>1.6)
    return 'Zastav na úrovni ulice';
  if (!stopped(car) || player.doorAnim || player.exiting || player.held!=null || player.ragdoll ||
      ctx.vitals?.down?.()) return 'Zastav a chvíli stůj';
  return null;
}
