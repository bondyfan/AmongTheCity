// ---- appearance.js: a player's look as one short code ---------------------------
//
// The original style stays byte-for-byte v1. A custom haircut adds a
// fourth field in v2. Version 3 binds one HG identity to its face values.
// Version 4 stores a named player preset. Version 5 also adjusts the body.
// In v6 a cut letter replaces the first separator so even the longest
// HG identity with all 54 edits fits the existing 39-character packet.
//
// Pure: no three, no DOM beyond a guarded localStorage. A code is only ever
// trusted as far as the catalogue confirms it: an id this build does not have
// falls back to something it does, on every screen the same way.

import { catalog, entry, pool, strHash } from './cast.js';
import { decodeFaceLook, packFace, packBody, zeroFaceCode, FRANK_BODY } from './face-code.js';
import { packMeasures, unpackMeasures } from './measurements.js';

export const LOOK_VERSION = '2';
export const LOOK_KEY = 'atc-look';
export const FREE_LOOK_KEY = 'atc-look-free';
let slot = LOOK_KEY;
// Keep the confirmed choice usable for this game when storage is blocked.
let sessionLook;
export const cuts = Object.freeze({ crop: 'Krátká ofina', wave: 'Vlna na stranu', crest: 'Vysoké číro',
  quiff: 'Pompadour', bob: 'Mikádo' });
const cutLetter = {crop:'C', wave:'W', crest:'H', quiff:'Q', bob:'B'};
const styledHG = /^6([CWHQB])([a-z]{1,9}|F)(?:-([A-Za-z0-9_-]{25}(?:[A-Za-z0-9_-]{2})?))?$/;
const SHAPE = /^([12])-([a-z0-9_]{1,12})-([a-z0-9_]{1,12})(?:-([a-z]{1,8}))?$/;

/** { head, body } to a code. */
export function encodeLook(look) {
  const body = String(look?.body ?? ''), head = String(look?.head ?? body);
  const cut = look?.cut;
  if (cut != null && (typeof cut !== 'string' || !Object.hasOwn(cuts, cut))) return '';
  if (look?.preset != null || look?.face != null || look?.size != null || look?.proportions != null || (cut && body.startsWith('hg_'))) {
    if (head !== body || !/^hg_[a-z]{1,9}$/.test(body)) return '';
    if (look.preset != null && (look.preset !== 'frank' || body !== FRANK_BODY)) return '';
    const payload = look.face == null ? '' : packFace(look.face);
    const shape = look.proportions == null ? '' : packBody(look.proportions);
    if (payload == null || shape == null) return '';
    if (look.size != null) {
      if (shape) return '';
      const packed = packMeasures(look.face ?? Array(50).fill(0),look.size);
      return packed ? '7'+(cutLetter[cut] || '-')+(look.preset ? 'F' : body.slice(3))+packed : '';
    }
    if (cut) {
      const edits = shape ? (payload || zeroFaceCode)+shape : payload;
      return '6'+cutLetter[cut]+(look.preset ? 'F' : body.slice(3))+(edits ? '-'+edits : '');
    }
    if (shape) return '5-'+(look.preset ? 'F' : body.slice(3))+'-'+(payload || zeroFaceCode)+shape;
    if (look.preset) return payload ? '4-frank-'+payload : '4-frank';
    if (payload) return '3-'+body.slice(3)+'-'+payload;
  }
  const code = cut ? `${LOOK_VERSION}-${head}-${body}-${cut}` : `1-${head}-${body}`;
  return decodeLook(code) ? code : '';
}

