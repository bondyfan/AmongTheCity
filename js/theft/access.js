import { isLocked } from '../carlocks.js';
import { stopped } from '../ignition.js';
import { hash32 } from '../seeded.js';
import { findId } from '../hunting/trunk-finds.js';

// Only passenger vehicles with a driver door and a supported ignition. New
// service vehicles and story props never opt in just by sharing a mesh.
const tiers = new Map([
  ['fabia',1], ['miniHatch',1], ['golf4',2], ['picasso',2], ['short4x4',2],
  ['octavia',3], ['octaviaCombi',3], ['van',3], ['ranger',3], ['compactSUV',3],
  ['bmw',4], ['mercedes',4], ['tesla',5], ['roadster',5],
]);

export const tierOf = car => tiers.get(car?.kind) ?? 0;
export const toolName = (tier,phase) => tier === 5 || (tier === 4 && phase === 'start')
  ? 'dekodér' : phase === 'start' ? 'startovací zařízení' : tier >= 3 ? 'profi sada' : 'paklíč';

export function streetVehicle(c) {
  return tierOf(c) > 0 && !c.owned && !c.story && !c.home && !c.hotwire && !c.scriptedIgnition &&
    !c.armourKind && !c.armourModel && !c.service && (!c.police || (c.stationPatrol && !c.pursuit)) && !c.rescue && !c.proxy &&
    !c.ai && !c._driverIn && !c._show && !c.spawnLife && !c.retail && !c.sinking &&
    !c.loan && c.parkOrigin !== 'loan' && !c.ghost &&
    !c.gone && !c.rocketWreck && !c.remoteCoast && !c._parkKick && !(c.damage >= 1);
}

export function theftTarget(c) {
  return streetVehicle(c) && !c.theftAccess && isLocked(c) && !c.seats?.some(Boolean)
    && Math.hypot(c.speed ?? 0,c._lat ?? 0) < .15;
}

// A fresh visual attempt does not reroll the lock or the contents of the car.
export function puzzleSeed(car,phase) {
  const spot = findId(car) ?? car.cid ?? [car.kind,Math.round(car.x*2),Math.round(car.z*2)].join('|');
  return hash32(phase+'|'+spot);
}

export function delivery(host,security) {
  const available = c => host.enabled() && streetVehicle(c) && !c.police && !security.protectedCar(c) &&
    c !== host.loan() && !host.claimed(c) && !host.driverless.active.has(c) &&
    c.mesh?.parent && host.vehicles.cars.has(c);
  function canSell(c) {
    return !!(c?.theftAccess === 'started' && available(c) && !c.securityCopy);
  }
  function deliver(c) {
    if (!canSell(c) || !stopped(c) || c.seats?.some(Boolean) || host.driving() ||
        host.player.inCar || host.player.boarding || host.player.exiting || host.player.doorAnim ||
        host.cargo(c) || !host.parked().includes(c)) return false;
    // The local room row must still belong to this driver. Leave a tombstone
    // for other clients before detaching the object from every local list.
    if (host.net && (!host.net.online || !host.roomCars?.sell(c))) return false;
    c.theftAccess = 'sold';
    security.event(c,'sold');
    const cars = host.parked();
    cars.splice(cars.indexOf(c),1);
    if (host.parkedFleet[c.parkIdx] === c) host.parkedFleet[c.parkIdx] = null;
    host.vehicles.remove(c);
    return true;
  }
  const isTarget = c => theftTarget(c) && !!available(c) && !c.securityCopy;
  return { canSell, deliver, isTarget };
}
