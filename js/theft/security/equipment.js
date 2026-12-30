import { hash32 } from '../../seeded.js';
import { charge } from '../../playrules.js';
import { validId } from '../../premium/fleet/records.js';
import * as wallet from '../../wallet.js';

export const ALARM = 1, GPS = 2, LOCK = 4, INSURANCE = 8;
export const options = [
  {bit:ALARM, name:'Alarm', price:950, text:'Při pokusu o otevření spustí sirénu a upozorní tě.'},
  {bit:GPS, name:'GPS', price:1650, text:'Navigace sleduje i ukradený vůz.'},
  {bit:LOCK, name:'Zesílený zámek', price:2100, text:'Zvýší obtížnost o dvě třídy, nejvýš na pátou.'},
  {bit:INSURANCE, name:'Pojištění', price:2900, text:'Při odcizení se vůz vrátí do 45 s místo 3 minut.'},
];
export const priceOf = item => charge(item.price);

// The existing bag has a version-checked metadata set, separate from items.
// A reserved prefix cannot collide with a loot id (which starts with kind|).
// Garage.snapshot stores the same purchase seed, even for a fleet car whose
// parkIdx is deliberately omitted when it is restored in a shared room.
const prefix = 'guard:1:';
function keyFor(c) {
  // Two identical showroom orders can share even their purchase seed.
  // Cars restored from single-car saves keep the original bag keys.
  if (validId(c.fleetId) && !c.fleetId.startsWith('legacy-')) return 'guard:2:' + c.fleetId + ':';
  const seed = c._buySeed ?? hash32(Number.isInteger(c.parkIdx)
    ? 'fleet|' + c.parkIdx + '|' + c.kind
    : c.kind + '|' + Math.round(c.x) + '|' + Math.round(c.z));
  return prefix + [c.kind, seed, c.color, c.look ?? 0].join(':') + ':';
}

export function equipment({bag,world,owned,enabled,notify}) {
  const store = bag?.store, slot = bag?.key, ids = store?.finds;
  const attached = () => bag?.store === store && bag?.key === slot && (!world?.stores || world.stores.bag === bag);
  let current, key, buying = false;

  function read() {
    if (!attached()) return 0;
    const car = owned();
    if (car !== current) {
      // Only a trade-in retires equipment. A stored car can return later.
      if (current && !current.fleetStored && ids) {
        const old = options.map(o => key + o.bit).filter(id => ids.has(id));
        if (old.length) {
          old.forEach(id => ids.delete(id));
          if (!bag.save()) old.forEach(id => ids.add(id));
        }
      }
      current = car;
      key = car ? keyFor(car) : '';
    }
    if (!car?.owned || car.securityCopy || !ids) return 0;
    let mask = 0;
    for (const o of options) if (ids.has(key + o.bit)) mask |= o.bit;
    return mask;
  }

  function buy(car, option) {
    if (buying || !attached() || !enabled() || !car?.owned || owned() !== car || car.securityCopy ||
        !options.includes(option) || (read() & option.bit)) return false;
    const cost = priceOf(option);
    if (!wallet.canPay(cost)) { notify('Nemáš dost peněz.'); return false; }
    if (!ids || ids.size >= 8192) { notify('Výbavu nelze uložit.'); return false; }
    const id = key + option.bit;
    buying = true;
    try {
      ids.add(id);
      if (!bag.save()) {
        ids.delete(id);
        notify('Výbavu nelze uložit. Platba neproběhla.');
        return false;
      }
      if (!wallet.pay(cost,option.name)) {
        ids.delete(id);
        bag.save();
        return false;
      }
      notify(option.name + ' · aktivní');
      return true;
    } finally { buying = false; }
  }
  return {read,buy};
}
