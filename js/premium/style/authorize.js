// Server-only adapter for the authenticated profile transaction. The caller
// obtains uid, profile and previous wardrobe from server storage, rechecks
// the revision after awaiting billing, then persists both parts atomically.
import { cuts, decodeLook } from '../../characters/appearance.js';
import { readWardrobe, ownedOutfit } from '../../characters/clothes.js';
import { authorizeCharacterLook } from '../creator/authorize.js';
import { verifiedPremium, isAccountUid } from '../billing/entitlement.js';
import { FREE_OUTFITS, MAX_OUTFITS, salonCuts, hasCut, monthEdition } from './catalog.js';

// Returns the new persistent salon mask, or null on denial. A signed
// pre-existing haircut is itself evidence of ownership on migration.
export async function authorizeStyleLook(env, profile, change) {
  if (!await authorizeCharacterLook(env, profile, change)) return null;
  const before = decodeLook(profile.character?.look)?.cut;
  const id = decodeLook(change.look)?.cut;
  const owned = (profile.salon & 3) | (salonCuts[before] ?? 0);
  if (!hasCut({ salon:owned }, id) && !await verifiedPremium(env, profile.uid)) return null;
  return owned | (salonCuts[id] ?? 0);
}

// A normal checkpoint need not contact billing. Do not let an old client
// silently discard the player's previously claimed editions or archive.
export async function authorizeWardrobe(env, uid, previous, proposed) {
  if (!isAccountUid(uid)) return false;
  const old = readWardrobe(previous), next = readWardrobe(proposed);
  let paid = false;
  for (const key of ['paid','free']) {
    const a = old[key], b = next[key];
    if ((a.collections & ~b.collections) || (a.salon & ~b.salon)) return false;
    const added = b.collections & ~a.collections;
    if (added && added !== monthEdition().flag) return false;
    if (added || (b.salon & ~a.salon)) paid = true;
    for (let i = FREE_OUTFITS; i < MAX_OUTFITS; i++) {
      const was = a.outfits?.[i], row = b.outfits?.[i];
      if (row?.name !== was?.name || row?.worn !== was?.worn) paid = true;
    }
  }
  return !paid || verifiedPremium(env, uid);
}

// Apply to a player's cosmetic packet using the server-side inventory.
// No account id, saved outfit names or ownership register goes to peers.
export function allowedStylePacket(closet, worn = 0, cut = '') {
  return !!closet && ownedOutfit(closet, worn) === worn && typeof cut === 'string' &&
    (cut === '' || Object.hasOwn(cuts, cut)) && hasCut(closet, cut);
}
