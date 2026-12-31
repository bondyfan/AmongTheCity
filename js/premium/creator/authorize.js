// Server only. Run inside the profile's authenticated character transaction,
// with the server catalogue loaded and the existing name/version checks.
// Keep offline solo saves, admission and restoration independent of billing.
import { isAccountUid, verifiedPremium } from '../billing/entitlement.js';
import { allowedChoice, sameIdentity } from './model.js';

export async function authorizeCharacterLook(env, profile, change) {
  const uid = profile?.uid, saved = profile?.character;
  const look = change?.look;
  if (!isAccountUid(uid) || (change?.uid !== undefined && change.uid !== uid) ||
      change?.version !== saved?.version || !look) return false;

  // Existing appearances (including pre-HG), renaming, and a barber changing
  // only the cut must work even when the subscription service is unavailable.
  if (sameIdentity(look,saved?.look)) return true;
  if (allowedChoice(look,null,false)) return true;
  if (!allowedChoice(look,saved?.look,true)) return false;
  return verifiedPremium(env,uid);
}
