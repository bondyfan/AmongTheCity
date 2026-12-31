import { account } from './account.js';
import { soloKey } from './account-saves.js';
import { climateChoice } from './climate.js';
import { isDevMode } from './devaccess.js';
import { adminPremiumEnabled, hasPremium } from './premium/access.js';
import { roomRules } from './premium/rooms/environment.js';
import { AUTO_CLIMATE, CLIMATE_ROWS, WORLD_ROWS, WORLD_DEFAULTS, storedClimate, storedSolo, storedWorld, forStorage } from './worldsettings.js';

// S is always the effective world. Keep inactive choices elsewhere so a
// graphics save during multiplayer or a logout cannot overwrite them.
export function worldPreferences(S, settingsKey, saved, shared) {
  const counts = storedWorld(saved);
  const legacy = storedClimate(saved);
  let profile, personal, preview = {};
  let dev, online, testingFree;

  function reconcile() {
    const next = hasPremium() ? soloKey(settingsKey + '-world') : null;
    const developer = isDevMode();
    const multiplayer = shared() || !!roomRules;
    // Testing Free starts with the normal city, even if Dev previously
    // saved zero patrols or traffic. Only a fresh Dev action may override it.
    const free = developer && !next && adminPremiumEnabled(account()?.uid) === false;
    if (profile === next && dev === developer && online === multiplayer && testingFree === free) return false;
    if (profile !== next || dev !== developer || testingFree !== free) preview = {};
    testingFree = free;
    if (next && profile !== next) {
      let raw;
      try { raw = JSON.parse(localStorage.getItem(next)); } catch {}
      personal = storedSolo(raw ?? legacy);
    }
    profile = next;
    dev = developer;
    online = multiplayer;
    Object.assign(S, WORLD_DEFAULTS);
    if (!online) {
      if (dev && !testingFree) Object.assign(S, legacy, counts);
      if (profile) Object.assign(S, personal);
      if (dev) Object.assign(S, preview);
    }
    return true;
  }
  reconcile();

  function pick(key, value, fromDev) {
    // Re-check the lease on input too. Suspended tabs may miss an expiry timer.
    if (shared() || roomRules || (fromDev ? !dev || !isDevMode() : !hasPremium() || !profile)) return false;
    const climate = key === 'weather' || key === 'season';
    if (key === 'policeOff') {
      if (typeof value !== 'boolean') return false;
    } else if (key === 'auto') {
      if (!fromDev) return false;
    } else {
      if (!climate && key !== 'traffic' && !fromDev) return false;
      const row = (climate ? CLIMATE_ROWS : WORLD_ROWS).find(([name]) => name === key);
      if (!row?.[2].some(([option]) => option === value)) return false;
    }
    const patch = key === 'auto' ? AUTO_CLIMATE
      : climate ? climateChoice(S, key, value) : { [key]: value };
    if (fromDev) {
      if (WORLD_ROWS.some(([name]) => name === key)) counts[key] = value;
      Object.assign(preview, patch);
    } else {
      for (const field of Object.keys(patch)) delete preview[field];
      Object.assign(personal, patch);
      try { localStorage.setItem(profile, JSON.stringify(personal)); } catch {}
    }
    Object.assign(S, patch);
    return true;
  }

  return {
    reconcile, pick,
    get dev() { return dev; },
    get solo() { return !online && !!profile; },
    get online() { return online; },
    get testingFree() { return testingFree; },
    store() {
      const out = forStorage(S, counts, false);
      delete out.policeOff;
      return Object.assign(out, legacy);
    },
  };
}
