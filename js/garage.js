// One live car for the maps, repairs and driving. Other purchases stay in the
// same career checkpoint as the wallet. Only an explicit trade retires a car.
//
// LOCAL, LIKE THE WALLET. Ownership is never put on the wire. In co-op the
// peers go on seeing an ordinary parked car, and when you drive it they see
// what they always see when you drive anything (your ghost car).
//
// The host object is main.js's (see careerHost there): this file reads the
// live `parked` list and the Vehicles fleet through it and never imports
// main.js.

import * as wallet from './wallet.js';
import * as fuel from './fuel.js';
import { carLabel } from './vehicles.js';
import { straightenFrame } from './crumple.js';
import { restoreParts, repairParts } from './shot-car.js';
import { carOffer, showroomOffer, repairCost, canisterCost, PRICE } from './prices.js';
import { hash32 } from './seeded.js';
import { standsIn } from './parkinglots.js';
import { parkingId } from './hunting/trunk-finds.js';
import { hasPremium, premiumStatus } from './premium/access.js';
import { LIMIT, legacyId, newId, readFleet, validId } from './premium/fleet/records.js';
import { idle, fits, removeParked, spawnSlot } from './premium/fleet/parking.js';
import { notifyFleet } from './premium/fleet/model.js';

const REACH = 5.5;                // m: "next to" a car, for B
const TRADE_IN = 0.5;             // share of its own price the old car fetches

/** Damage to zero and the dented shell replaced (a repair, or a story car put back). */
export function straighten(car) {
  straightenFrame(car);
  repairParts(car);
  car.damage = 0;
  // A patrol and a civilian estate share a kind but have different panels.
  // Return each part to its own pool, including fittings added after spawn.
  for (const hull of car.mesh?.userData?.hulls ?? []) {
    if (!hull.userData.owned) continue;
    hull.geometry.dispose();
    hull.geometry = hull.userData.undamaged;
    delete hull.userData.undamaged;
    const state = car.mesh.userData.carState;
    if (hull === state?.body && state.leaf) state.leaf.geometry = hull.geometry;
    hull.userData.owned = false;
  }
}

export class Garage {
  constructor(host, current = () => true, solo = true) {
    this.h = host;
    this.car = null;
    this.stored = [];
    this.current = current;
    this.freeId = null;
    this.solo = solo;
    this.available = () => true;
  }

  get count() { return this.stored.length + (this.car || this.unplaced ? 1 : 0); }
  get capacity() { return hasPremium() ? LIMIT : 1; }
  get choosing() {
    const status = premiumStatus();
    return this.stored.length > 0 && !this.freeId && status.ready && !status.active;
  }

  accessChanged() {
    // A verification outage freezes the extra slots. It cannot reset a choice.
    if (hasPremium()) this.freeId = null;
    notifyFleet(this);
  }

  listCars() {
    if (!this.car) return [];
    const archived = !hasPremium();
    return [{ ...this.snapshot(), active:true, archived:false },
      ...this.stored.map(c => ({ ...c, active:false, archived }))];
  }

  // Both sales counters obtain and confirm the same deal. The price alone
  // cannot identify which car was surrendered, especially in relaxed mode.
  quote(price, trade = false) {
    const activeId = this.car?.fleetId ?? null;
    const credit = trade ? this.tradeInValue() : 0;
    return { price, activeId, tradeId:trade ? activeId : null, credit, total:Math.max(0,price-credit) };
  }

  canStore() {
    return !!this.car?.owned && idle(this.h, this.car);
  }

  // A second city's public cars can appear long after the checkpoint loads.
  // Only release the exact spawn slot of a stored solo car when it is idle.
  reconcileParked() {
    if (!this.solo || !this.h.parkedFleet) return;
    if (this.unplaced) {
      const slot = spawnSlot(this.unplaced);
      const pending = slot !== null && this.h.parkedFleet[slot];
      if (pending && !pending.owned && pending.kind === this.unplaced.kind &&
          idle(this.h,pending) && this.current()) this.restore(this.unplaced,true,this.snapshotFleet());
      return;
    }
    for (const saved of this.stored) {
      const slot = spawnSlot(saved);
      if (slot === null) continue;
      const twin = this.h.parkedFleet[slot];
      if (twin && twin.parkIdx === slot && twin.kind === saved.kind && !twin.owned &&
          !twin.home && !twin.securityCopy && !twin._lot && idle(this.h,twin) &&
          this.seedOf(twin) === saved.seed) removeParked(this.h,twin);
    }
  }

