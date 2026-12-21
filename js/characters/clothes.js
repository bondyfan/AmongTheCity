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
  if (!Number.isInteger(n) || n < 0 || n > all) return 0;
  for (const mask of masks) {
    const b = n & mask;
    if (b & (b - 1)) return 0;
  }
  return n;
}
export function readCloset(value) {
  const owned = Number.isInteger(value?.owned) && value.owned >= 0 ? value.owned & all : 0;
  return { owned, worn: validOutfit(value?.worn) & owned };
}
export function readWardrobe(raw) {
  return { paid: readCloset(raw?.paid), free: readCloset(raw?.free) };
}
export function togglePiece(worn, g) {
  return worn & g.bit ? worn ^ g.bit : (worn & ~masks[g.slot]) | g.bit;
}
export function layers(worn) {
  const item = (slot) => garments.find((g) => g.bit & worn & masks[slot]);
  return { tee: item(0), legs: item(1), coat: item(2), hat: item(3), scarf: item(4) };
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
