import { canEarn, earn } from '../../wallet.js';
import { kc } from '../../prices.js';
import { parkingId } from '../../hunting/trunk-finds.js';
import { stopped } from '../../ignition.js';
import { civilian, distance, eligible, handoffPlace, listings, quote } from './market.js';

export const RADIUS = 15;

// WorldMap creates a new waypoint on every selection. Never move a manual
// pin or a campaign route when the player starts the car, cancels or sells.
function directions(map,dealer) {
  let pin, previous, follow, name;
  const owns = () => pin && map.waypoint === pin && !map.followUid;
  function point(at,explicit = false) {
    if (!map || !at || (!explicit && !owns())) return;
    const fromDealer = map.waypoint && map.waypoint === dealer?.pinRef;
    if (!owns() && !(fromDealer && pin && dealer.previous === pin)) {
      previous = map.waypoint;
      follow = map.followUid;
      name = map.followName;
      // Do not restore a dealer pin after the meeting has been cancelled.
      if (fromDealer) {
        previous = dealer.previous;
        follow = dealer.follow;
        name = dealer.followName;
      }
    }
    map.setWaypoint(at.x,at.z);
    pin = map.waypoint;
  }
  function clear() {
    if (owns()) {
      map.setWaypoint(previous?.x ?? null,previous?.z);
      if (follow) { map.followUid = follow; map.followName = name; }
    }
    // A later Roman meeting may have temporarily displaced our own flag.
    if (pin && dealer?.previous === pin) {
      dealer.previous = previous;
      dealer.follow = follow;
      dealer.followName = name;
    }
    pin = previous = follow = name = null;
  }
  return { point, clear };
}

