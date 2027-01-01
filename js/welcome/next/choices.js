import { STATION_HOST as hostSpot, STATION_DROPOFF } from '../station-meet.js';
import { trainPending } from '../organizer-bet.js';
import { isPursued } from '../police-rule.js';
import { gates, worldAt } from '../../palac/plan.js';
import { DOG } from '../../clubs/plan.js';
import { villa } from '../../heist-route.js';
import { sameLevel } from '../../levelsep.js';

const gate = gates.find(g => g.name === 'Masarykovo náměstí');
const mall = worldAt(gate.u + 1.5, gate.v);
export { hostSpot };
export const metres = (a,b) => Math.hypot(a.x-b.x, a.z-b.z);

export function destinations(ctx) {
  const places = [
    ['Projížďka pod Kunětickou horu', 'Lesní cesta u Perníkové chaloupky', villa],
    ['Palác Pardubice', 'Vchod z Masarykova náměstí', mall],
  ];
  if (ctx.world?.clubs) places.push([DOG.label, 'Zatanči si v klubu', DOG.at(0,-1)]);
  const pos = ctx.player.pos;
  places.push(['Na Dubinu!', 'Parkoviště u hlavního nádraží', hostSpot]);
  return places.filter(([, , target]) => metres(pos,target) > 4);
}

// The car meet belongs to the city. The call, the fare and the state
// of the trip are independent of talking to the organizer.
export function choices(ctx, host = () => hostSpot) {
  const next = ctx.state.next;
  let delay = 2, remaining = next.offered ? 0 : 20, starting = false, later = false;
  const distance = () => metres(ctx.player.pos, hostSpot);
  const grounded = () => {
    const p = ctx.player;
    return !ctx.game.heli && !ctx.game.jet && !ctx.trains?.riding && !p.boarding && !p.vault &&
      !p.exiting && !p.ragdoll && !p.bike && !(p.inCar && !ctx.game.car) &&
      p.held == null && !ctx.vitals?.down?.() && (!ctx.game.mode || ctx.game.mode==='play');
  };
  const slow = () => {
    const c = ctx.game.car;
    return !c || (!c.air && !c.airborne && Math.hypot(c.speed,c._lat ?? 0) < .6);
  };
  function nearby() {
    const p = host();
    return !!p && !isPursued(ctx.wanted) && !ctx.game.car && !ctx.player.inCar && grounded() &&
      metres(ctx.player.pos,p) <= 2.8 && sameLevel(ctx.player.y,p.y ?? ctx.world.walkY(p.x,p.z));
  }
  function start(choice) {
    if (!ctx.active || starting || !nearby() || !choice) return false;
    starting = true;
    try {
      if (ctx.startRace(choice) === true) return true;
    } catch (error) { console.warn('[welcome] race',error); }
    starting = false;
    return false;
  }
  function use() {
    if (trainPending(ctx.state)) return false;
    if (!ctx.active || starting || ctx.worldMap?.open || ctx.phone?.isOpen ||
        !nearby() || ctx.bikes?.nearest?.()) return false;
    // E still opens car doors, even if somebody parked beside the host.
    for (const car of ctx.parked ?? ctx.vehicles.cars)
      if (sameLevel(ctx.player.y,car.y) && metres(ctx.player.pos,car) < 3.4) return false;
    for (const car of ctx.traffic?.cars ?? [])
      if (Math.abs(car.speed)<3 && !car.driver?.gasTime && sameLevel(ctx.player.y,car.y) &&
          metres(ctx.player.pos,car)<3.4) return false;
    return true;
  }
  function update(dt) {
    if (!ctx.active || starting || ctx.worldMap?.open || ctx.phone?.isOpen) return null;
    if (!grounded()) return null;
    const gap = metres(ctx.player.pos,STATION_DROPOFF);
    if (gap>40) later=false;
    if (trainPending(ctx.state)) {
      if (later || gap>=12 || !slow() || ctx.finishingRide) return null;
      return next.transfer==='train' ? 'train' : 'return';
    }
    if (nearby()) return 'meet';
    if (ctx.phase==='station' && !later && gap<12 && slow() && ctx.state.kuba?.outcome==='delivered')
      return 'race';
    if (ctx.phase !== 'life' || remaining <= 0 || !ctx.worldMap?.setWaypoint || !slow()) return null;
    if (!next.offered) {
      delay -= dt;
      if (delay > 0) return null;
      next.offered = true;
      ctx.save();
    }
    remaining -= dt;
    return remaining > 0 ? 'city' : null;
  }
  return { update, start, nearby, use, distance, dismiss() {
    if (ctx.phase==='station') later=true;
    else remaining = 0;
  } };
}
