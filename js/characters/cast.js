// ---- cast.js: who is played by which modelled person ----------------------------
//
// Data and hashing, no three or clock. The catalogue is the
// manifest's list of avatars; this file answers "which of them is this citizen"
// so that every screen in a co-op room answers the same:
//
//   * a pedestrian is a pure function of its seed (the id two clients share)
//     and its archetype, which already decided its voice (js/people.js),
//     within a region;
//   * an officer or a medic is drawn from the uniforms, by seed;
//   * the campaign's named people are a fixed table;
//   * a player is whatever their appearance code says
//     (js/characters/appearance.js), or a hash of their uid until it arrives.
//
// A catalogue entry: { id, sex: 'm' | 'f', kind, age, tone, style, top, bottom }
//   kind   'adult' | 'child' | 'police' | 'medic' | ... (the avatar's job)
//   age    'young' | 'adult' | 'old'
//   tone   0..3, light to dark skin (the creator groups heads and bodies by it)
//   style  'casual' | 'smart' | 'sport' | 'work' (the creator's clothing styles)
//   hg     true for a loaded Human Generator model
//   build  'slim' | 'regular' | 'broad' | 'full'

import { ARCHETYPES } from '../people.js';
import { regionId } from '../regions.js';
import { streetOutfit } from './hg-outfits.js';

let CATALOG = [];
let NAMED = {};          // uid -> avatar id (the campaign's cast)
const POOLS = new Map();
const CIVILIANS = new Map();
const SEATED = new Map();
let hasHG = false;

export function setCatalog(list, named = {}) {
  CATALOG = Array.isArray(list) ? list.filter((a) => a && typeof a.id === 'string') : [];
  NAMED = named ?? {};
  POOLS.clear();
  CIVILIANS.clear();
  SEATED.clear();
  hasHG = CATALOG.some(a => a.hg);
  if (hasHG) balanceStreetPalette();
}
export const catalog = () => CATALOG;
export const entry = (id) => CATALOG.find((a) => a.id === id) ?? null;

// murmur-style finaliser over two ints: the low bits are what `% n` reads
export function mix32(a, b = 0) {
  let h = (a ^ Math.imul((b + 0x9e3779b9) | 0, 0x85ebca6b)) >>> 0;
  h ^= h >>> 16; h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}
export function strHash(s) {
  let h = 0x811c9dc5;
  const str = String(s ?? '');
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return mix32(h, str.length);
}

// which archetype walks as which age (js/people.js keys, and the campaign's 'man' / 'woman')
const ARCH = {
  m30: ['m', 'adult'], f30: ['f', 'adult'], m60: ['m', 'old'], f60: ['f', 'old'], m90: ['m', 'old'],
  man: ['m', 'adult'], woman: ['f', 'adult'],
};
export const sexOf = (archKey) => (ARCH[archKey] ?? ARCH.m30)[0];

/** Prefer a matching age before relaxing the age constraint. Civilians
 * never borrow a uniform or a child if no adult loaded. */
function matching(sex, kind, age) {
  const key = sex + '|' + kind + '|' + (age ?? '');
  let p = POOLS.get(key);
  if (p) return p;
  const of = (f) => CATALOG.filter(f).map((a) => a.id);
  p = of((a) => a.sex === sex && a.kind === kind && (age == null || a.age === age || (age === 'adult' && a.age === 'young')));
  if (!p.length && age != null) p = of((a) => a.sex === sex && a.kind === kind);
  // a uniform matters more than the sex of who wears it
  if (!p.length && kind !== 'adult') {
    p = of((a) => a.kind === kind);
    if (!p.length) p = of((a) => a.sex === sex && a.kind === 'adult');
  }
  POOLS.set(key, p);
  return p;
}

// Other regions can draw from all available civilian palettes.
export function pool(sex, kind = 'adult', age = null) {
  return kind === 'adult' ? civilianPool(sex, age).all : matching(sex, kind, age);
}

const SALT_BODY = 0x5b0d1e;
const SALT_PALETTE = 0x915c38;
// Art direction for anonymous Czech crowds, light to dark texture slots.
const CZ_WEIGHTS = [.80, .15, .045, .005];

function preferHG(ids) {
  const hg = ids.filter(id => entry(id).hg === true);
  return hg.length ? hg.sort() : ids;
}

