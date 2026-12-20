import { makeKit } from './kit.js';
import { football } from './football.js';
import { court } from './courts.js';
import { playground } from './playground.js';
import { clearOfTrees } from './plan.js';

const defaults = {
  soccer: 'grass',
  futsal: 'rubber',
  beach_soccer: 'sand',
  beachvolleyball: 'sand',
  field_hockey: 'artificial_turf',
  tennis: 'acrylic',
  basketball: 'court',
  handball: 'tartan',
  volleyball: 'court',
  badminton: 'court',
  playground: 'chips',
  boules: 'gravel',
  multi: 'court',
  athletics: 'tartan',
};
const floor = {
  grass: [0x50934c, 'grass'],
  artificial_turf: [0x328364, 'grass'],
  sand: [0xe8c892, 'dirt'],
  clay: [0xc46845, 'dirt'],
  rubber: [0x439c9b, 'concrete'],
  asphalt: [0x606468, 'asphalt'],
  concrete: [0x9a9b97, 'concrete'],
  gravel: [0xb6a284, 'gravel'],
  dirt: [0xb79872, 'dirt'],
  paving: [0xaba9a4, 'paving'],
  woodchips: [0xc59561, 'dirt'],
  wood: [0xb67e4b, 'concrete'],
  tartan: [0xb95946, 'concrete'],
  acrylic: [0x487e9e, 'concrete'],
  court: [0x547b81, 'concrete'],
  chips: [0xcdab7e, 'dirt'],
  cobble: [0x948f88, 'cobble'],
};
export function sportSurface(f) {
  if (!f.game || f.game === 'unknown' || f.game === 'stadium' || f.game === 'indoor' || f.point) return null;
  return floor[f.finish || f.s || defaults[f.game]] ?? null;
}

// Tint existing tessellated turf, including the irregular margins. No second
// overlapping plane, texture or extra material.
export function mow(g, f) {
  const b = f._sport;
  if (!b || f.game !== 'soccer' || sportSurface(f)?.[1] !== 'grass') return;
  const { color, position } = g.attributes;
  const bands = Math.max(4, Math.round(b.L / 14)) * 2;
  for (let i = 0; i < position.count; i++) {
    const u = (position.getX(i) - b.x) * b.dx + (position.getZ(i) - b.z) * b.dz;
    const gain = 1 + 0.22 * Math.tanh(3 * Math.sin((u / b.L + 0.5) * Math.PI * bands));
    for (let j = 0; j < 3; j++) color.array[3 * i + j] *= gain;
  }
}
export function trimTrees(trees, green) {
  if (!trees.length || !green.some((f) => f._sport)) return;
  const fields = green.filter((f) => f._sport);
  let n = 0;
  for (const t of trees) if (!fields.some((f) => clearOfTrees(f, t.x, t.z))) trees[n++] = t;
  trees.length = n;
}
const goals = new Set(['soccer', 'handball', 'field_hockey', 'futsal', 'beach_soccer']);
// Follow the pitch fill, including any embankment rising under it. A cutting
// can extend 4.5 m past a path and must not pull the lines below the fill.
// The fill itself still gets clipped under the actual path in meshes.js.
export function fieldGround(ground) {
  if (!ground?.raw) return ground;
  return { heightAt: (x, z) => Math.max(ground.raw.heightAt(x, z), ground.heightAt(x, z)) };
}

export function* sportsInto(sink, green, key, ground, hexRGB, paint, userData) {
  for (const f of green) {
    if (!f._sport || f._home !== key) continue;
    const b = f._sport,
      spots = [],
      start = sink.mark(),
      layer = sink.layer;
    const k = makeKit(sink, b, f.point ? ground : fieldGround(ground), hexRGB, spots);
    sink.at(paint);
    if (b.pieces) playground(k, b);
    else if (goals.has(f.game)) football(k, b, f.game);
    else court(k, b, f.game);
    sink.at(layer);
    sink.fixFrom(start);
    if (spots.length) (userData.sports ??= {})[f._id] = spots;
    yield;
  }
}