  _confirm(price, quoted) {
    if (!this.current() || !this.available() || this.paying || this.unplaced) return null;
    const trade = !!quoted?.tradeId;
    const q = this.quote(price, trade);
    if (this.car && (!this.canStore() || this.choosing)) return null;
    if (trade ? !this.car || q.tradeId !== quoted.tradeId : this.count >= this.capacity) return null;
    if (typeof quoted === 'number') return quoted === price ? q : null;
    return quoted && Object.keys(q).every(k => quoted[k] === q[k]) ? q : null;
  }

  // A car's identity for pricing. The spawn fleet has a stable index; anything
  // else is named by where it was first looked at, which for a parked car is
  // where the map put it. Stamped once, so driving it does not reprice it.
  seedOf(car) {
    if (car._buySeed === undefined) {
      car._buySeed = Number.isInteger(car.parkIdx)
        ? hash32('fleet|' + car.parkIdx + '|' + car.kind)
        : hash32(car.kind + '|' + Math.round(car.x) + '|' + Math.round(car.z));
    }
    return car._buySeed;
  }

  /** The car B is about: the one being driven, else the nearest parked one. */
  carAt(x, z) {
    const h = this.h;
    if (h.game.car) return h.game.car;
    let best = null, bd = REACH;
    for (const c of h.parked) {
      const d = Math.hypot(c.x - x, c.z - z);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  /** Everything the car panel prints about `car`. */
  view(car) {
    const mine = car === this.car;
    const damage = Math.min(1, car.damage ?? 0);
    // a car still on a showroom's premises is sold new, at the showroom's price (js/stores/showroom.js);
    // one that was driven off them is stolen goods and is priced, or refused, like any other car
    const show = !mine && car._show && !car._show.gone ? showroomOffer(car.kind, damage) : null;
    const reserved = this.solo && Number.isInteger(car.parkIdx) && this.stored.some(c =>
      c.kind === car.kind && spawnSlot(c) === car.parkIdx);
    const offer = mine || reserved || car.testDrive || car.rescue || car.stationPatrol || car.story || car.armourKind || car.securityCopy || car.theftAccess
      ? null : show ?? carOffer(car.kind, this.seedOf(car), damage);
    const stopped = Math.abs(car.speed ?? 0) < 0.5;
    return {
      car, mine, damage, offer,
      name: car.armourDrive?.name ?? offer?.name ?? carLabel(car.kind),
      tradeIn: !mine && this.car ? this.tradeInValue() : 0,
      fuelPct: fuel.frac(car),
      repair: mine ? repairCost(car.damage ?? 0) : 0,
      canRepair: mine && stopped,
      // nearly dry and yours: a canister can be brought out to it
      canister: mine && stopped && fuel.frac(car) < 0.12
        ? { units: PRICE.rescue.units, unit: PRICE.fuel.unit[fuel.fuelTypeOf(car.kind)],
          price: canisterCost(fuel.fuelTypeOf(car.kind)) } : null,
    };
  }

  tradeInValue() {
    const c = this.car;
    if (!c) return 0;
    const damage = Math.min(1, c.damage ?? 0);
    const o = c.retail ? showroomOffer(c.kind, damage) : carOffer(c.kind, this.seedOf(c), damage);
    return o ? Math.round(o.price * TRADE_IN / 100) * 100 : 0;
  }

  // Only after a clear bay has been found. Reprice at confirmation and
  // create the vehicle before paying so a failed placement costs nothing.
  order(kind, color, look, spot, quoted) {
    const offer = showroomOffer(kind);
    if (!offer || !spot || ![spot.x, spot.z, spot.h].every(Number.isFinite)) return null;
    const deal = this._confirm(offer.price, quoted);
    if (!deal || !wallet.canPay(deal.total)) return null;
    const car = this.h.vehicles.add(kind, spot.x, spot.z, spot.h, color, look);
    if (!car) return null;
    car.retail = true;
    car.unlocked = true;
    fuel.fill(car, Infinity);
    this.h.parked.push(car);
    if (!this._purchase(car, deal)) {
      removeParked(this.h, car);
      return null;
    }
    return car;
  }

  /** Pay and take ownership. False (and nothing changed) when it cannot be done. */
  buy(car, quoted) {
    const v = this.view(car);
    if (v.mine || !v.offer || car.owned || car.sinking || car.gone || car.proxy) return false;
    if (this.h.game?.car !== car && (!this.h.parked.includes(car) || car.seats?.some(Boolean))) return false;
    if (Math.abs(car.speed ?? 0) > 1) return false;          // not out of a moving car
    const deal = this._confirm(v.offer.price, quoted ?? v.offer.price);
    return !!deal && this._purchase(car, deal);
  }

  _purchase(car, deal) {
    this.paying = true;
    try {
      if (!wallet.pay(deal.total, 'auto')) return false;
      if (car._show && !car._show.gone) car.retail = true;
      this._adopt(car, !!deal.tradeId);
      return true;
    } finally { this.paying = false; }
  }

  // Make `car` the owned one. A car bought where it stands in a car park or
  // at the kerb is still on its stall's books, and both streamers remove
  // their own cars (the lot thins out for the day, the player walks away).
  // They keep their stalls private (a WeakMap each, see parkinglots.js), so
  // this does not reach in: `owned` is the flag both of them test, and a stall
  // holding an owned car lets go of it and stays empty.
  _adopt(car, trade) {
    // Keep the original stall even if the room drops its public cid.
    const origin = parkingId(car);
    if (origin && !Number.isInteger(car.parkIdx)) car.parkOrigin = origin;
    this.seedOf(car);
    car._lot = false;
    if (car._show) car._show.gone = true;
    if (this.car) {
      if (!trade) this.stored.push(this.snapshot());
      this._retire(!trade);
    }
    this.car = car;
    car.fleetId = newId();
    car.fleetStored = false;
    car.owned = true;
    if (hasPremium()) this.freeId = null;
    else if (this.freeId) this.freeId = car.fleetId;
    notifyFleet(this);
  }

  _retire(stored) {
    const old = this.car;
    old.owned = false;
    old.fleetStored = stored;
    if (stored || old.retail) removeParked(this.h, old);
  }

  selectCar(id, keep = false) {
    if (!this.car || !validId(id) || this.paying || !this.current() || !this.available()) return false;
    if (keep && !this.choosing) return false;
    if (this.car.fleetId !== id) {
      const index = this.stored.findIndex(c => c.id === id);
      const p = this.h.player, g = this.h.game;
      if (index < 0 || (!keep && !hasPremium()) || !this.canStore() ||
          g?.car || g?.jet || g?.heli || p?.inCar || p?.boarding || p?.exiting || p?.doorAnim ||
          p?.ragdoll || p?.bike || this.h.trains?.riding) return false;
      const next = this.stored[index], old = this.snapshot();
      if (!fits(this.h, this.car, next)) return false;
      const placed = { ...next, x:old.x, z:old.z, h:old.h, y:old.y };
      const car = this._spawn(placed);
      if (!car) return false;
      this._retire(true);
      this.stored[index] = old;
      this.car = car;
    } else if (!keep) return true;
    this.freeId = keep ? id : null;
    notifyFleet(this);
    return true;
  }

  /** Ten units of fuel, delivered to the owned car. For the day it ran dry
   *  three streets from a pump. */
  canister(car) {
    if (car !== this.car) return false;
    const c = this.view(car).canister;
    if (!c || !wallet.pay(c.price, 'kanystr')) return false;
    fuel.fill(car, c.units);
    notifyFleet(this);
    return true;
  }

  /** Put the owned car right: damage to zero and the dented shell replaced. */
  repair(car) {
    if (car !== this.car) return false;
    const v = this.view(car);
    if (!v.canRepair || v.repair <= 0) return false;
    if (!wallet.pay(v.repair, 'oprava')) return false;
    straighten(car);
    notifyFleet(this);
    return true;
  }

  // ---- persistence ---------------------------------------------------------
  snapshot() {
    const c = this.car;
    if (!c) return this.unplaced ? { ...this.unplaced } : null;
    return { id:c.fleetId, kind: c.kind, color: c.color, look: c.look ?? 0, x: c.x, z: c.z, h: c.heading, y: c.y,
      ...(c.retail ? { retail: true } : {}),
      ...(c.parkOrigin ? { parkOrigin: c.parkOrigin } : {}),
      fuel: fuel.levelOf(c), damage: c.damage ?? 0, seed: this.seedOf(c),
      ...(c.flatTyres ? {flatTyres:c.flatTyres} : {}),
      ...(c.brokenLamps ? {brokenLamps:c.brokenLamps} : {}),
      parkIdx: Number.isInteger(c.parkIdx) ? c.parkIdx : null };
  }

  snapshotFleet() {
    if (!this.stored.length) return;
    return { v:1, stored:this.stored.map(c => ({ ...c })), ...(this.freeId ? {freeId:this.freeId} : {}) };
  }

  // An in-place return to a checkpoint restores the wallet too. Prepare
  // the saved vehicle before releasing the current one or touching money.
  reload(car, fleet) {
    if (this.paying || (this.car && !this.canStore())) return false;
    const next = new Garage(this.h, this.current, this.solo);
    next.restore(car, this.solo, fleet);
    if (next.unplaced) return false;
    if (this.car) {
      const id = this.car.fleetId;
      this._retire(next.car?.fleetId === id || next.stored.some(c => c.id === id));
    }
    this.car = next.car;
    this.stored = next.stored;
    this.freeId = next.freeId;
    this.unplaced = null;
    if (this.solo && Number.isInteger(car?.parkIdx) && this.h.parkedFleet?.[car.parkIdx] === null) {
      this.car.parkIdx = car.parkIdx;
      this.h.parkedFleet[car.parkIdx] = this.car;
    }
    notifyFleet(this);
    return true;
  }

  /**
   * Bring the saved car back. In single player a car from the spawn fleet is
   * the SAME object the map just placed (moved to where you left it), so there
   * is no twin standing at its old spot. In co-op the fleet is everybody's, so
   * yours comes back as a car of its own and the fleet is left alone.
   */
  restore(s, solo, fleet) {
    if (!s || this.car) return;
    this.solo = solo;
    const h = this.h;
    const saved = readFleet(fleet, s, c => c && { ...c });
    this.stored = saved?.stored ?? [];
    this.freeId = hasPremium() ? null : saved?.freeId ?? null;
    this.car = this._spawn(s);
    // Keep an unavailable vehicle in the checkpoint if its original slot is
    // occupied. An unrelated autosave must never replace it with an empty slot.
    this.unplaced = this.car ? null : { ...s };
    if (!this.car) return;
    this.reconcileParked();
    // The parking streamers fill their stalls on the first step, BEFORE the
    // save is applied (main.js steps them ahead of career.update), and a stall
    // cannot know that the saved car is about to stand in it. Left where it was
    // bought, that is the car's identical twin on the same spot. Whatever stall
    // car is in the way goes; its stall finds it gone and stays empty.
    for (let i = h.parked.length - 1; i >= 0; i--) {
      const c = h.parked[i];
      if (!c._lot && !c._kerb && !c._show) continue;
      if (c.owned || c.seats?.some(Boolean) || Math.abs(c.y - s.y) > 2.5) continue;
      if (!standsIn(s.x, s.z, c.x, c.z, c.heading, s.h)) continue;
      h.parked.splice(i, 1);
      h.vehicles.remove(c);
    }
    notifyFleet(this);
  }

  _spawn(s) {
    const h = this.h;
    let car;
    const slot = this.solo ? spawnSlot(s) : null;
    const fleet = slot !== null ? h.parkedFleet?.[slot] : null;
    if (fleet && fleet.kind === s.kind && !fleet._lot && !fleet.owned) {
      if (!idle(h,fleet) || fleet.securityCopy) return null;
      car = fleet;
      car.x = s.x; car.z = s.z; car.heading = s.h; car.speed = 0;
      // vehicles.js settles an un-grounded parked car onto the road the first
      // frame the terrain under it is known; clearing the flag asks for that
      car._grounded = false;
    } else {
      car = h.vehicles.add(s.kind, s.x, s.z, s.h, s.color, Number.isInteger(s.look) ? s.look & 255 : undefined);
      if (!car) return null;
      h.parked.push(car);
      // The late-spawn path in main finds a slot by seed if its city has
      // not loaded yet. Only reattach a slot that we previously vacated.
      if (slot !== null && h.parkedFleet?.[slot] === null) {
        car.parkIdx = slot;
        h.parkedFleet[slot] = car;
      }
    }
    // The saved LEVEL: vehicles.js settles an un-grounded car onto the surface
    // nearest its y, and vehicles.add put it on the HIGHEST one (the overpass
    // over the D11 lane it was left in, the deck over a car park under it).
    if (Number.isFinite(s.y)) { car.y = s.y; car._grounded = false; }
    if (s.retail) car.retail = true;
    const origin = parkingId(s);
    if (origin && !Number.isInteger(car.parkIdx)) car.parkOrigin = origin;
    car._buySeed = s.seed;
    restoreParts(car,s);
    car.damage = s.damage;
    if (Number.isFinite(s.fuel)) {
      const now = fuel.levelOf(car);                 // seeds the tank
      if (s.fuel > now) fuel.fill(car, s.fuel - now);
      else car._fuel = s.fuel;
    }
    car.fleetId = validId(s.id) ? s.id : legacyId(s);
    car.owned = true;
    return car;
  }
}
