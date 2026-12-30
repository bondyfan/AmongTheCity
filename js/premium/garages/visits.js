// One mounted world at a time. An invitation can only open a read-only visit.
// The visits module owns consent, room membership and the cancellation signal.
let world;
const listeners = new Set();

export function attachGarages(instance) {
  world = instance;
  return () => { if (world === instance) world = null; };
}

export function hostSnapshot(home) { return world?.snapshot(home) ?? null; }
export function garageSpace() { return world?.space() ?? null; }
export async function enterGuest(snapshot, options) {
  if (!options?.signal || options.signal.aborted || !world) return false;
  return world.enter(snapshot, options);
}

export function onGarageStep(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function stepGuests(dt, space) {
  for (const fn of listeners) {
    try { fn(dt, space); }
    catch (error) {
      listeners.delete(fn);
      console.warn('Garáž, návštěvy', error);
    }
  }
}
