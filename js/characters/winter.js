import { coldStep, indoors } from './cold.js';
import { climate } from '../climate.js';
import { seller } from '../stores/clothing.js';
import { canDress, closet, dressingReady } from '../career.js';
import * as vitals from '../vitals.js';
import { fittingRoom } from './fitting.js';

const cold = { exposure: 0, damage: 0, warning: '' };
let poll = 0,
  inside = false,
  shop = null,
  hint,
  warning;
const badge = (cls, tag) => {
  const e = document.createElement(tag);
  e.className = cls;
  e.hidden = true;
  document.body.append(e);
  return e;
};

export function openCloset(player, world, input, toast) {
  if (!canDress() || !player._cit?.human) {
    toast('Šatník otevřeš na nohou mimo misi po načtení postav.', 'info');
    return;
  }
  input.keys.clear();
  input.cancelCombat();
  fittingRoom(player);
}

export function warmShop(dt) {
  coldStep(cold, dt, closet().worn, climate.bare, true, false);
  if (warning) warning.hidden = true;
  poll = 0;
}

export function winterStep(dt, p, w, paused, vehicle) {
  if (!warning) {
    hint = badge('atc-tailor', 'button');
    hint.onclick = () => window.dispatchEvent(new CustomEvent('atc:clothing-door'));
    warning = badge('atc-chill', 'div');
    warning.setAttribute('role', 'status');
  }
  const ready = dressingReady();
  if (!ready || !climate.bare) cold.exposure = 0;
  if (!ready || paused || document.hidden || document.getElementById('enter-overlay') || !p._cit?.human) {
    if (p._cit?.state) p._cit.state.chill = 0;
    hint.hidden = warning.hidden = true;
    return;
  }
  if ((poll -= dt) <= 0) {
    poll = 0.22;
    inside = climate.bare && indoors(p, w);
    shop = !vehicle && canDress() && seller(p, w);
  }
  hint.hidden = !shop || !!vehicle;
  if (shop && hint.textContent !== shop.label + ' · E · Vstoupit')
    hint.textContent = shop.label + ' · E · Vstoupit';
  coldStep(cold, dt, closet().worn, climate.bare, inside || vehicle, false);
  if (p._cit.state) p._cit.state.chill = cold.warning ? Math.min(1, cold.exposure / 105) : 0;
  // A new player can always reach shelter. Cold alone cannot knock them out.
  if (cold.damage) vitals.chill(cold.damage);
  warning.hidden = !cold.warning;
  if (cold.warning) {
    const message = '❄  ' + cold.warning + '  ·  Y Šatník' + (cold.damage ? '  ·  Prochladnutí' : '');
    if (warning.textContent !== message) warning.textContent = message;
    const level = Math.min(100, Math.floor(cold.exposure / 1.05)) + '%';
    if (warning.style.getPropertyValue('--cold') !== level) warning.style.setProperty('--cold', level);
  }
}
