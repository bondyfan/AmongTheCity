// Cars from the fleet, room, kerb and lot can all be re-created. Keep
// their original parking identity through a garage purchase as well.
// Never use live coordinates, object order, licence plates or paint.
export function parkingId(car) {
  if (Number.isInteger(car.parkIdx) && car.parkIdx >= 0) return 'p:' + car.parkIdx;
  if (car.parkOrigin === 'loan') return 'loan';
  const id = car.parkOrigin ?? car.cid;
  return typeof id === 'string' && /^(?:p:\d{1,6}|[kl]:-?\d{1,9},-?\d{1,9})$/.test(id) ? id : null;
}

export function findId(car) {
  const id = parkingId(car);
  if (id) return car.kind + '|' + id;
  // Showroom deliveries get their saved seed before their first drive.
  // A traffic car can get its price seed while driving. Never roll on it.
  return car.owned && car.retail && Number.isInteger(car._buySeed) ? car.kind + '|g:' + car._buySeed : null;
}

// Decorate the storage injected into the one Bag. The IDs are metadata,
// never inventory lines. Bag.save commits them in the same write as the
// count, including on subsequent shopping, eating and equipment changes.
// A replay has no backing storage and retains its own in-memory set.
export function withTrunkFinds(storage) {
  const finds = new Set();
  let slot, previous;
  return {
    finds,
    getItem(key) {
      const raw = storage?.getItem(key) ?? null;
      const ids = JSON.parse(raw ?? '{}')?.trunkFinds;
      finds.clear();
      if (Array.isArray(ids)) for (const id of ids) if (typeof id === 'string') finds.add(id);
      slot = key;
      previous = raw;
      return raw;
    },
    setItem(key, value) {
      if (!storage) return;
      // Do not resurrect a previous visit after a reset or another tab's pickup.
      if (key !== slot || (storage.getItem(key) ?? null) !== previous) throw Error('Bag changed');
      const raw = finds.size ? JSON.stringify({ ...JSON.parse(value), trunkFinds: [...finds] }) : value;
      storage.setItem(key, raw);
      previous = raw;
    },
  };
}

export function collected(bag, id) {
  return bag.store?.finds?.has(id) ?? true;
}

export function collect(bag, id, transfer) {
  if (collected(bag, id)) return false;
  const { finds } = bag.store;
  finds.add(id);
  let saved = false;
  try {
    saved = transfer();
    return saved;
  } finally {
    if (!saved) finds.delete(id);
  }
}
