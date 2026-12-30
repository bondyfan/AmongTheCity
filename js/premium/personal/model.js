import { ACHIEVEMENTS } from '../../progress.js';
import { STATIONS } from '../../carradio.js';
import { hasPremium } from '../access.js';

export const themes = { mint: 'Máta', rose: 'Měď', iris: 'Kosatec', lagoon: 'Laguna' };
export const walls = { river: 'Náplavka', pardubice: 'Pardubice', praha: 'Malá Strana', kolin: 'Kolín' };
export const rings = { classic: 'Klasika', bell: 'Nádražní zvon', horn: 'Dvojí troubení', quiet: 'Potichu' };
const options = { theme: themes, wall: walls, ring: rings };
const defaults = { theme: 'mint', wall: 'river', ring: 'classic' };
const stationNames = STATIONS.map(station => station.name);
const awards = ACHIEVEMENTS.map(award => award.id);
const distinct = (list, ids) => Array.isArray(list) ? [...new Set(list.filter(item => ids.includes(item)))] : [];
const motto = text => typeof text === 'string'
  ? Array.from(text.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim()).slice(0, 42).join('') : '';

function settings(record) {
  const values = { ...defaults };
  for (const [field, choices] of Object.entries(options)) {
    if (typeof record[field] === 'string' && Object.hasOwn(choices, record[field])) values[field] = record[field];
  }
  return {
    ...values, motto: motto(record.motto),
    favorites: distinct(record.favorites, stationNames),
    pins: Array.isArray(record.pins) ? distinct(record.pins, awards).slice(0, 3) : null,
  };
}

export function displayPins(pins, unlocked) {
  return (pins ?? awards).filter(id => unlocked?.[id] > 0).slice(0, 3);
}

const toggle = (list, item) => list.includes(item) ? list.filter(id => id !== item) : [...list, item];

// Never rewrite unknown versions, another tab's changes, or a stale player's record.
export function personalSettings(ctx) {
  const owner = ctx.profileKey();
  const key = 'atc-personal-v1:' + owner;
  const current = () => !!owner && !ctx.signal?.aborted && ctx.profileKey() === owner;
  let raw, value = settings({}), readable = false;
  function load() {
    if (!current()) return;
    readable = false;
    try {
      raw = localStorage.getItem(key);
      const record = raw === null ? { v: 1 } : JSON.parse(raw);
      if (record?.v !== 1) return;
      value = settings(record);
      readable = true;
    } catch { /* The phone still works with its previous appearance. */ }
  }
  load();

  function change(field, choice) {
    if (!current()) return 'Profil už není aktivní.';
    if (!readable) return 'Uložené nastavení nejde načíst. Původní data zůstala zachovaná.';
    let next;
    if (field === 'pins') {
      const { unlocked } = ctx.career.phoneProfile();
      if (!awards.includes(choice) || !unlocked[choice]) return 'Tento odznak zatím nemáš.';
      next = toggle(displayPins(value.pins, unlocked), choice);
      if (next.length > 3) return 'Nejdřív odeber jeden ze tří vystavených odznaků.';
    } else if (field === 'favorites' && stationNames.includes(choice)) {
      next = toggle(value.favorites, choice);
    } else if (field === 'motto' && typeof choice === 'string') next = motto(choice);
    else if (Object.hasOwn(options, field) && typeof choice === 'string' && Object.hasOwn(options[field], choice)) next = choice;
    else return 'Tahle volba není dostupná.';
    if (next === value[field]) return;
    const free = next === defaults[field] || (field === 'ring' && next === 'quiet') || (field === 'motto' && !next);
    if (!free && !hasPremium()) return 'premium';
    try {
      if (localStorage.getItem(key) !== raw) {
        load();
        return 'Nastavení se změnilo v jiné kartě. Zkontroluj výběr.';
      }
      const updated = { ...value, [field]: next };
      const encoded = JSON.stringify({ v: 1, ...updated });
      localStorage.setItem(key, encoded);
      raw = encoded;
      value = updated;
    } catch { return 'Nastavení se nepodařilo uložit do zařízení.'; }
  }
  return { current, key, load, change, get value() { return value; } };
}

export function canTune({ game, radio, player }) {
  const car = game.car;
  return !!(game.mode === 'play' && car && !car.proxy && player?.inCar === car && player.seat === 0 &&
    !player.exiting && !player.boarding && radio && !radio.hidden && !radio.ride && !radio.local);
}

export function tune(ctx, station) {
  if (!canTune(ctx) || !stationNames.includes(station)) return false;
  ctx.radio.command(ctx.game.car, 'preset', station);
  return true;
}
