// Map material wins. Age and the location of street works are inferred,
// anchored to the way so remeshing a block cannot move the repairs.
import { inPrague, oldTownK } from './praguezone.js';
import { rnd } from './typologycells.js';

export const ROAD_FINISH = {
  new: 1, used: 2, patched: 3, worn: 4, trench: 5,
  granite: 6, oldGranite: 7, paving: 8, charles: 9,
};
const express = /^(motorway|trunk)(_link)?$/;
const arterial = /^(primary|secondary|tertiary)(_link)?$/;
const local = /^(residential|unclassified|living_street|service)$/;

function streetSeed(name, fallback) {
  if (!name) return fallback;
  let seed = 0;
  for (let i = 0; i < name.length; i++) seed = (Math.imul(seed, 31) + name.charCodeAt(i)) | 0;
  return seed;
}

function asphaltAge(f, x, z, historic) {
  const block = Math.floor(x / 340) * 4093 + Math.floor(z / 340);
  const id = streetSeed(f.n, block);
  // Neighbouring stretches of a named street tend to have been relaid
  // together. A local contract can still stop at the next intersection.
  const age = rnd(id, 171) * .68 + rnd(block, 173) * .32;
  const a = ROAD_FINISH;
  if (express.test(f.t)) return age < .57 ? a.new : a.used;
  if (arterial.test(f.t)) {
    if (age < (f.t === 'tertiary' ? .29 : .45)) return a.new;
    return age < .71 ? a.used : a.patched;
  }
  if (age < .22) return a.new;
  if (age < .37) return a.used;
  if (rnd(id, 181) < .24 + .18 * historic) return a.trench;
  return age < .61 - historic * .12 ? a.patched : a.worn;
}

const inside = p => inPrague(p[0], p[1]);

export function pragueStreet(f, surface, layers, region) {
  if (region !== 'cz' || f._runway || f.rb || !f.p?.length) return null;
  // Only the three surveyed bridge ways carry the stone drainage courses.
  // The short street past the tower has the same name but no parapets.
  if (f.br) return f.n === 'Karlův most' && surface === layers.cobble && inside(f.p[0])
    ? { finish: ROAD_FINISH.charles, phase: 0 } : null;
  if (!f.d && f.t !== 'pedestrian') return null;
  // An inbound way can be owned by the neighbouring town. Only the
  // chords fully inside the city get the extra coordinates below.
  const first = f.p.find(inside);
  if (!first) return null;
  const [x, z] = first;
  const historic = oldTownK(x, z);
  const seed = Math.imul(Math.round(x * 10), 65537) ^ Math.round(z * 10);
  let finish;
  if (surface === layers.asphalt) {
    if (!f.d || !(local.test(f.t) || arterial.test(f.t) || express.test(f.t))) return null;
    finish = asphaltAge(f, x, z, historic);
  } else {
    if (surface === layers.cobble)
      finish = historic > rnd(seed, 180) ? ROAD_FINISH.oldGranite : ROAD_FINISH.granite;
    else if (surface === layers.paving || surface === layers.pavers) finish = ROAD_FINISH.paving;
  }
  if (!finish) return null;
  return { finish, phase: rnd(seed, 182) * 377 };
}

// Store only the ranges of the actual deck quads while the sink grows.
// The worker already transports uv1 as two normalized uint16s. Keep uv
// (lane wear and weather), surf (layer) and the original colours intact.
export function streetQuad(sink, street, hw, frame, i) {
  const [x, z] = frame.q[i], [x1, z1] = frame.q[i + 1];
  if (!inPrague(x, z) || !inPrague(x1, z1)) return;
  (sink.pragueRoads ??= []).push(sink.mark() / 3 - 6,
    (street.phase + frame.along[i]) / 1024, (street.phase + frame.along[i + 1]) / 1024,
    (street.finish + Math.min(hw, 31.9) / 32) / 32);
}

export function streetCoordinates(sink) {
  const data = new Float32Array(sink.mark() / 3 * 2);
  const ranges = sink.pragueRoads;
  for (let i = 0; i < ranges.length; i += 4) {
    const offset = ranges[i] * 2, start = ranges[i + 1], end = ranges[i + 2], code = ranges[i + 3];
    // The upper half marks the opposite edge, including pedestrian ways
    // which have no lane UV. Decode in the vertex shader before blending.
    const right = code + .5;
    data.set([start, code, end, code, end, right, start, code, end, right, start, right], offset);
  }
  return data;
}

// A saw cut around an existing cover or gully. Follow the same graded
// chord as the lid, below the iron and the lane paint. No collision mesh.
export function utilityCut(sink, street, point, s, off, hw, yAt, grate) {
  if (street.finish < ROAD_FINISH.patched || street.finish > ROAD_FINISH.trench ||
      hw < 1.65 || !inPrague(point.x, point.z)) return;
  const roll = rnd(Math.round(100 * (street.phase + s)), 186);
  if (roll < (street.finish === ROAD_FINISH.trench ? .14 : .51)) return;
  const { x, z, dx, dz } = point;
  const half = grate ? .46 + .25 * roll : .64 + .31 * roll;
  const side = Math.sign(off);
  const centre = grate ? side * (hw - .42) : off;
  const w = grate ? .37 : .55 + .15 * roll;
  const quad = (l, r, lift, tone) => {
    const a = centre - r, b = centre + r;
    const y0 = yAt(s - l) + lift, y1 = yAt(s + l) + lift;
    sink.quad(x - dx*l + dz*a, y0, z - dz*l - dx*a, x + dx*l + dz*a, y1, z + dz*l - dx*a,
      x + dx*l + dz*b, y1, z + dz*l - dx*b, x - dx*l + dz*b, y0, z - dz*l - dx*b,
      tone, tone, tone * 1.02);
  };
  quad(half, w, .002, .028);
  quad(half - .035, w - .03, .004, .064 + .024 * roll);
}