function civilianPool(sex, age) {
  const key = sex + '|' + age;
  let group = CIVILIANS.get(key);
  if (group) return group;
  const ids = matching(sex, 'adult', age);
  const all = preferHG(ids);
  const swatches = CZ_WEIGHTS.map((_, tone) => all.filter(id => entry(id).tone === tone));
  // If only the rarest swatch downloaded, keep the matching legacy models
  // available for the others. Never borrow a uniform or change the age.
  if (all.length && swatches[3].length === all.length) {
    for (let i = 0; i < 3; i++) swatches[i] = ids.filter(id => entry(id).tone === i);
  }
  const first = swatches.findIndex(ids => ids.length);
  group = { all, swatches, first, weights: [...CZ_WEIGHTS], remaining: 1 };
  CIVILIANS.set(key, group);
  return group;
}

// A swatch may exist only in some of the age groups. Reserve the rarer
// choices first, sharing their street-wide weight across eligible actors.
// The lightest available swatch absorbs the remainder in each group.
function balanceStreetPalette() {
  const groups = new Map();
  for (const { key, w } of ARCHETYPES) {
    const g = civilianPool(...(ARCH[key] ?? ARCH.m30));
    if (g.first >= 0) groups.set(g, (groups.get(g) ?? 0) + w);
  }
  const total = [...groups.values()].reduce((a, b) => a + b, 0);
  for (let i = CZ_WEIGHTS.length - 1; i > 0; --i) {
    let target = CZ_WEIGHTS[i] * total, available = 0;
    for (const [g, mass] of groups) {
      if (g.first === i) target -= mass * g.remaining;
      else if (g.swatches[i].length) available += mass * g.remaining;
    }
    if (!available) continue;
    const share = Math.max(0, Math.min(1, target / available));
    for (const g of groups.keys()) {
      if (g.first >= i || !g.swatches[i].length) continue;
      g.weights[i] = g.remaining * share;
      g.remaining -= g.weights[i];
    }
  }
}

// Venues space identical outfits apart within these same choices. The list
// is cached and shared, so the caller may pick from it but must not reorder it.
export function civilianOptions(seed, sex, age = 'adult', region = regionId()) {
  const { all, swatches, first, weights } = civilianPool(sex, age);
  if (region !== 'cz' || first < 0 || !hasHG) return all;
  let roll = mix32(seed, SALT_PALETTE) / 4294967296;
  for (let i = swatches.length - 1; i > first; --i) {
    if (!swatches[i].length) continue;
    if (roll < weights[i]) return swatches[i];
    roll -= weights[i];
  }
  return swatches[first];
}

/** A pedestrian: the same seed and archetype give the same person on every screen. */
export function avatarForSeed(seed, archKey = 'm30', region = regionId(), avoid = null) {
  const [sex, age] = ARCH[archKey] ?? ARCH.m30;
  const p = civilianOptions(seed, sex, age, region);
  if (!p.length) return null;
  const first = mix32(seed >>> 0, SALT_BODY) % p.length;
  if (avoid?.length && hasHG) {
    let spare = null;
    for (let k = 0; k < p.length; k++) {
      const id = p[(first + k) % p.length];
      if (avoid.includes(id)) continue;
      // Prefer a different silhouette within the existing voice/age palette.
      // If every cut is present, a fresh face still beats a duplicate.
      const outfit = streetOutfit(id);
      if (!outfit || !avoid.some(other => {
        const worn = streetOutfit(other);
        return worn && (worn.source === outfit.source || worn.top === outfit.top);
      })) return id;
      spare ??= id;
    }
    if (spare) return spare;
    // A very small swatch can run out in a group of three. Stay within
    // the voice's age group and never take a uniform or a scripted actor.
    const other = civilianPool(sex, age).all.find(id => !avoid.includes(id));
    if (other) return other;
  }
  return p[first];
}

/** A handful of shared seat portraits. Vary clothes and silhouettes before
 * repeating an outfit. Keep each row unique until the pool runs out. */
