import { STATION_HOST as hostSpot } from '../station-meet.js';
import { gates, worldAt } from '../../palac/plan.js';
import { DOG } from '../../clubs/plan.js';
import { villa } from '../../heist-route.js';
import { sameLevel } from '../../levelsep.js';
import { LIMIT as TRIP_SECONDS } from '../kuba/trip.js';
import { PALAC } from '../kuba/route.js';

const gate = gates.find(g => g.name === 'Masarykovo náměstí');
const mall = worldAt(gate.u + 1.5, gate.v);
export { hostSpot };
export const metres = (a,b) => Math.hypot(a.x-b.x, a.z-b.z);
const limit = 52;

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
  let deferred = false, byMall = false;
  let delay = 2, remaining = next.offered ? 0 : 20, starting = false;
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
    return !!p && !ctx.game.car && !ctx.player.inCar && grounded() &&
      metres(ctx.player.pos,p) <= 2.8 && sameLevel(ctx.player.y,p.y ?? ctx.world.walkY(p.x,p.z));
  }
  const canRetry = () => ['declined','missed'].includes(ctx.state.kuba.outcome);
  function retry() {
    if (!ctx.active || starting || !canRetry() || !grounded() || !slow()) return false;
    ctx.state.kuba = {deadline:ctx.elapsed+TRIP_SECONDS};
    ctx.setPhase('kuba');
    ctx.save();
    return true;
  }

  function pass() {
    if (starting) return;
    if (canRetry()) { deferred = true; return; }
    if (ctx.phase!=='station') return;
    next.passed = true;
    ctx.setPhase('life');
    ctx.save();
  }
  function start(choice) {
    if (!ctx.active || starting || !nearby() || !choice) return false;
    const old = ctx.phase, passed = next.passed;
    starting = true;
    ctx.setPhase('station');
    delete next.passed;
    try {
      if (ctx.startRace(choice) === true) return true;
    } catch (error) { console.warn('[welcome] race',error); }
    starting = false;
    ctx.setPhase(old);
    if (passed !== undefined) next.passed = passed;
    if (old !== 'station' || passed !== undefined) ctx.save();
    return false;
  }
  function use() {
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
    if (canRetry()) {
      const near = metres(ctx.player.pos,PALAC)<25;
      if (near && !byMall) deferred = false;
      byMall = near;
      if (nearby()) return 'meet';
      return !deferred && slow() ? 'retry' : null;
    }
    if (nearby()) return 'meet';
    if (ctx.phase === 'station' && distance() > limit) pass();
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
  return { update, pass, retry, start, nearby, use, distance, dismiss() { remaining = 0; } };
}
