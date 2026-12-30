// The storage address is the character ID. It never contains a display name.
// The two pre-roster addresses remain valid, including their regional variants.
export const FREE_SAVE_KEY = 'atc-save-free';
export const validFreeId = id => typeof id === 'string' && /^[a-f0-9]{32}$/.test(id);
export function freeSlot(id) {
  if (id === undefined) return FREE_SAVE_KEY;
  if (!validFreeId(id)) throw Error('Neplatné ID postavy.');
  return FREE_SAVE_KEY + '-p-' + id;
}
export const freeSlotId = key => /^atc-save-free-p-([a-f0-9]{32})(?:-us-cape|-be-liege)?$/.exec(key)?.[1];
export const validSaveSlot = key => typeof key === 'string' &&
  (/^atc-save(?:-free)?(?:-us-cape|-be-liege)?$/.test(key) || !!freeSlotId(key));

export const NAME_LIMIT = 32;
export function characterName(value) {
  if (typeof value !== 'string' || /[\p{C}\p{Zl}\p{Zp}]/u.test(value)) return '';
  const name = value.normalize('NFC').trim().replace(/\p{Zs}+/gu,' ');
  return [...name].length <= NAME_LIMIT && /^[\p{L}\p{N}][\p{L}\p{N}\p{M} .’'-]*$/u.test(name) ? name : '';
}
