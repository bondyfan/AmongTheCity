// Shared worlds use the fixed simulation budget. Solo Premium can change
// traffic, climate and police activity. Pedestrian and patrol counts remain
// separate Dev options, stored independently of the player's preferences.
export const WORLD = Object.freeze({ traffic: 120, peds: 60, police: 0.70 });
export const WORLD_KEYS = Object.freeze(Object.keys(WORLD));

export const AUTO_CLIMATE = Object.freeze({ season: 'auto', weather: 'auto' });
export const WORLD_DEFAULTS = Object.freeze({ ...WORLD, ...AUTO_CLIMATE, policeOff: false });

export const CLIMATE_ROWS = Object.freeze([
  ['season', 'Roční období', [['auto', 'Podle data'], ['spring', 'Jaro'], ['summer', 'Léto'],
    ['autumn', 'Podzim'], ['winter', 'Zima']]],
  ['weather', 'Počasí', [['auto', 'Proměnlivé'], ['clear', 'Jasno'], ['rain', 'Déšť'],
    ['fog', 'Mlha'], ['snow', 'Sníh']]],
]);

// [key, label, [value, text] rungs]: the labels and rungs the panel always had
export const WORLD_ROWS = Object.freeze([
  ['traffic', 'Hustota provozu', [[0, 'Žádná'], [60, 'Řídká'], [120, 'Běžná'], [240, 'Hustá']]],
  ['peds', 'Chodci', [[0, 'Žádní'], [12, 'Málo'], [34, 'Běžně'], [60, 'Rušno']]],
  // how many police cars are on the streets (js/traffic.js patrolP)
  ['police', 'Policejní hlídky', [[0, 'Žádné'], [0.30, 'Málo'], [0.70, 'Běžně'], [1.30, 'Hodně']]],
]);

const rungs = (k) => WORLD_ROWS.find((r) => r[0] === k)[2].map(([v]) => v);
const nearest = (list, v) => list.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));

/** The world values a stored blob holds, snapped to the offered rungs; only
 *  the keys it really has. A hand-edited 100000 cars is the nearest rung. */
export function storedWorld(saved) {
  const out = {};
  for (const k of WORLD_KEYS) {
    const v = saved?.[k];
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = nearest(rungs(k), v);
  }
  return out;
}

/** Dev layer only. Solo overrides, when allowed, go on top. */
export function worldValues(saved, free) {
  return { ...WORLD, ...(free ? storedWorld(saved) : {}) };
}

/** Never let a regular save overwrite the Dev counts with the solo or room budget. */
export function forStorage(S, kept, free) {
  if (free) return S;
  const out = { ...S };
  for (const k of WORLD_KEYS) {
    if (Object.hasOwn(kept ?? {}, k)) out[k] = kept[k];
    else delete out[k];
  }
  return out;
}

// Whitelist both the keys and the values. A saved preference cannot grant
// access, turn off patrols for other players, or set a custom traffic cap.
export function storedClimate(saved) {
  const values = { ...AUTO_CLIMATE };
  for (const [key, , options] of CLIMATE_ROWS) {
    if (options.some(([value]) => value === saved?.[key])) values[key] = saved[key];
  }
  if (values.weather === 'snow') values.season = 'winter';
  return values;
}

export function storedSolo(saved) {
  return { ...storedClimate(saved), traffic: storedWorld(saved).traffic ?? WORLD.traffic,
    policeOff: saved?.policeOff === true };
}
