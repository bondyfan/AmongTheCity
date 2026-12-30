import { sameLevel } from './levelsep.js';

// The paint and light bar stay on a stolen car. Traffic owns patrols up to
// the handover, then the pursuit controller owns them through the drive home.
export function crewPresent(car, owner) {
  if (!car || car.stolen || car.owned || car.proxy || car.ghost || car.seats?.[0] ||
      car.rocketWreck || car.damage >= 1 || car._driverIn === false ||
      car.driver?.dead || car.driver?.hp <= 0 || car.mesh?.userData?.carState?.driver !== undefined) return false;
  if (!owner) return false;
  return !owner.free && !owner.dead && !owner.stolen && !owner.wreck &&
    (owner.car === undefined || owner.car === car);
}

// A stationary vehicle can still be crewed. During deployment the officers
// themselves are the observers, even on a hull without a glass/seat model.
export function crewWatching(pol, unit) {
  return unit.car !== pol.P.car && crewPresent(unit.car,unit) &&
    (unit.mode !== 'parked' || (pol.officers.allIn(unit) && !pol.officers.allDown(unit)));
}

export function onFoot(o) {
  return !!o && !o.free && !o.dead && !o.fist?.dead && !(o.hp <= 0) &&
    o.state !== 'down' && o.state !== 'aboard' && o.state !== 'rappel' && !o.fall;
}

// Read the existing building test only at the scene of a driving offence.
// No sight flags or pursuit targets are written by this test.
export function seesIncident(observer, x, z, radius, y, los) {
  const d2 = (observer.x-x)**2 + (observer.z-z)**2;
  if (!(d2 <= radius*radius)) return false;
  if (!Number.isFinite(y)) return true;
  const d = Math.sqrt(d2);
  const base = observer.gy == null ? observer.y : observer.gy + (observer.y || 0);
  return sameLevel(y,base,d) && (!los || los(observer.x,observer.z,x,z,d));
}
