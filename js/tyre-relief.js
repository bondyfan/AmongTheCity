import { smooth } from './ground-contact.js';
import { SURF } from './surfaces.js';
import { noise } from './wildlife/habitat.js';

// Extra travel below the resolution of the height field. Both vehicles
// cross the same ridges. Only the springs see these, never the jump solver.
export function roughness(id, loose) {
  if (id == null || id < 0) return loose ? 1 : 0;
  switch (id) {
    case SURF.grass: return .62;
    case SURF.meadow: return 1;
    case SURF.gravel: return 1.18;
    case SURF.forest: return 1.35;
    case SURF.farm:
    case SURF.ballast:
    case SURF.dirt: return 1.55;
    default: return 0;
  }
}

// Signed, smoothly interpolated lattice values. Rotate the axes between
// bands so following a north/south street doesn't line up all the crests.
function field(x, z, seed) {
  const i = Math.floor(x), j = Math.floor(z);
  const u = smooth(0, 1, x - i), v = smooth(0, 1, z - j);
  const a = noise(i, j, seed) * (1 - u) + noise(i + 1, j, seed) * u;
  const b = noise(i, j + 1, seed) * (1 - u) + noise(i + 1, j + 1, seed) * u;
  return 2 * (a + (b - a) * v) - 1;
}

export function rollingLoad(speed) {
  return smooth(.15, 2.8, speed) * (.38 + .62 * smooth(2, 15, speed));
}

export function tyreRelief(x, z, load, rutLoad = 0) {
  if (!load) return 0;
  const u = .8 * x + .6 * z, v = .8 * z - .6 * x;
  const patch = .23 + .95 * smooth(-.52, .47, field(x / 14, z / 14, 3));
  const swell = field(u / 3.8, v / 3.8, 7);
  const rut = field(x / 1.32, z / 1.32, 13);
  const edge = field(v / .76, u / .76, 17);
  // Only exceptional peaks and hollows give the tyre a sharp impulse.
  const hit = smooth(.52, .94, Math.abs(edge)) * Math.sign(edge);
  const metres = patch * load * (.039 * swell + .027 * rut + .057 * hit);
  if (!rutLoad) return Math.max(-.078, Math.min(.078, metres));
  // Four-wheel suspension picks up the taller lips of these same ruts.
  // The tyre can bridge a dip more easily than it can swallow a crest.
  const lip = .09 * smooth(.43, .92, rut) - .03 * smooth(.57, .95, -rut);
  return Math.max(-.078, Math.min(.09, metres + patch * rutLoad * lip));
}