/** A code to { head, body }, or null when it is not one. Nothing is checked against the catalogue. */
export function decodeLook(code) {
  if (typeof code !== 'string' || code.length >= 40) return null;
  if (/^[345]-/.test(code)) return decodeFaceLook(code);
  if (code[0] === '7') {
    const m=/^7([-CWHQB])([a-z]{1,9}|F)([A-Za-z0-9_-]{28})$/.exec(code);
    const data=m && unpackMeasures(m[3]);
    if (!data) return null;
    const body=m[2]==='F' ? FRANK_BODY : 'hg_'+m[2];
    const cut=Object.keys(cutLetter).find(k=>cutLetter[k]===m[1]);
    return {head:body,body,...data,...(cut && {cut}),...(m[2]==='F' && {preset:'frank'})};
  }
  if (code[0] === '6') {
    const match = styledHG.exec(code);
    if (!match) return null;
    const [, letter, id, edits] = match;
    const cut = Object.keys(cutLetter).find(k => cutLetter[k] === letter);
    const base = edits?.length === 27 ? decodeFaceLook('5-'+id+'-'+edits)
      : id === 'F' ? decodeFaceLook(edits ? '4-frank-'+edits : '4-frank')
      : edits ? decodeFaceLook('3-'+id+'-'+edits) : {head:'hg_'+id,body:'hg_'+id};
    return base && {...base,cut};
  }
  const m = SHAPE.exec(code);
  if (!m) return null;
  const [, version, head, body, cut] = m;
  if (version === '1') return cut ? null : { head, body };
  return cut && Object.hasOwn(cuts, cut) ? { head, body, cut } : null;
}

// An authenticated room supplies the original face and body on every packet.
// Only an explicitly supported cosmetic may change on a live connection.
export function withCut(code, cut) {
  const clean = sanitizeLook(code);
  const d = decodeLook(clean);
  if (!d || (cut !== '' && (typeof cut !== 'string' || !Object.hasOwn(cuts, cut)))) return clean;
  return encodeLook({ ...d, cut: cut || null });
}

// Saves and network packets can arrive before the catalogue. The HG namespace
// always denotes a complete model, even if its download failed on this client.
const fixedIdentity = id => id.startsWith('hg_') || entry(id)?.hg === true;
export function sanitizeLook(code) {
  const d = decodeLook(code);
  if (!d) return '';
  if (d.face || code[0] === '6') return code;
  return fixedIdentity(d.body) || fixedIdentity(d.head) ? encodeLook({body:d.body}) : code;
}

const fits = (h, b) => h.head !== false && h.sex === b.sex && (h.tone ?? 0) === (b.tone ?? 0)
  && (h.id === b.id || (h.headSwap !== false && b.headSwap !== false))
  && (h.family ?? '') === (b.family ?? '');
function wearable(a) {
  if (!a || !/^[a-z0-9_]{1,12}$/.test(a.id) || !['m','f'].includes(a.sex)) return false;
  if (a.hg || a.id.startsWith('hg_')) {
    return a.hg === true && a.creator === true && a.kind === 'adult' && a.head !== false;
  }
  return (a.kind === 'adult' || a.creator === true) && a.creator !== false;
}

// Partial downloads must not cause a replacement identity to be autosaved.
export function missingModel(code) {
  const d = decodeLook(sanitizeLook(code));
  return !!d && (!entry(d.body) || !entry(d.head) || (fixedIdentity(d.body) && !wearable(entry(d.body))));
}

/**
 * A code this catalogue can actually show, or null. A head that does not fit
 * its body (another sex, another tone, gone from the build) becomes the body's own.
 */
export function validLook(code) {
  const d = decodeLook(sanitizeLook(code));
  if (!d) return null;
  const b = entry(d.body);
  if (!wearable(b)) return null;
  if ((d.size?.bust || d.size?.seat) && b.sex!=='f') return null;
  if (b.hg) return encodeLook(d);
  const h = entry(d.head);
  return encodeLook({ body: b.id, head: wearable(h) && fits(h, b) ? h.id : b.id, cut: d.cut });
}

// Rendering a peer or an unavailable save can still need the old catalogue.
// This fallback must never feed a new character draft.
export function defaultLook(uid) {
  const { identities } = creatorOptions();
  const all = identities.length ? identities : catalog().filter(wearable);
  if (!all.length) return '';
  const b = all[strHash(uid) % all.length];
  return encodeLook({ body: b.id, head: b.id });
}

