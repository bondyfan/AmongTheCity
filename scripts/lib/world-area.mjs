// The data importer and the streaming game share the same projection.
// Czech national coverage follows the country shape, including edge tiles.
import { inCzechGrid } from './czech-area.mjs';

// Coordinates: the origin is Pardubice hlavní nádraží and always will be. Every
// data file ever produced is in metres from that node, so moving it would
// invalidate the whole pipeline (and the ortho WMS registration in js/ortho.js,
// which duplicates these constants on purpose).

import { COUNTRIES } from '../../js/country-packs.js';
export const REGION = process.env.ATC_REGION || 'cz';
const FRAMES = {
  ...COUNTRIES,
  // Mahé and the islets of the Ste Anne marine park off Victoria; Silhouette,
  // 20 km to the north-west, is a skyline, not a place you drive to.
  mahe: { origin: { lat: -4.62, lon: 55.45 }, offset: { x: 0, z: -100000 },
    envelope: { latS: -4.82, latN: -4.53, lonW: 55.35, lonE: 55.57 } },
};
if (!Object.hasOwn(FRAMES, REGION)) throw new Error('ATC_REGION: no region ' + REGION);
const FRAME = FRAMES[REGION];
export const ORIGIN = FRAME.origin;
export const OFFSET = FRAME.offset;
export const M_PER_LAT = 111132.9 - 559.8 * Math.cos(2 * ORIGIN.lat * Math.PI / 180);
export const M_PER_LON = 111412.8 * Math.cos(ORIGIN.lat * Math.PI / 180)
  - 93.5 * Math.cos(3 * ORIGIN.lat * Math.PI / 180);
export const TILE = 4800;

export const xOf = (lon) => OFFSET.x + (lon - ORIGIN.lon) * M_PER_LON;
export const zOf = (lat) => OFFSET.z + (ORIGIN.lat - lat) * M_PER_LAT;   // south positive
export const lonOf = (x) => ORIGIN.lon + (x - OFFSET.x) / M_PER_LON;
export const latOf = (z) => ORIGIN.lat - (z - OFFSET.z) / M_PER_LAT;

// The envelope every node is tested against before it enters the index. Wider
// than the shapes below by a comfortable margin so a way that leaves the world
// and comes back still resolves all its nodes.
export const ENVELOPE = FRAME.envelope;

export function tileWanted(tx, tz) {
  if (REGION === 'cz') return inCzechGrid(tx, tz);
  if (FRAME.rows) {
    const row = FRAME.rows[tz];
    return !!row?.some(([west,east]) => tx>=west && tx<=east);
  }
  return (tx + 1) * TILE > xOf(ENVELOPE.lonW) && tx * TILE < xOf(ENVELOPE.lonE)
    && (tz + 1) * TILE > zOf(ENVELOPE.latN) && tz * TILE < zOf(ENVELOPE.latS);
}

// Every wanted tile, ordered by distance from the origin so a downloader or a
// builder that is interrupted has already done the tiles nearest the spawn.
let _wanted = null;
export function wantedTiles() {
  if (_wanted) return _wanted;
  const txMin = Math.floor(xOf(ENVELOPE.lonW) / TILE), txMax = Math.floor(xOf(ENVELOPE.lonE) / TILE);
  const tzMin = Math.floor(zOf(ENVELOPE.latN) / TILE), tzMax = Math.floor(zOf(ENVELOPE.latS) / TILE);
  const out = [];
  for (let tz = tzMin; tz <= tzMax; tz++)
    for (let tx = txMin; tx <= txMax; tx++) if (tileWanted(tx, tz)) out.push([tx, tz]);
  out.sort((a, b) => (a[0] ** 2 + a[1] ** 2) - (b[0] ** 2 + b[1] ** 2));
  _wanted = out;
  return out;
}

// ---- node retention -------------------------------------------------------
// Keep a border for geometry that starts outside a tile and continues in it.
// Test each OSM node against a bitmap once, independent of the polygon size.
const DILATE = 4;
let _mask = null;
function mask() {
  if (_mask) return _mask;
  const txMin = Math.floor(xOf(ENVELOPE.lonW) / TILE) - DILATE;
  const txMax = Math.floor(xOf(ENVELOPE.lonE) / TILE) + DILATE;
  const tzMin = Math.floor(zOf(ENVELOPE.latN) / TILE) - DILATE;
  const tzMax = Math.floor(zOf(ENVELOPE.latS) / TILE) + DILATE;
  const w = txMax - txMin + 1, h = tzMax - tzMin + 1;
  const g = new Uint8Array(w * h);
  for (let tz = tzMin; tz <= tzMax; tz++) {
    for (let tx = txMin; tx <= txMax; tx++) {
      if (!tileWanted(tx, tz)) continue;
      for (let dj = -DILATE; dj <= DILATE; dj++) {
        for (let di = -DILATE; di <= DILATE; di++) {
          const jj = tz - tzMin + dj, ii = tx - txMin + di;
          if (jj >= 0 && jj < h && ii >= 0 && ii < w) g[jj * w + ii] = 1;
        }
      }
    }
  }
  _mask = { g, txMin, tzMin, w, h };
  return _mask;
}

/** Is this node close enough to the world to be worth remembering? */
export function nodeWanted(lat, lon) {
  const m = mask();
  const i = Math.floor(xOf(lon) / TILE) - m.txMin;
  const j = Math.floor(zOf(lat) / TILE) - m.tzMin;
  if (i < 0 || i >= m.w || j < 0 || j >= m.h) return false;
  return m.g[j * m.w + i] === 1;
}

// The wanted tile nearest a point, for parking a feature whose own tile is
// outside the world (a river arriving from beyond the envelope). Deterministic:
// same feature, same tile, every run.
// Memoised for the same reason, and more urgently: this ran a full scan of the
// world PER FEATURE that fell outside it. With the envelope now 145 × 275 km
// that is 2 508 tiles × ~350 distance solves, ~880 000 operations, for every
// river and railway that reaches in from beyond the border — and there are
// hundreds of thousands of them. Measured on the Zlín rebuild: Prague, which
// lies entirely INSIDE the world and so never reached this function, split in
// 3.9 seconds; Královéhradecký, which does not, took 983.
const _nearMemo = new Map();
export function nearestWanted(x, z) {
  const tx = Math.floor(x / TILE), tz = Math.floor(z / TILE);
  if (tileWanted(tx, tz)) return [tx, tz];
  const k = tx + ',' + tz;
  const hit = _nearMemo.get(k);
  if (hit) return hit;
  let best = null, bestD = Infinity;
  for (const [wx, wz] of wantedTiles()) {
    const d = (wx - tx) ** 2 + (wz - tz) ** 2;
    if (d < bestD) { bestD = d; best = [wx, wz]; }
  }
  _nearMemo.set(k, best);
  return best;
}
