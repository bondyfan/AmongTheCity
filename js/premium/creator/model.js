import { creatorLook, creatorOptions, decodeLook, encodeLook, validLook, withCut } from '../../characters/appearance.js';
import { entry, strHash } from '../../characters/cast.js';

// Stable even when only part of the bank downloaded. A failed portrait must
// never unlock a different identity or change the meaning of an old save.
export const FREE_PRESETS = Object.freeze([
  'hg_owen', 'hg_rudolf', 'hg_petr', 'hg_filip',
  'hg_ben', 'hg_zdenek', 'hg_eduard', 'hg_adam',
]);
const presetCodes = new Set(FREE_PRESETS.map(body => encodeLook({body})));

export function freeIdentities(identities = creatorOptions().identities) {
  const byId = new Map(identities.filter(a => a.sex === 'm').map(a => [a.id, a]));
  return FREE_PRESETS.map(id => byId.get(id)).filter(Boolean);
}

function premiumIdentity(a) {
  return a?.sex === 'm' || a?.sex === 'f';
}

export function availableIdentities(premium, identities = creatorOptions().identities) {
  const free=freeIdentities(identities);
  if (premium!==true) return free;
  const women=identities.filter(a=>a.sex==='f');
  return [...free,...identities.filter(a=>a.sex==='m' && !FREE_PRESETS.includes(a.id)),
    ...women.filter(a=>a.id==='hg_kamila'),...women.filter(a=>a.id!=='hg_kamila')];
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
  return premiumIdentity(person);
}

// COCO owns the haircut entitlement. It cannot change a face or a body.
export function sameIdentity(code, saved) {
  return !!saved && !!code && validLook(code) === code && withCut(code,'') === withCut(saved,'');
}
