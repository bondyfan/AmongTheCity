// The included studio is derived from access. Only store property IDs,
// never positions, prices, player details or a subscription flag.
import { catalog, homeById } from './catalog.js';

export function readHomes(raw) {
  const studio = catalog[0];
  if (raw === undefined) return { owned: [studio], active: studio };
  if (!raw || raw.v !== 1 || !Array.isArray(raw.ids) || raw.ids.length >= catalog.length) return null;
  const owned = [studio];
  for (const id of raw.ids) {
    const home = homeById(id);
    if (!home || owned.includes(home)) return null;
    owned.push(home);
  }
  const active = homeById(raw.active);
  return owned.includes(active) ? { owned, active } : null;
}

export function homeChange(raw, id, action) {
  const book = readHomes(raw), home = homeById(id);
  if (!book || !home) return null;
  const { owned, active } = book;
  if (action === 'buy' && !owned.includes(home)) owned.push(home);
  else if (action !== 'select' || !owned.includes(home) || active === home) return null;
  return {
    cost: action === 'buy' ? home.price : 0,
    next: { v: 1, ids: owned.slice(1).map(h => h.id), active: action === 'select' ? id : active.id },
  };
}
