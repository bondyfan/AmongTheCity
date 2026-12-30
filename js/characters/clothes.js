import { MONTH_MASK, TOP_MASK, LEG_MASK, MAX_OUTFITS, topEdition, legEdition, hasEdition, outfitName } from '../premium/style/catalog.js';

// Stable ids double as ownership bits. Only the worn bits ever cross the wire.
export const slots = ['Trička', 'Kalhoty', 'Bundy', 'Čepice', 'Šály'];
export const garments = [
  ['Bílé triko', 0, 149, 0xeee9dd],
  ['Námořnické', 0, 219, 0x29496c],
  ['Dres 07', 0, 269, 0xb63238],
  ['Džíny', 1, 449, 0x36557a],
  ['Kapsáče', 1, 549, 0x676443],
  ['Tepláky', 1, 349, 0x303342],
  ['Kraťasy', 1, 249, 0xc29466],
  ['Bunda do větru', 2, 399, 0x205d56],
  ['Prošívaná bunda', 2, 899, 0xba552a],
  ['Pletená čepice', 3, 129, 0x263e60],
  ['Vlněná šála', 4, 169, 0x9d293d],
].map(([name, slot, price, color], i) => ({ name, slot, price, color, bit: 1 << i }));
// Slot masks also reject contradictory combinations sent by legacy or malformed clients.
const masks = slots.map((_, i) => garments.reduce((m, g) => (g.slot === i ? m | g.bit : m), 0));
const all = (1 << garments.length) - 1;
export function validOutfit(n) {
  if (!Number.isInteger(n) || n < 0 || n > (all | TOP_MASK | LEG_MASK) || (n & ~(all | TOP_MASK | LEG_MASK))) return 0;
  if (n & TOP_MASK && (!topEdition(n) || n & masks[0])) return 0;
  if (n & LEG_MASK && (!legEdition(n) || n & masks[1])) return 0;
  for (const mask of masks) {
    const b = n & mask;
    if (b & (b - 1)) return 0;
  }
  return n;
}
export function ownedOutfit(closet, bits) {
  const worn = validOutfit(bits);
  let result = worn & closet.owned & all;
  if (worn & TOP_MASK && hasEdition(closet, topEdition(worn))) result |= worn & TOP_MASK;
  if (worn & LEG_MASK && hasEdition(closet, legEdition(worn))) result |= worn & LEG_MASK;
  return result;
}
export function readCloset(value) {
  const owned = Number.isInteger(value?.owned) && value.owned >= 0 ? value.owned & all : 0;
  const result = { owned, worn: 0 };
  // Optional fields keep pre-collection saves byte-compatible. Expiry never
  // participates in parsing, travel, reload or restoring an older checkpoint.
  if (Number.isInteger(value?.collections) && value.collections > 0 && value.collections <= MONTH_MASK)
    result.collections = value.collections;
  if (Number.isInteger(value?.salon) && value.salon > 0 && value.salon <= 3) result.salon = value.salon;
  result.worn = ownedOutfit(result, value?.worn);
  if (Array.isArray(value?.outfits)) {
    const saved = value.outfits.slice(0, MAX_OUTFITS).map(row => {
      const name = outfitName(row?.name);
      return name && ownedOutfit(result, row.worn) === row.worn ? { name, worn: row.worn } : null;
    });
    if (saved.some(Boolean)) result.outfits = saved;
  }
  return result;
}
export function readWardrobe(raw) {
  return { paid: readCloset(raw?.paid), free: readCloset(raw?.free) };
}
export function togglePiece(worn, g) {
  const mask = masks[g.slot] | (g.slot === 0 ? TOP_MASK : g.slot === 1 ? LEG_MASK : 0);
  const bits = g.edition ? g.edition << (g.slot === 0 ? 12 : 16) : g.bit;
  return (worn & mask) === bits ? worn & ~mask : (worn & ~mask) | bits;
}
export function layers(worn) {
  const item = (slot) => garments.find((g) => g.bit & worn & masks[slot]);
  return { tee: topEdition(worn)?.tee ?? item(0), legs: legEdition(worn)?.legs ?? item(1),
    coat: item(2), hat: item(3), scarf: item(4) };
}
const outfits = new Map();
export const outfitFor = (id) => outfits.get(id) ?? 0;
export function setOutfit(id, bits) {
  const worn = validOutfit(bits);
  if (outfitFor(id) === worn) return false;
  if (worn) outfits.set(id, worn);
  else outfits.delete(id);
  if (outfits.size > 512) outfits.delete(outfits.keys().next().value);
  return true;
}
