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

// Compare what the player can see, independently of the spelling kept in the save.
export function characterNameKey(name) {
  return String(name ?? '').normalize('NFKC').replace(/\p{Default_Ignorable_Code_Point}/gu,'')
    .trim().replace(/\s+/gu,' ').toLowerCase().normalize('NFC');
}
export const nameTaken='Tohle jméno už používá jiná postava. Vyber jiné.';
export function nameConflict(mode) {
  if (mode==='solo') return 'Tohle jméno už má tvoje jiná postava ve volné hře. Vyber jiné.';
  if (mode==='multiplayer') return 'Tohle jméno už má tvoje postava v multiplayeru. Vyber jiné.';
  return nameTaken;
}
