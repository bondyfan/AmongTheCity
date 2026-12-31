import { isLocked } from '../carlocks.js';
import { hash32 } from '../seeded.js';
import { STRAP_ID, returnStrap, strapCount } from '../stores/tie-downs.js';
import { findId, collected, collect } from './trunk-finds.js';
import { kitModel, placeKit } from './trunk-kit.js';

// Only real passenger / utility bodies with usable boots. Legacy aliases
// have already been resolved by Vehicles.add. Unknown kinds stay empty.
export const STRAP_CHANCE = Object.freeze({
  silvia: 0,
  miniHatch: 8, fabia: 12, golf4: 15, octavia: 30, octaviaCombi: 30,
  picasso: 35, compactSUV: 38, short4x4: 45, van: 50, ranger: 50,
  rx7: 0,
  mercedes: 12, bmw: 7, tesla: 3, roadster: 0,
});

export function kitInCar(car) {
  const chance = STRAP_CHANCE[car.kind];
  if (!(chance > 0) || car.rescue || car.service || car.police || car.armourModel ||
      car.story || car.home || (car._show && !car.owned) || car.spawnLife || car._lorry) return null;
  const id = findId(car);
  return id && hash32('trunk-kit|' + id) / 4294967296 < chance / 100 ? id : null;
}

function allowed(car) {
  return !car.ai && !car.proxy && !car.sinking && !car._driverIn && !car.seats?.[0] &&
    !car._parkKick && !(car.damage >= 1) && car.mesh?.visible && !isLocked(car);
}

export function createTrunkGear() {
  const active = new Map();
  let model, disposed = false;

  function remove(car) {
    active.get(car)?.mesh?.removeFromParent();
    active.delete(car);
  }

  // Cache negative draws too. No storage reads, geometry creation or
  // hashing in the animation loop after the first frame of an opening.
  function update(ctx, car, view, open) {
    if (disposed) return;
    const bag = ctx.world?.stores?.bag;
    if (!bag || !allowed(car)) return remove(car);
    let entry = active.get(car);
    // Keep an unclaimed set on the floor until the lid finishes moving.
    // remove() is called when the actual compartment is dismantled.
    if (!open) {
      if (entry) entry.open = false;
      return;
    }
    if (!entry || entry.view !== view || entry.bag !== bag || entry.key !== bag.key || entry.store !== bag.store) {
      remove(car);
      const id = kitInCar(car);
      entry = { view, bag, key: bag.key, store: bag.store, id };
      active.set(car, entry);
      if (id && !collected(bag, id)) {
        model ??= kitModel();
        entry.mesh = placeKit(model, car, view.spec);
      }
    }
    entry.open = true;
    if (entry.mesh && collected(bag, entry.id)) {
      entry.mesh.removeFromParent();
      entry.mesh = null;
    }
    if (entry.mesh && ctx.manifest) {
      // A load can cover the set. Leave the animal accessible until its
      // footprint clears the webbing, including after a slide in the bed.
      const {x,z} = entry.mesh.position;
      entry.mesh.visible = !ctx.manifest(car).some(e => e.space.zone !== 'roof' &&
        Math.abs(e.x-x) < e.w*.5+.134 && Math.abs(e.z-z) < e.d*.5+.08);
    }
  }

  function offer(ctx, car, stillOpen) {
    const entry = active.get(car);
    if (!entry?.mesh?.visible) return null;
    const { bag, key, id } = entry;
    // The trunk's predicate owns distance, parking, level, hatch and
    // motion. Validate again at release, including a changed player slot.
    const valid = () => !disposed && active.get(car) === entry && entry.open && entry.mesh?.visible &&
      !ctx.held && (!ctx.ready || ctx.ready()) &&
      ctx.world?.stores?.bag === bag && bag.key === key && entry.store === bag.store && stillOpen() &&
      allowed(car) && kitInCar(car) === id && !collected(bag, id);
    if (!valid()) return null;
    return {
      label: (bag.full(STRAP_ID) ? 'Popruhy · taška plná · ' : 'Vzít popruhy · v tašce ') + strapCount(bag),
      run() {
        if (!valid()) return false;
        if (!collect(bag, id, () => returnStrap(bag))) {
          ctx.notify(bag.full(STRAP_ID) ? 'Taška je plná. Popruhy zůstaly ve voze.'
            : 'Tašku se nepodařilo uložit. Popruhy zůstaly ve voze.');
          return true;
        }
        remove(car);
        const tip = ctx.manifest?.(car).some(e=>e.space.zone==='roof') ? 'U zadních bočních dveří zvol Upnout.'
          : car.kind === 'ranger' ? 'Nalož jelena na korbu a zvol Upnout.'
          : 'U zadních dveří nalož na střechu a zvol Upnout.';
        ctx.notify('Popruhy +1 · v tašce ' + strapCount(bag) + ' · ' + tip);
        return true;
      },
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const car of active.keys()) remove(car);
    model?.geometry.dispose();
    model?.material.dispose();
  }
  return { update, offer, remove, dispose };
}
