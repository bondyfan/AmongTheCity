// Tile-local architecture survey. No global scene state, neighbours arriving
// later or network requests. The temporary survey is discarded before the
// tile is published. Only one small integer per eligible building survives.
import { region } from './regions.js';
import { praguePlace } from './praguezone.js';

export const OLD = 1, ESTATE = 2, VILLAGE = 3, SUBURB = 4, WORKS = 5, CITY = 6;
export const DISTRICTS = ['default', 'centre', 'estate', 'village', 'suburb', 'works', 'city'];
export const district = f => f._cz & 7;
export const shoppingStreet = f => !!(f._cz & 8);
export const styleSeed = f => f._cz ? f._cz >>> 4 : f._id;

const skip = /^(roof|canopy|carport|shed|garage|garages|greenhouse|hut|service|bridge|ruins|construction|church|chapel|cathedral|tower|train_station)$/;
const industry = /^(warehouse|industrial|factory|manufacture|hangar|farm_auxiliary|barn)$/;
const trade = /^(retail|commercial|kiosk|hotel|supermarket)$/;
const housing = /^(apartments|residential|panel|dormitory|flats|yes)$/;
const detached = /^(house|detached|semidetached_house|bungalow|residential|yes|terrace)$/;
const business = /^(school|library|kindergarten|hospital|clinic|parking|place_of_worship|university|college)$/;
const isTrade = b => trade.test(b.t) || (b.u && !business.test(b.u));
const key = (x, z) => Math.floor(x / 64) * 65536 + Math.floor(z / 64);
const levels = b => b.lv ?? Math.max(1, Math.round((b.h ?? 6) / 3.1));
const pitched = b => !!b.r && b.r !== 'flat';

function zone(map, k) {
  let s = map.get(k);
  if (!s) {
    s = { n: 0, high: 0, low: 0, row: 0, upper: 0, shop: 0, modern: 0, factory: 0, walk: 0 };
    map.set(k, s);
  }
  return s;
}

// A neighbourhood overlaps its neighbours. Count evidence once per 64 m
// square, rather than doing a radius search from every house in a city.
function survey(map, k) {
  let n = 0, high = 0, low = 0, row = 0, upper = 0, shop = 0, modern = 0, factory = 0;
  for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) {
    const cell = map.get(k + x * 65536 + z);
    if (!cell) continue;
    const w = x || z ? 1 : 2;
    n += cell.n * w; high += cell.high * w; low += cell.low * w;
    row += cell.row * w; upper += cell.upper * w; shop += cell.shop * w; modern += cell.modern * w;
    factory += cell.factory * w;
  }
  const main = map.get(k);
  const shops = (main.walk && shop >= 3) || (shop >= 6 && shop * 6 >= n);
  const old = row >= 3 && (row * 3 >= n || shops) && (shops || upper >= 4 || (upper >= 2 && shop >= 2));
  const estate = high >= 3 && high * 4 >= n;
  const suburb = low >= 3 && modern * 3 >= low && row * 4 < n;
  return { old, estate, suburb, shops, works: factory >= 2 && factory * 3 >= n };
}

// The bounding box is invariant under winding, starting vertex, tile order
// and edge subdivision. Salt only affects decoration, never the multiplayer ID.
function footprint(b) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const p of b.o) {
    x0 = Math.min(x0, p[0]); z0 = Math.min(z0, p[1]);
    x1 = Math.max(x1, p[0]); z1 = Math.max(z1, p[1]);
  }
  if ((x1-x0)*(z1-z0) < 38) return null;
  let hash = Math.imul(Math.round(x0*10), 73856093) ^ Math.imul(Math.round(z0*10), 19349663)
    ^ Math.imul(Math.round(x1*10), 83492791) ^ Math.imul(Math.round(z1*10), 2654435761);
  hash = Math.imul(hash ^ (hash >>> 16), 0x7feb352d);
  return { k: key((x0+x1)/2, (z0+z1)/2), seed: ((hash ^ (hash >>> 15)) & 0x1ffffff) + 1 };
}