export function createContracts(host,tools) {
  const { player, world, driving, parked, tierOf, deliver, notify, canSell } = host;
  const nav = directions(host.map,host.dealer);
  const sold = new WeakSet(), soldIds = new Set();
  const used = car => sold.has(car) || soldIds.has(parkingId(car));
  const available = () => tools.current() && host.enabled();
  const offers = () => available() && !job ? listings(host,tools,used) : [];
  let job = null, busy = false, cooldown = 0;

  function accept(offer) {
    if (job || busy || !available()) return false;
    const { car, tier, kind, color } = offer;
    if (!tools.toolFor(tier,'lock') || !tools.toolFor(tier,'start') || !parked().includes(car) ||
        !eligible(car,host) || used(car) || car.kind !== kind || car.color !== color || tierOf(car) !== tier) {
      notify('Nabídka už neplatí. Zkontroluj výbavu a nové zakázky.');
      return false;
    }
    const drop = handoffPlace(world,car,parked(),tools.trust);
    if (!drop) {
      notify('V okolí chybí místo pro předání. Zkus to blíž k městu.');
      return false;
    }
    job = { ...offer, drop, vehicle:null, arrived:false, reminded:false };
    cooldown = 0;
    nav.point(car,true);
    notify(offer.name + ' · ' + offer.paint + '. Poloha auta je na mapě.');
    return true;
  }
  function cancel(expected) {
    if (busy || !job || expected !== job) return;
    job = null;
    nav.clear();
  }

  function matches(car) {
    return civilian(car) && car.kind === job.kind && tierOf(car) === job.tier && !used(car);
  }
  function onFoot() {
    return !driving() && !player.inCar && !player.boarding && !player.exiting && !player.doorAnim &&
      !player.bike && !player.ragdoll && !player.held && !player.vault;
  }
  function atDrop(car) {
    return distance(car,job.drop) <= RADIUS && distance(car,player.pos) <= 5 &&
      (!Number.isFinite(car.y) || !Number.isFinite(player.y) || Math.abs(car.y-player.y) < 1.8);
  }
  function ready(car) {
    return available() && onFoot() && matches(car) && parked().includes(car) && atDrop(car) &&
      stopped(car) && !car.seats?.some(Boolean) && canSell(car);
  }
  function check() {
    if (!job || busy || !available()) return;
    const car = driving();
    if (car && car !== job.vehicle && matches(car) && canSell(car)) {
      job.vehicle = car;
      job.arrived = job.reminded = false;
      nav.point(job.drop);
      notify('Předání · ' + job.drop.name + '. Zaparkuj do ' + RADIUS + ' m od značky.');
    }
    const vehicle = job.vehicle;
    if (!vehicle) {
      // Streamed stalls may empty. Pick another actual car of this model,
      // never spawn one or relock a car. Leave boarding and the puzzle alone.
      if (car || player.inCar || player.boarding || player.exiting || targetPresent()) return;
      const replacement = parked().find(c => matches(c) && eligible(c,host) && distance(c,player.pos)<1100);
      if (replacement) {
        job.car = replacement;
        nav.point(replacement);
        notify('Původní vůz je pryč. Našel jsem stejný model.');
      }
      return;
    }
    const close = distance(vehicle,job.drop) <= RADIUS;
    if (vehicle === car && close && !job.arrived) {
      job.arrived = true;
      notify('Zastav, vystup a potvrď předání v mobilu. Kontakty › Překupník.');
    }
    if (!close) job.arrived = job.reminded = false;
    if (close && !job.reminded && ready(vehicle)) {
      job.reminded = true;
      notify('Kontakty › Překupník · Předat za ' + kc(quote(job,vehicle).total));
    }
  }
  function targetPresent() {
    const car = job.car;
    return matches(car) && parked().includes(car) && (car.theftAccess === 'open' || eligible(car,host));
  }
  function step(dt) {
    if (!job || busy) return;
    if (!tools.current()) { cancel(job); return; }
    if ((cooldown -= dt) > 0) return;
    cooldown = .24;
    if (!available()) { nav.clear(); return; }
    check();
  }
  function status() {
    check();
    if (!job || !available()) return null;
    const car = job.vehicle;
    if (!car) {
      if (job.car === driving()) return { job, stage:'start' };
      const lost = !targetPresent() && player.boarding?.veh !== job.car;
      return { job, stage:lost ? 'lost' : 'find', at:lost ? null : job.car };
    }
    const drivingThis = car === driving();
    const active = matches(car) && (drivingThis || parked().includes(car));
    if (!active && !player.exiting) return { job, stage:'lost' };
    const close = distance(car,job.drop) <= RADIUS;
    const stage = ready(car) ? 'sell' : !drivingThis && distance(car,player.pos)>5 ? 'return' :
      !close ? 'drive' : drivingThis || !onFoot() ? 'exit' : 'wait';
    return { job, stage, at:stage === 'return' ? car : job.drop, car, value:quote(job,car) };
  }
  function navigate(expected) {
    const view = status();
    if (!view?.at || view.job !== expected) return false;
    nav.point(view.at,true);
    return true;
  }
  function sell(view) {
    if (busy || !job || view?.job !== job || view.stage !== 'sell' || view.car !== job.vehicle) return false;
    const car = view.car;
    busy = true;
    try {
      if (!ready(car)) return false;
      const { total } = quote(job,car);
      if (total !== view.value.total || !canEarn(total)) {
        notify('Zkontroluj aktuální cenu a místo v peněžence.');
        return false;
      }
      if (!tools.canHandOver()) {
        notify('Batoh se změnil nebo ho nelze uložit. Auto ti zůstává.');
        return false;
      }
      const id = parkingId(car);
      if (deliver(car) !== true) {
        notify('Auto nelze předat. Zkontroluj kufr, dveře a posádku.');
        return false;
      }
      // The host has removed the actual car. Invalidate the offer before any
      // wallet listener or second tap can re-enter the transaction.
      sold.add(car);
      if (id) soldIds.add(id);
      job = null;
      const unlocked = tools.handedOver();
      earn(total,'Překupník · ' + view.job.name);
      nav.clear();
      notify('Předáno · +' + kc(total) + ' · důvěra ' + tools.trust +
        (unlocked ? '. Nově u Romana · ' + unlocked.name : ''));
      return true;
    } finally { busy = false; }
  }
  return { offers, available, accept, cancel, status, navigate, sell, step, get active() { return job; } };
}