// An empty result means the editor must offer a retry.
export function newPlayerLook(uid) {
  const { identities } = creatorOptions();
  const men = identities.filter(a => a.sex === 'm');
  const list = men.length ? men : identities;
  return list.length ? encodeLook({body:list[strHash(uid)%list.length].id}) : '';
}

const STYLE_NAMES = { casual: 'Ležérní', smart: 'Elegantní', sport: 'Sportovní', work: 'Pracovní', party: 'Večerní' };
export const styleName = (s) => STYLE_NAMES[s] ?? s;

// Existing saves and network packets still use validLook. Only complete,
// approved HG identities may be offered, imported or confirmed in a creator.
const selectable = a => a?.hg === true && wearable(a);
export function creatorOptions() {
  return {identities:catalog().filter(selectable)};
}

export function creatorLook(code) {
  const d = decodeLook(code);
  return d && selectable(entry(d.body)) && d.head === d.body && validLook(code) === code ? code : null;
}

/** Where a code sits in the creator: { sex, tone, style, head, body } (entries), or null. */
export function describeLook(code) {
  const v = validLook(code), d = v && decodeLook(v);
  if (!d) return null;
  const body = entry(d.body), head = entry(d.head);
  return { sex: body.sex, tone: body.tone ?? 0, style: body.style ?? 'casual', head, body,
    ...(d.cut && {cut:d.cut}), ...(d.face && {face:d.face}), ...(d.preset && {preset:d.preset}),
    ...(d.proportions && {proportions:d.proportions}), ...(d.size && {size:d.size}) };
}

// ---- who has chosen what -------------------------------------------------------
// base uid -> code. The local player's entry is written by the creator; a
// peer's arrives in their state packet (js/netcity.js). Readers get '' for a
// stranger and fall back to defaultLook().
const LOOKS = new Map();
const subs = new Set();
export function setLookFor(uid, code) {
  const c = sanitizeLook(code), id = String(uid ?? '');
  if (!id || (LOOKS.get(id) ?? '') === c) return false;
  if (c) LOOKS.set(id, c); else LOOKS.delete(id);
  if (LOOKS.size > 512) LOOKS.delete(LOOKS.keys().next().value);
  for (const f of subs) { try { f(id, c); } catch { /* a listener must not break the caller */ } }
  return true;
}
export const lookCodeFor = (uid) => LOOKS.get(String(uid ?? '')) ?? '';
/** fn(uid, code) whenever somebody's look changes. Returns the unsubscribe. */
export function onLookChange(fn) { subs.add(fn); return () => subs.delete(fn); }
/** The decoded, catalogue-checked look of a uid: their choice, or the default for strangers. */
export function lookOf(uid) {
  return decodeLook(validLook(lookCodeFor(uid)) ?? defaultLook(uid));
}

// A pre-split free game can recover its own save or inherit the old v1
// creator choice. Never copy a new campaign haircut into a different slot.
export function selectLookSlot(free, saved, scoped = key => key) {
  slot = scoped(free ? FREE_LOOK_KEY : LOOK_KEY);
  if (saved && slot !== (free ? FREE_LOOK_KEY : LOOK_KEY)) return saveMyLook(saved);
  if (loadMyLook()) return;
  const legacy = free && loadMyLook(scoped(LOOK_KEY));
  if (saved) saveMyLook(saved);
  else if (legacy && legacy.startsWith('1-')) saveMyLook(legacy);
}
export function loadMyLook(key = slot) {
  if (sessionLook?.key === key) return sessionLook.code;
  try { return sanitizeLook(globalThis.localStorage?.getItem(key) ?? ''); } catch { return ''; }
}
export function saveMyLook(code, key = slot) {
  const c = sanitizeLook(code);
  if (sessionLook?.key === key) sessionLook = null;
  try { if (c) globalThis.localStorage.setItem(key, c); else globalThis.localStorage.removeItem(key); }
  catch { sessionLook = {key, code:c}; }
  return c;
}

export { pool };
