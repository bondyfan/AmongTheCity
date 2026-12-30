import { creatorLook, creatorOptions, encodeLook, newPlayerLook, validLook, withCut } from '../../characters/appearance.js';
import { strHash } from '../../characters/cast.js';

// Stable even when only part of the bank downloaded. A failed portrait must
// never unlock a different identity or change the meaning of an old save.
export const FREE_PRESETS = Object.freeze([
  'hg_owen', 'hg_rudolf', 'hg_petr', 'hg_filip',
  'hg_gwen', 'hg_vera', 'hg_natalie', 'hg_petra',
]);
const presetCodes = new Set(FREE_PRESETS.map(body => encodeLook({body})));

export function freeIdentities(identities = creatorOptions().identities) {
  const byId = new Map(identities.map(a => [a.id, a]));
  return FREE_PRESETS.map(id => byId.get(id)).filter(Boolean);
}

export function starterLook(seed, premium) {
  if (premium === true) return newPlayerLook(seed);
  // Match newPlayerLook for the initial selection only. Both the gallery
  // and its randomizer use every available preset.
  const all = freeIdentities();
  const men = all.filter(a => a.sex === 'm');
  const choices = men.length ? men : all;
  return choices.length ? encodeLook({body:choices[strHash(seed) % choices.length].id}) : '';
}

// Compare the entire canonical code. Checking just the body would also accept
// edited faces, proportions and the separate Frank preset on Owen's rig.
// 'saved' belongs to this exact slot, never a draft or another profile.
export function allowedChoice(code, saved, premium) {
  return !!creatorLook(code) && (premium === true || code === saved || presetCodes.has(code));
}

// COCO owns the haircut entitlement. It cannot change a face or a body.
export function sameIdentity(code, saved) {
  return !!saved && !!code && validLook(code) === code && withCut(code,'') === withCut(saved,'');
}