export function seatedCivilians(sex, age = 'adult', region = regionId()) {
  const key = sex + '|' + age + '|' + region;
  if (SEATED.has(key)) return SEATED.get(key);
  const ids = [], styles = new Set(), builds = new Set(), ages = new Set();
  const base = strHash('seat/' + sex);
  const { all, swatches } = civilianPool(sex, age);
  const unused = id => !ids.includes(id);
  for (let slot = 0; slot < all.length; ++slot) {
    let best = -1, chosen;
    let options = civilianOptions(base + slot, sex, age, region);
    if (!options.some(unused)) options = swatches.find(list => list.some(unused)) ?? all;
    for (const id of options) {
      if (ids.includes(id)) continue;
      const a = entry(id);
      const score = Number(!styles.has(a.style)) + Number(!builds.has(a.build))
        + Number(age == null && !ages.has(a.age)) + strHash(id) / 4294967296;
      if (score > best) { best = score; chosen = a; }
    }
    if (!chosen) continue;
    ids.push(chosen.id);
    styles.add(chosen.style);
    builds.add(chosen.build);
    ages.add(chosen.age);
  }
  SEATED.set(key, ids);
  return ids;
}

export function avatarForDriver(n) {
  const ids = seatedCivilians(n & 1 ? 'f' : 'm');
  return ids.length ? ids[(n >>> 1) % ids.length] : null;
}

/** Uniforms and other dedicated roles use their own pool. */
export function avatarForRole(role, seed, sex = 'm') {
  const p = pool(sex, role);
  return p.length ? p[mix32(seed >>> 0, SALT_BODY + 1) % p.length] : null;
}

// Scripted roles must survive a partial catalogue download. In particular a
// Player used as an NPC must never inherit the creator's random default.
const storyRoles = new Map([
  ['welcome-kuba', ['m06','m','adult']],
  ['welcome-tereza', ['f08','f','adult']],
  ['vasek', ['m07','m','adult']],
  ['jarda', ['m16','m','adult']],
  ['kupec', ['bm02','m','adult']],
  ['kolin-dcera', ['cf01','f','child']],
  ['kolin-pruvodci', ['pi01','m','conductor']],
  ['welcome-patrol-1', ['pm03','m','police']],
  ['welcome-patrol-2', ['pm06','m','police']],
]);

export function avatarForName(uid) {
  const role = storyRoles.get(uid);
  if (!role) return uid != null && entry(NAMED[uid]) ? NAMED[uid] : null;
  const [preferred,sex,kind] = role;
  const fits = a => a?.sex === sex && a.kind === kind;
  if (fits(entry(NAMED[uid]))) return NAMED[uid];
  if (fits(entry(preferred))) return preferred;
  return CATALOG.find(fits)?.id ?? null;
}

/** A player nobody has an appearance code for yet: an adult, by their uid. */
export function avatarForUid(uid, sex = null) {
  const h = strHash(uid);
  const p = matching(sex ?? (h & 1 ? 'f' : 'm'), 'adult', 'adult');
  return p.length ? p[(h >>> 1) % p.length] : null;
}

/**
 * What makeCitizen's `look` is played by: { body, head } avatar ids (head is
 * null when the body's own head is worn), or null when the catalogue has
 * nobody. `code` is the decoded appearance of a player, when known.
 *   seed   an integer the caller hashed from the citizen's identity
 */
export function castFor(look = {}, seed = 0, code = null) {
  if (!CATALOG.length) return null;
  if (storyRoles.has(look.uid)) {
    const body = avatarForName(look.uid);
    return body ? { body, head:null } : null;
  }
  if (look.avatar && entry(look.avatar)) return { body: look.avatar, head: null };
  const sex = sexOf(look.archetype);
  if (look.role && look.role !== 'adult' &&
      (look.role === 'police' || look.role === 'medic' || CATALOG.some(a => a.kind === look.role))) {
    const id = avatarForRole(look.role, seed, sex);
    return id ? { body: id, head: null } : null;
  }
  if (look.uid != null) {
    const named = avatarForName(look.uid);
    if (named) return { body: named, head: null };
    if (code && entry(code.body)) return { body: code.body, head: code.head && code.head !== code.body && entry(code.head) ? code.head : null };
    // Scripted extras use a stable uid as their seed, including older riders.
    const id = look.archetype ? avatarForSeed(strHash(look.uid), look.archetype) : avatarForUid(look.uid);
    return id ? { body: id, head: null } : null;
  }
  const id = avatarForSeed(seed, look.archetype, undefined, look.avoid);
  return id ? { body: id, head: null } : null;
}
