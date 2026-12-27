// Fixed corridors in the Czech world, x east and z south. Each covers one
// crossing, well north of LKPD's 09/27 or clear of both Prague approaches.
// Neighbouring flights use opposite ends of the day. No camera-relative grid.
import { DAY_LENGTH } from '../config.js';
import { sampleClimate } from '../climate.js';
import { REGIONS } from '../regions.js';

export const routes = [
  { name: 'Labe, Pardubice', x: -548, z: -965 },
  { name: 'Dubina', x: 3930, z: -1510, evening: true },
  { name: 'Kunětická hora', x: 3780, z: -5490 },
  { name: 'Hradec Králové', x: 5310, z: -19220, evening: true },
  { name: 'Kolín, východ', x: -38250, z: -170, evening: true },
  { name: 'Poděbrady', x: -45730, z: -11900 },
  { name: 'D11, Chlumec', x: -24990, z: -10940 },
  { name: 'D11, km 30', x: -55050, z: -9230, evening: true },
  { name: 'Praha, Letná', x: -95540, z: -7200, evening: true },
  { name: 'Zlín', x: 137100, z: 89660 },
  { name: 'Březůvky', x: 139230, z: 97450, evening: true },
  { name: 'Luhačovice', x: 143500, z: 103300 },
];

export const halfFlight = 100; // real seconds on either side of the midpoint
export const range = 2000;
const hour = DAY_LENGTH / 24;
const slope = .95 / 2.7; // prevailing wind in clouds.js
export function smooth(t) {
  t = Math.max(0, Math.min(1, t));
  return t * t * (3 - 2 * t);
}

// Invert climate.sunHeight at the horizon, so a January flight still takes
// place in daylight. One game hour lasts a real minute.
export function crossingHour(sun, evening) {
  const daylight = Math.acos(-sun.sl * sun.sd / (sun.cl * sun.cd)) * 12 / Math.PI;
  return sun.noon + (evening ? 1 : -1) * (daylight - 1.8);
}

export function fairWeather(c) {
  // Fade between two states in the controller. A steady breeze must not
  // leave a half-transparent envelope hanging in the sky.
  return c.wind < .93 && c.fog < .2 && c.rain + c.flakes < .07 && c.cloud < .68;
}

export function crossing(eye, day, sun) {
  if (!sun) return null;
  const evening = day * 24 > sun.noon;
  const t = (day * 24 - crossingHour(sun, evening)) * hour;
  if (Math.abs(t) >= halfFlight) return null;
  for (const route of routes) {
    if (!!route.evening !== evening) continue;
    const dx = eye.x - route.x, dz = eye.z - route.z;
    if (dx * dx + dz * dz < (range + 480) ** 2) return { route, t };
  }
  return null;
}

// Integrate a piecewise linear wind from the midpoint in both directions.
// Samples use the shared weather clock and the clear-air strength, never dt
// or a local gust at the moment the observer happened to arrive.
const step = 20;
export function plan(route, midpointMs) {
  const speeds = [], distances = [0];
  for (let t = -halfFlight; t <= halfFlight; t += step) {
    const { wind } = sampleClimate(midpointMs + t * 1000, REGIONS.cz, { weather: 'clear' });
    const v = 2.7 * (.66 + .54 * wind);
    const i = speeds.length;
    if (i) distances.push(distances[i - 1] + step * (v + speeds[i - 1]) / 2);
    speeds.push(v);
  }
  const phase = (midpointMs / 1000 + route.x) % 97;
  return { route, phase, speeds, distances };
}

export function position(flight, t) {
  const { route, speeds, distances, phase } = flight;
  const i = Math.min(speeds.length - 2, Math.floor((t + halfFlight) / step));
  const s = t + halfFlight - i * step;
  const dx = distances[i] - distances[halfFlight / step] +
    s * (speeds[i] + (speeds[i + 1] - speeds[i]) * s / (2 * step));
  return {
    x: route.x + dx,
    z: route.z + dx * slope + 28 * Math.sin(phase) + 7 * Math.sin(t * .04 + phase),
  };
}

// Read the streamed height field once for the whole swept strip, including
// the high ground ahead. Never use Terrain's nearest-tile fallback or drag
// the basket up and down with individual roofs and road cuttings.
export function flightLevel(flight, terrain) {
  let top = -Infinity;
  for (let t = -halfFlight; t <= halfFlight; t += 4) {
    const { x, z } = position(flight, t);
    for (let offset = -24; offset <= 24; offset += 12) {
      if (!terrain.ready(x, z + offset)) return null;
      top = Math.max(top, terrain.heightAt(x, z + offset));
    }
  }
  return Number.isFinite(top) ? top + 152 : null;
}

export function lift(t, phase) {
  const cycle = 26 + 3 * Math.sin(phase);
  const age = ((t + phase) % cycle + cycle) % cycle;
  const fire = smooth(age / .32) * smooth((2.65 - age) / .63);
  // Heat builds before the climb. The slow variation is a change of level
  // over the crossing, the smaller one is the burner cycle.
  const height = 13 * Math.sin(t * .028 + phase) - 2.35 * Math.cos((age - 2) * 2 * Math.PI / cycle);
  return { height, fire };
}