export function* stampDistricts(buildings, roads = []) {
  if (!region().czech || !buildings.length) return;
  const cells = new Map(), areas = new Map(), slabs = new Map();
  const keys = new Int32Array(buildings.length), seeds = new Int32Array(buildings.length);
  for (let i = 0; i < buildings.length; i++) {
    if (i && !(i % 512)) yield;
    const b = buildings[i];
    if (!b.o || b.o.length < 3 || b.sealed || b.y > 0.5 || skip.test(b.t)) continue;
    const p = footprint(b);
    if (!p) continue;
    const s = zone(cells, p.k);
    keys[i] = p.k; seeds[i] = p.seed;
    if (b._slab) slabs.set(b._slab, Math.min(slabs.get(b._slab) ?? Infinity, p.seed));
    s.n++;
    const lv = levels(b);
    if (industry.test(b.t)) { s.factory++; continue; }
    if (lv >= 5 && !pitched(b) && housing.test(b.t)) s.high++;
    if (isTrade(b)) s.shop++;
    if (b._pw && pitched(b) && lv <= 6) {
      s.row++;
      if (lv >= 3) s.upper++;
    }
    if (lv <= 2 && detached.test(b.t)) {
      s.low++;
      if (b.r === 'flat' || b.r === 'hipped' || b.r === 'pyramidal' || b.r === 'skillion') s.modern++;
    }
  }
  yield;
  for (let i = 0; i < roads.length; i++) {
    if (i && !(i % 768)) yield;
    const r = roads[i];
    if (!(r.t === 'pedestrian' || r.t === 'living_street') || !r.p) continue;
    for (let j = 1; j < r.p.length; j++) {
      const [x,z] = r.p[j-1], dx = r.p[j][0]-x, dz = r.p[j][1]-z;
      const n = Math.min(256, Math.max(1, Math.ceil(Math.hypot(dx,dz)/24)));
      for (let a = 0; a <= n; a++) {
        const s = cells.get(key(x+dx*a/n,z+dz*a/n));
        if (s) s.walk = 1;
      }
    }
  }
  yield;
  for (let i = 0; i < buildings.length; i++) {
    if (i && !(i % 512)) yield;
    if (!seeds[i]) continue;
    const b = buildings[i], k = keys[i], lv = levels(b);
    let s = areas.get(k);
    if (!s) areas.set(k, s = survey(cells, k));
    const low = lv <= 2 && detached.test(b.t);
    let style = CITY;
    if (industry.test(b.t) || (s.works && b.t === 'yes' && !b.u && !pitched(b))) style = WORKS;
    else if (housing.test(b.t) && !pitched(b) && (s.estate || !s.shops) && (lv >= 6 || (s.estate && lv >= 4))) style = ESTATE;
    else if ((s.old || b._sq) && lv <= 6 && (pitched(b) || (b._pw && !b.r))) style = OLD;
    else if (low && !isTrade(b)) style = s.suburb ? SUBURB : VILLAGE;
    const shop = (s.shops || b._sq) && (isTrade(b) || (style === OLD && b._pw && lv >= 2));
    const seed = slabs.get(b._slab) ?? seeds[i];
    b._cz = (seed << 4) | (shop ? 8 : 0) | style;
  }
}

// Neutral limewash and earth pigments for older streets. Accent colours on
// refurbished slabs and graphite trim on detached new homes are kept apart.
const lime = [0xe8ddc6,0xc3b7a3,0xe2c893,0xd1c1ad,0xd9b39a,0xece3d6,0xc2c5b7,0xd4c19e,0xd1d2c8,0xe8d6b7];
const rural = [0xebe5d7,0xe5d6b5,0xc9c3aa,0xf1eddf,0xe4c7a6,0xd7d3c9,0xc6cebd,0xeee3cc];
const modern = [0xf3f1ea,0xe9e6dd,0xd4d3ce,0xccc6bc,0xe4e1d8];
const slab = [0xdad7cd,0xc4d2d3,0xdbd6b8,0xe7d2b3,0xbecac6,0xe0ded6,0xc2ced7,0xddc0a9];
const metal = [0xa1a5a4,0xb4bbb9,0x8e989e,0x73818b,0xc8cac4];

// Pigment is carried by the wall itself, including on a bare gable or
// a distant mesh. Repeated light shades weight the mix towards limewash.
const cottage = [0xf8f5e9,0xf2da9b,0xd7d1bd,0xadc6a0,0xf7eed4,0xe7ae83,0xdfc173,0xb2cbd4,
  0xe7e8da,0xc7b392,0xf6e9bb,0xb6c4a4,0xd48e74,0xe3bcaa,0xd5d4cb,0xfaf8f1];
const family = [0xeeeae0,0xd8a38e,0xd0cec5,0xf2c66e,0xe8c5a5,0xcbdbad,0xf9f6ec,0xb7b2a7,
  0x96bfaf,0xe8dfc9,0xabc8df,0xe9976d,0xc6ceca,0xe8dc8f,0xbec9a3,0xf3efe5];
const contemporary = [0xf9f8f2,0xece7da,0xb7c3c6,0xe8ebeb,0xb3c3a9,0xd8d5cf,0xf6f2e7,
  0xd79c77,0x9ca5aa,0xf0f0ee,0xe4c490,0xc7bcaa];

export function housePalette(f) {
  const zone = district(f);
  if ((zone !== VILLAGE && zone !== SUBURB && zone !== CITY) ||
      f.n || f.u || f.c || (f.bm && f.bm !== 1) || f._sq || f.sealed || praguePlace(f)) return null;
  if (zone === SUBURB || f.r === 'flat' || f.r === 'skillion') return contemporary;
  return zone === VILLAGE && levels(f) === 1 ? cottage : family;
}

// Shared by the gable and all structural panels. A fresh coat has finer
// aggregate and less exposed mortar. Older village houses vary the most.
export function houseWear(f) {
  const palette = housePalette(f);
  if (!palette) return 1;
  const age = (styleSeed(f) & 255) / 255;
  return palette === contemporary ? .24 + .22 * age
    : palette === cottage ? .48 + .52 * age : .32 + .58 * age;
}

export function districtPalette(f, typ) {
  switch (district(f)) {
    case OLD: return ['tenement','civic','shop','house','block','pavilion'].includes(typ) ? lime : null;
    case ESTATE: return typ === 'panel' ? slab : null;
    case VILLAGE: return typ === 'house' ? rural : null;
    case SUBURB: return typ === 'house' ? modern : null;
    case WORKS: return typ === 'hall' ? metal : null;
    default: return null;
  }
}
