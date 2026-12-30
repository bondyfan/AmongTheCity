import { DOG_BREEDS, DOG_TINTS } from '../../pedprops.js';

export const breeds = { small: 'Teriér', low: 'Jezevčík', medium: 'Pitbul', large: 'Ovčák' };
export const coats = ['Černá', 'Hnědá', 'Zlatá', 'Krémová', 'Šedá', 'Skořicová', 'Čokoládová', 'Písková'];

export function dogName(input) {
  if (typeof input !== 'string') return null;
  const name = input.normalize('NFC').trim().replace(/ +/g, ' ');
  return /^[\p{L}][\p{L}\p{M}\p{N} '.’-]{0,19}$/u.test(name) ? name : null;
}

// Never restore world coordinates, a player reference or a subscription flag.
// The pet lives in the profile's currently selected home, even after moving.
function record(data) {
  const name = dogName(data?.name);
  if (!name || !DOG_BREEDS.some(b => b.key === data.breed) || !DOG_TINTS.includes(data.tint)) return null;
  return { v: 1, name, breed: data.breed, tint: data.tint };
}

export function petStore(profile, storage) {
  const key = 'atc-pets:' + profile;
  const disk = () => storage ?? globalThis.localStorage;
  let previous, writable = false;
  function read() {
    writable = false;
    try {
      previous = disk().getItem(key);
      const data = previous === null ? null : JSON.parse(previous);
      const pet = data?.v === 1 ? record(data) : null;
      if (previous !== null && !pet)
        return { error: 'Uložená data psa mají neznámý formát. Zůstala beze změny.' };
      writable = true;
      return { pet };
    } catch {
      return { error: 'Údaje psa nejdou načíst. Zkontroluj úložiště prohlížeče.' };
    }
  }

  function save(data) {
    if (!writable) return 'Nejdřív se musí podařit načíst údaje psa.';
    const pet = record(data);
    if (!pet) return 'Zvol typ psa, barvu a jméno o délce 1 až 20 znaků. Začni písmenem.';
    try {
      if (disk().getItem(key) !== previous) return 'Údaje se změnily v jiném okně. Zkontroluj je prosím.';
      const value = JSON.stringify(pet);
      disk().setItem(key, value);
      previous = value;
      return null;
    } catch {
      return 'Uložení se nezdařilo. Zkontroluj volné místo v prohlížeči.';
    }
  }
  return { key, read, save };
}
