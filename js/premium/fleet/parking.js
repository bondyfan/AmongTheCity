import { kindOf } from '../../vehicles.js';
import { standsIn } from '../../parkinglots.js';
import { mapFootprintClear } from '../../parkspot.js';

export function idle(h, car) {
  const p = h.player;
  return car && h.parked.includes(car) && (!h.vehicles?.cars || h.vehicles.cars.has(car)) &&
    car !== h.game?.car && car !== p?.inCar && car !== p?.boarding?.veh && car !== p?.exiting?.veh &&
    !car.spawnLife && !car.proxy && !car.ai && !car.story && !car.sinking && !car.rocketWreck && !car.gone &&
    !car.remoteCoast && !car.driver && !car.driverExit && !car.rightSeat && !car.passengers?.some?.(Boolean) &&
    !car.air && !car._pivot && !car._parkKick && !car.seats?.some(Boolean) &&
    Math.hypot(car.speed ?? 0,car._lat ?? 0) < .035 && Math.abs(car.yaw ?? 0) < .025 &&
    !h.hasCargo?.(car);
}

export function spawnSlot(car) {
  if (Number.isInteger(car.parkIdx)) return car.parkIdx;
  return /^p:\d{1,6}$/.test(car.parkOrigin) ? Number(car.parkOrigin.slice(2)) : null;
}

// Switching uses the active car's existing space, never a remote spawn near
// the player. A larger car still has to fit, especially at the driver's door.
export function fits(h, car, next) {
  const { x,z,y,heading } = car, { len,wid } = kindOf(next.kind);
  if (![x,z,heading].every(Number.isFinite)) return false;
  const cos = Math.cos(heading), sin = Math.sin(heading);
  const inside = (p, margin) => p && !(Math.abs(p.y-y) > 2.5) &&
    Math.abs((p.x-x)*cos - (p.z-z)*sin) < wid/2 + margin &&
    Math.abs((p.x-x)*sin + (p.z-z)*cos) < len/2 + margin;
  if (h.player?.pos && inside({ x:h.player.pos.x, z:h.player.pos.z, y:h.player.y }, .35)) return false;
  for (const peer of h.world?.stores?.peers?.values() ?? []) {
    if (inside(peer, peer.state?.veh ? 2.6 : .4)) return false;
  }
  for (const c of h.vehicles?.cars ?? h.parked) {
    if (c === car || Math.abs(c.y-y) > 2.5 || Math.abs(x-c.x) > 10 || Math.abs(z-c.z) > 10) continue;
    if (standsIn(x,z,c.x,c.z,c.heading ?? 0,heading)) return false;
  }
  if (len <= car.len && wid <= car.wid) return true;
  return mapFootprintClear(h.world?.city,x,z,heading,len,wid,{lanes:false});
}

export function removeParked(h, car) {
  const i = h.parked.indexOf(car);
  if (i !== -1) h.parked.splice(i,1);
  if (Number.isInteger(car.parkIdx) && h.parkedFleet?.[car.parkIdx] === car)
    h.parkedFleet[car.parkIdx] = null;
  h.vehicles.remove(car);
}
