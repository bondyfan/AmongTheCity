import { garageSpace } from './visits.js';

const bench = new Map();

export function garageOpen() { return !!garageSpace(); }

export function registerGarageAction(action) {
  if (!action?.id || !action.title || typeof action.open !== 'function') return () => {};
  bench.set(action.id, action);
  return () => { if (bench.get(action.id) === action) bench.delete(action.id); };
}

export function garageActions() { return [...bench.values()]; }
