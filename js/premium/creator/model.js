import { creatorLook, creatorOptions, decodeLook, encodeLook, validLook, withCut } from '../../characters/appearance.js';
import { entry, strHash } from '../../characters/cast.js';

// Stable even when only part of the bank downloaded. A failed portrait must
// never unlock a different identity or change the meaning of an old save.
export const FREE_PRESETS = Object.freeze([
  'hg_owen', 'hg_rudolf', 'hg_petr', 'hg_filip',
  'hg_ben', 'hg_zdenek', 'hg_eduard', 'hg_adam',
]);
export const WOMEN_PRESETS = Object.freeze([
  'hg_gwen', 'hg_vera', 'hg_natalie', 'hg_petra',
]);
const presetCodes = new Set(FREE_PRESETS.map(body => encodeLook({body})));

export function freeIdentities(identities = creatorOptions().identities) {
  const byId = new Map(identities.filter(a => a.sex === 'm').map(a => [a.id, a]));
  return FREE_PRESETS.map(id => byId.get(id)).filter(Boolean);
}

function premiumIdentity(a) {
  return a?.sex === 'm' || (a?.sex === 'f' && WOMEN_PRESETS.includes(a.id));
}

export function availableIdentities(premium, identities = creatorOptions().identities) {
  return premium === true ? identities.filter(premiumIdentity) : freeIdentities(identities);
}

export function starterLook(seed, premium) {
  const all = availableIdentities(premium);
  const men = all.filter(a => a.sex === 'm');
  const choices = men.length ? men : all;
  return choices.length ? encodeLook({body:choices[strHash(seed) % choices.length].id}) : '';
}

// Compare the entire canonical code. Checking just the body would also accept
// edited faces, proportions and the separate Frank preset on Owen's rig.
// 'saved' belongs to this exact slot, never a draft or another profile.
export function allowedChoice(code, saved, premium) {
  if (!creatorLook(code)) return false;
  if (code === saved) return true;
  const body = decodeLook(code).body;
  const person = entry(body);
  if (premium !== true) return person?.sex === 'm' && presetCodes.has(code);
  // An older slot may use a woman no longer listed. Editing that same
  // person must not make her available for new characters.
  return premiumIdentity(person) || (creatorLook(saved) !== null && decodeLook(saved).body === body);
}

// COCO owns the haircut entitlement. It cannot change a face or a body.
export function sameIdentity(code, saved) {
  return !!saved && !!code && validLook(code) === code && withCut(code,'') === withCut(saved,'');
}
