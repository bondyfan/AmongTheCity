import { ownedOutfit, togglePiece } from '../../characters/clothes.js';
import { FREE_OUTFITS, MAX_OUTFITS, editions, hasEdition, monthEdition, outfitName, salonCuts } from './catalog.js';

export const capacity = premium => premium === true ? MAX_OUTFITS : FREE_OUTFITS;
export const used = closet => (closet.outfits ?? []).filter(Boolean).length;
export function firstEmpty(closet, premium) {
  for (let i = 0; i < capacity(premium); ++i) if (!closet.outfits?.[i]) return i;
  return -1;
}

// A set replaces the two main pieces. Keep outerwear, including winter
// protection. The mirror can show the print without a jacket separately.
export function setPieces(worn, edition) {
  return (worn & (128 | 256 | 512 | 1024)) | edition.worn;
}

// Only accept ids. The preview, button text and DOM never authorize a write.
export function styleChange(closet, action, premium, now = Date.now()) {
  const { kind, id } = action;
  if (kind === 'cut') {
    if (premium !== true || typeof id !== 'string' || !Object.hasOwn(salonCuts, id) ||
        closet.salon & salonCuts[id]) return null;
    return { salon: closet.salon | salonCuts[id] };
  }
  if (kind === 'claim' || kind === 'set' || kind === 'piece') {
    const edition = Number.isInteger(id) && editions[id - 1];
    if (!edition) return null;
    if (kind === 'claim') {
      if (premium !== true || edition !== monthEdition(now) || hasEdition(closet, edition)) return null;
      return { collections: closet.collections | edition.flag };
    }
    if (!hasEdition(closet, edition)) return null;
    if (kind === 'set') return { worn: setPieces(closet.worn, edition) };
    if (action.slot !== 0 && action.slot !== 1) return null;
    return { worn: togglePiece(closet.worn, action.slot ? edition.legs : edition.tee) };
  }
  if (!Number.isInteger(id) || id < 0 || id >= MAX_OUTFITS) return null;
  const outfits = [...(closet.outfits ?? [])];
  const row = outfits[id];
  if (kind === 'wear') {
    return row && ownedOutfit(closet, row.worn) === row.worn ? { worn: row.worn } : null;
  }
  if (id >= capacity(premium)) return null;
  if (kind === 'delete' && row) outfits[id] = null;
  else if (kind === 'save') {
    const name = outfitName(action.name);
    if (!name || !!row !== (action.replace === true) || ownedOutfit(closet, closet.worn) !== closet.worn) return null;
    outfits[id] = { name, worn: closet.worn };
  } else return null;
  return { outfits };
}

// Reuse the wardrobe checkpoint, including the stale-tab and quota guards.
// No rendering or network change until the entire checkpoint was accepted.
export function commitStyle(closet, change, save) {
  if (!change) return false;
  const previous = { ...closet };
  Object.assign(closet, change);
  let ok = false;
  try { ok = save('clothing') === true; } catch { /* Restore even on a storage exception. */ }
  if (!ok) {
    for (const key of Object.keys(change)) if (!Object.hasOwn(previous, key)) delete closet[key];
    Object.assign(closet, previous);
  }
  return ok;
}
