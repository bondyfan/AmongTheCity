import { hash32 } from '../../seeded.js';

export const LIMIT = 10;
export const validId = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(id);

// Old saves have one car but no ID. Give repeated loads the same identity
// even before the next checkpoint. Two new copies of one model need distinct IDs.
export function legacyId(c) {
  return 'legacy-' + hash32([c.kind,c.seed,c.color,c.look ?? 0,c.parkIdx].join('|')).toString(36);
}

export function newId() {
  return globalThis.crypto?.randomUUID?.() ??
    'car-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
}

// The normal v3 car field is the one live vehicle. Its transform may have
// been corrected by the D11 autosave, so never write a second copy here.
export function readFleet(raw, active, readCar) {
  if (!active || raw?.v !== 1 || !Array.isArray(raw.stored)) return;
  const activeId = active.id ?? legacyId(active);
  const seen = new Set([activeId]), stored = [];
  for (const candidate of raw.stored.slice(0, LIMIT * 2)) {
    const car = readCar(candidate);
    if (!car || !validId(car.id) || seen.has(car.id)) continue;
    seen.add(car.id);
    stored.push(car);
    if (stored.length === LIMIT - 1) break;
  }
  if (!stored.length) return;
  return { v:1, stored, ...(raw.freeId === activeId ? {freeId:activeId} : {}) };
}
