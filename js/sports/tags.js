// Codes are also used by scripts/survey-sports.mjs. Append only.
// The old "pitch" layer also holds stadium perimeters and play areas.
const types = [
  'unknown',
  'stadium',
  'playground',
  'pitch',
  'soccer',
  'tennis',
  'basketball',
  'volleyball',
  'beachvolleyball',
  'handball',
  'multi',
  'athletics',
  'hockey',
  'table_tennis',
  'badminton',
  'beach_soccer',
  'futsal',
  'boules',
  'field_hockey',
  'indoor',
];
const surfaces = [
  '',
  'grass',
  'artificial_turf',
  'sand',
  'clay',
  'rubber',
  'asphalt',
  'concrete',
  'dirt',
  'gravel',
  'paving',
  'woodchips',
  'wood',
  'tartan',
  'acrylic',
  'cobble',
];
const aliases = {
  rubbercrumb: 'rubber',
  rubber_crumb: 'rubber',
  plastic: 'rubber',
  synthetic: 'rubber',
  tartan: 'tartan',
  sand: 'sand',
  artificial_grass: 'artificial_turf',
  paving_stones: 'paving',
  fine_gravel: 'gravel',
  ground: 'dirt',
  earth: 'dirt',
  compacted: 'gravel',
  paved: 'paving',
};
export function sportTags(t) {
  const sp = (t.sport || '').split(';').map((s) => s.trim());
  const kind =
    t.leisure === 'stadium'
      ? 'stadium'
      : t.indoor === 'yes' || (t.building && t.building !== 'no') || +t.level > 0 || t.location === 'roof'
        ? 'indoor'
        : t.leisure === 'playground'
          ? 'playground'
          : sp.length > 1
            ? 'multi'
            : types.includes(sp[0]) && types.indexOf(sp[0]) >= 4
              ? sp[0]
              : 'pitch';
  const surface = aliases[t.surface] || t.surface;
  return { game: kind, finish: surfaces.includes(surface) ? surface : '' };
}

const alphabet = '0123456789abcdefghijklmnopqrstuvwxyz';
export function tagCode(tags) {
  return alphabet[tags ? types.indexOf(tags.game) : 0] + alphabet[tags ? surfaces.indexOf(tags.finish) : 0];
}

// Reject the entire tile on a geometry/order mismatch after a map refresh.
export function pitchStamp(pitches) {
  let n = 1;
  for (const f of pitches)
    for (const ring of [f.o, ...(f.i || [])]) {
      n = Math.imul(n, 31) + ring.length;
      for (const [x, z] of ring) {
        n = Math.imul(n, 31) + Math.round(x * 10);
        n = Math.imul(n, 31) + Math.round(z * 10);
      }
    }
  return (n >>> 0).toString(36);
}

export function restoreSports(tile, survey) {
  if (!Array.isArray(survey) || !Array.isArray(tile.green)) return;
  const [stamp, codes, points] = survey;
  const pitches = tile.green.filter((f) => f.t === 'pitch');
  if (typeof codes !== 'string' || codes.length !== 2 * pitches.length || pitchStamp(pitches) !== stamp) return;
  for (let i = 0; i < pitches.length; i++) {
    const f = pitches[i];
    if (f.game) continue;
    f.game = types[alphabet.indexOf(codes[2 * i])];
    f.finish = surfaces[alphabet.indexOf(codes[2 * i + 1])];
  }
  // These points have no surveyed boundary. Reserve only the footprint of a
  // small spring rider. The existing surface and every map id stay intact.
  if (Array.isArray(points) && points.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)))
    tile.playPoints = points.map(([x, z]) => ({
      t: 'pitch',
      game: 'playground',
      point: true,
      o: [
        [x - 1.1, z - 1.1],
        [x + 1.1, z - 1.1],
        [x + 1.1, z + 1.1],
        [x - 1.1, z + 1.1],
      ],
    }));
}
