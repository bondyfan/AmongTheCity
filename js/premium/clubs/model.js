import { BAR, DUPLEX } from '../../clubs/plan.js';
import { DOOR, levels } from '../../clubs/duplex/plan.js';
import { tempos } from '../../clubs/duplex/music.js';

export const marks = [
  ['✦', 'Jiskra'], ['♛', 'Koruna'], ['◆', 'Diamant'], ['☾', 'Měsíc'], ['♠', 'Piky'],
];
export const palettes = [
  ['#152446', '#74f6d4', 'Půlnoční modrá a máta'],
  ['#401432', '#ff96bd', 'Vínová a růžová'],
  ['#211845', '#beafff', 'Indigo a šeřík'],
  ['#1c302c', '#ffc575', 'Jedlová a zlatá'],
  ['#591d18', '#ffede3', 'Červená a krémová'],
];
export const gestures = [
  ['wave', 'Zamávat'], ['point', 'Ukázat vpřed'], ['talk', 'Gestikulovat'], ['scan', 'Rozhlédnout se'],
];
export const dances = ['Volný krok', 'Shuffle', 'Vlna rukou', 'Twist', 'Ruce vzhůru', 'Pomalý rytmus', 'Pěst do rytmu'];
export const defaultClub = { name: '', mark: 0, colors: 0, gesture: 'wave', dance: 1, finale: 4 };

const index = (list, i) => Number.isInteger(i) && i >= 0 && i < list.length;
export function clubData(value) {
  if (typeof value?.name !== 'string' || value.name.length > 64 ||
      !index(marks, value.mark) || !index(palettes, value.colors) ||
      !gestures.some(([key]) => key === value.gesture) ||
      !index(dances, value.dance) || !index(dances, value.finale)) return null;
  const name = value.name.normalize('NFC').trim().replace(/ +/g, ' ');
  if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} .&’'!+-]{1,23}$/u.test(name)) return null;
  const { mark, colors, gesture, dance, finale } = value;
  return { name, mark, colors, gesture, dance, finale };
}

export function clubStore(profile, storage) {
  const key = 'atc:clubs:v1:' + profile;
  const read = () => {
    if (!profile) return { error: 'Nejdřív si vyber profil.' };
    try {
      const raw = (storage ?? globalThis.localStorage).getItem(key);
      if (raw === null) return { club: null };
      const saved = JSON.parse(raw);
      const club = saved?.v === 1 && clubData(saved.club);
      if (club) return { club, raw };
    } catch { /* Do not overwrite an unreadable card. */ }
    return { error: 'Klub se nepodařilo načíst. Původní data zůstala zachovaná.' };
  };
  return {
    read,
    save(data, previous) {
      const club = clubData(data);
      if (!club) return { error: 'Zadej 2 až 24 znaků. Začni písmenem nebo číslicí.' };
      const current = read();
      if (current.error) return current;
      if (previous !== current.raw) return { error: 'Klub se změnil v jiném okně. Otevři ho znovu.' };
      try {
        const raw = JSON.stringify({ v: 1, club });
        (storage ?? globalThis.localStorage).setItem(key, raw);
        return { club, raw };
      } catch {
        return { error: 'Klub nelze uložit. Zkontroluj místo v prohlížeči.' };
      }
    },
  };
}

// A reservation occupies a programme slot in one private world. Neither the
// street entrance nor the club's ordinary interactions change for bystanders.
export const lounges = {
  bar: {
    title: BAR.label, area: 'Boxy u parketu', site: BAR, door: BAR.at(0, -1), bpm: BAR.bpm,
    directions: 'Pardubice · Sejdi po schodech až na parket. Hledej červené boxy naproti baru.',
    floor: 0, sign: [7.28, 2.13, 19.3, -Math.PI / 2],
    within: (u, v) => u >= 1.4 && u < 5.34 && v > 16 && v < 22.65,
  },
  gallery: {
    title: DUPLEX.label, area: 'VIP galerie', site: DUPLEX, door: DUPLEX.at(DOOR, -1), bpm: tempos[3],
    directions: 'Praha · Výtahem do 6. patra, po točitých schodech až nad EDM. Boxy jsou vedle schodiště.',
    floor: levels[4], sign: [-8.78, 2.2, 22.9, Math.PI / 2],
    within: (u, v) => u > -6.68 && u < 0 && v > 21.6 && v < 25.65,
  },
};

export function atLounge(clubs, lounge, pos, y) {
  const site = clubs?.near;
  if (!pos || !site || site.p !== lounge.site || !Number.isFinite(site.base) ||
      !(Math.abs(y - site.base - lounge.floor) < .48) || !site.inside(pos.x, pos.z, y)) return false;
  const { u, v } = site.p.local(pos.x, pos.z);
  return lounge.within(u, v);
}

export const duration = lounge => 48 * 60000 / lounge.bpm;
export function programme(club, lounge, elapsed) {
  if (elapsed < 0 || elapsed >= duration(lounge)) return null;
  const beat = elapsed * lounge.bpm / 60000;
  if (beat < 4 || beat >= 44) {
    return { gesture: beat < 4 ? club.gesture : 'wave', age: (beat < 4 ? beat : beat - 44) * 60 / lounge.bpm,
      seconds: 240 / lounge.bpm };
  }
  return { dance: beat < 20 ? club.dance : beat < 36 ? club.finale : 6,
    beat, weight: Math.min(1, (beat - 4) * 3, (44 - beat) * 3) };
}
