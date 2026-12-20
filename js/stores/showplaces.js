import { regionId } from '../regions.js';
import { sellsCars, SHOW_NAME, storeKey } from './showtags.js';
import rows from './showplaces-data.js';

// One region per page. Keep exact entrance positions available when the
// corresponding 4.8 km tile isn't streamed (map planning from another town).
const regions = new Map();
export function showPlaces(id = regionId()) {
  if (!regions.has(id)) {
    const places = (rows[id] ?? []).map(([x,z,key,front]) =>
      ({ x, z, key, front, kind: 'showroom', label: SHOW_NAME }));
    regions.set(id, { places, buildings: new Map(places.filter(p => p.key != null).map(p => [p.key,p])) });
  }
  return regions.get(id);
}

// Run before the first landmark lookup and before the worker gets the cell.
// Do not remove features or renumber identities shared with other clients.
export function markShowroom(f) {
  if (!sellsCars(f)) return;
  const place = showPlaces().buildings.get(storeKey(f));
  f.n = SHOW_NAME;
  delete f.b;
  if (place?.front != null) f._sf = place.front;
  else f._counter = true;
}

export function markSalesPoint(v) {
  if (!sellsCars(v, v.t)) return;
  v.n = SHOW_NAME;
  delete v.b;
}
