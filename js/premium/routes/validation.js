import { REGIONS, unproject } from '../../regions.js';

export const DEFAULT_RULES = Object.freeze({ car: 'any', weather: 'auto', hour: null, traffic: true, police: true });
export const CARS = Object.freeze({
  any: 'Libovolné auto', octavia: 'Škoda Octavia', fabia: 'Škoda Fabia', bmw: 'BMW řady 3',
  mercedes: 'Mercedes-Benz třídy E', tesla: 'Tesla Model 3', golf4: 'Volkswagen Golf IV',
  ranger: 'Ford Ranger', octaviaCombi: 'Škoda Octavia Combi', picasso: 'Citroën Grand C4 Picasso',
});
export const WEATHER = Object.freeze({ auto: 'Podle světa', clear: 'Jasno', rain: 'Déšť', fog: 'Mlha' });
export const MAX_POINTS = 32;
export const MIN_GAP = 30;
export const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const lengthOf = points => points.reduce((m, p, i) => i ? m + gap(points[i-1], p) : 0, 0);

function record(obj, fields) {
  return obj && typeof obj === 'object' && !Array.isArray(obj) &&
    fields.every(key => Object.hasOwn(obj, key)) && Object.keys(obj).length === fields.length;
}

function readRules(value) {
  if (!record(value, Object.keys(DEFAULT_RULES))) return null;
  const { car, weather, hour, traffic, police } = value;
  if (typeof car !== 'string' || !Object.hasOwn(CARS, car) ||
      typeof weather !== 'string' || !Object.hasOwn(WEATHER, weather) ||
      !(hour === null || (Number.isInteger(hour) && hour >= 0 && hour <= 23)) ||
      typeof traffic !== 'boolean' || typeof police !== 'boolean') return null;
  return { car, weather, hour, traffic, police };
}

function inside(x, z, region) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  // Mahé uses a false origin and has no continental pack envelope.
  if (region === 'mahe') return x >= -14400 && x <= 14400 && z >= -110400 && z <= -76800;
  const area = REGIONS[region], b = area.envelope;
  const { lat, lon } = unproject(x, z, area);
  return lat >= b.latS && lat <= b.latN && lon >= b.lonW && lon <= b.lonE;
}

// The wire format contains ordered gates only. A loop can finish back at the start.
// The local editor additionally checks the road under every new or moved gate.
export function pointsError(points, region, partial = false) {
  if (!Array.isArray(points) || points.length > MAX_POINTS) return 'Na trasu se vejde nejvýš 32 bodů.';
  if (!partial && points.length < 2) return 'Vyznač na mapě start a cíl.';
  if (typeof region !== 'string' || !Object.hasOwn(REGIONS, region)) return 'Neznámá mapa.';
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (!record(p, ['x','z']) || !inside(p.x, p.z, region)) return 'Bod leží mimo mapu.';
    if (i && gap(points[i-1], p) < MIN_GAP) return 'Sousední body musí být od sebe alespoň 30 m.';
  }
  return '';
}

export function routeName(raw) {
  if (typeof raw !== 'string' || raw.length > 128 ||
      /[<>\p{Cc}\p{Cs}\p{Bidi_Control}\u2028\u2029]/u.test(raw)) return '';
  const name = raw.normalize('NFC').trim();
  return name.length <= 48 && /[\p{L}\p{N}\p{S}]/u.test(name) ? name : '';
}

// Used on both sides of the challenges API. Never pass through untrusted fields.
export function validateRoute(raw) {
  try {
    if (!record(raw, ['v','id','name','region','points','rules'])) return null;
    const { v, id, region, points } = raw;
    if (v !== 1 || typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(id)) return null;
    const name = routeName(raw.name), rules = readRules(raw.rules);
    if (!name || !rules || !Array.isArray(points) || points.length > MAX_POINTS) return null;
    const copy = [];
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      if (!record(p, ['x','z'])) return null;
      copy.push({ x: p.x, z: p.z });
    }
    return pointsError(copy, region) ? null : { v, id, name, region, points: copy, rules };
  } catch { return null; }
}
