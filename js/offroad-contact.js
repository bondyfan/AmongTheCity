import { climate } from './climate.js';
import { smooth } from './ground-contact.js';

const empty = Object.freeze([]);
const cache = new WeakMap();

// Borrowed until the next physics step. Readers never advance or drain it.
export function offroadWheels(vehicle) {
  const state = cache.get(vehicle);
  return state && state.x === vehicle.x && state.z === vehicle.z &&
    state.level === vehicle.y && state.heading === vehicle.heading ? state.wheels : empty;
}

export function publishWheels(vehicle, state) {
  state.x = vehicle.x;
  state.z = vehicle.z;
  state.level = vehicle.y;
  state.heading = vehicle.heading;
  cache.set(vehicle, state);
}

export function clearWheels(vehicle) {
  cache.delete(vehicle);
}

export function soilWetness() {
  return climate.soilWet ?? Math.max(climate.rain, climate.wet);
}

// SURF.grass through SURF.dirt. Use world metres, even on rebased terrain.
export function mudAt(x, z, id, wet = soilWetness(), snow = climate.snow) {
  if (id == null || id < 0 || id > 4 || snow >= .05) return 0;
  const shade = id === 2 ? .11 : id >= 3 ? .07 : 0;
  // Match forest-habitat.moisture without pulling tree meshes into the
  // ground shader import graph. The last, shorter wave breaks up the edges.
  const damp = .47 + .21 * Math.sin(.164 * x + .093 * z) + .17 * Math.sin(.237 * z - .058 * x)
    + .11 * Math.sin(.41 * x - .36 * z) + .075 * Math.sin(1.37 * x + 1.91 * z);
  return smooth(.74, 1.07, damp + shade + .42 * wet) * (1 - smooth(0, .05, snow));
}
