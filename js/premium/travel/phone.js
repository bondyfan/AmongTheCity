import { el } from '../../panel.js';
import { premiumStatus } from '../access.js';
import { canTravelByRail } from '../rail/policy.js';
import { asHome, distance, railDestinations, stationAt } from './destinations.js';
import { blocked } from './controller.js';

const km = d => d < 1000 ? Math.round(d) + ' m' : (d/1000).toFixed(1).replace('.', ',') + ' km';

export function travelScreen(ctx, activeHome, request) {
  let list, previous, buttons;
  return {
    title: 'Cestování',
    build(body) {
      list = el('div', 'trip-list');
      body.append(list);
      previous = null;
    },
    refresh() {
      const station = stationAt(ctx);
      const region = ctx.regionId();
      const reason = blocked(ctx);
      const status = premiumStatus();
      const home = asHome(activeHome());
      const rail = canTravelByRail();
      const key = [station?.id, region, reason, status.ready, status.active, rail, home?.id,
        home?.x, home?.z, home?.name].join('|');
      if (previous === key) return;
      previous = key;
      const focus = buttons?.indexOf(document.activeElement);
      buttons = [];
      list.replaceChildren();
      const cover = el('div', 'ph-cover');
      cover.append(el('small', '', 'Rychlá cesta · Premium'), el('h3', '', station?.name ?? 'Kam vyrazíme?'));
      list.append(cover);
      const note = text => list.append(el('p', 'ph-result', text));
      if (reason) return note(reason);
      if (!status.ready) return note('Premium teď nelze ověřit. Běžnou jízdu najdeš v Jízdenkách.');
      function add(target, title, permitted) {
        const d = distance(ctx.player.pos, target);
        const button = el('button', permitted ? 'ph-primary' : 'ph-secondary');
        button.type = 'button';
        button.disabled = d < 3;
        const detail = button.disabled ? 'Už jsi tady' : km(d) + (permitted ? ' · Vyrazit' : ' · Premium');
        button.append(el('span', '', title), el('small', '', detail));
        button.addEventListener('click', () => request(target));
        buttons.push(button);
        list.append(button);
      }
      const stops = railDestinations().filter(s => s.region === region && s !== station)
        .sort((a,b) => distance(ctx.player.pos,a) - distance(ctx.player.pos,b));
      for (const stop of stops) add(stop, stop.name, rail);
      if (home?.region === region) add(home, 'Domů · ' + home.name, status.active);
      if (!stops.length && !home) note('V této oblasti zatím nejsou žádné cíle.');
      else if (!home && status.active) note('Domov si vyber v aplikaci Reality.');
      if (region === 'cz') note('Vystoupíš před nádražím nebo u vchodu domů. Auto zůstane na místě.');
      if (focus >= 0) buttons[focus]?.focus({ preventScroll: true });
    },
    key(n) {
      const button = buttons?.[n-1];
      if (!button || button.disabled) return false;
      button.click();
      return true;
    },
  };
}

// N already skips a stop while riding. Only claim it on foot where the
// station prompt is visible, away from other panels and text fields.
export function stationShortcut(ctx, open) {
  let button, next = 0;
  function available() {
    return !document.body.dataset.panelOpen && !ctx.phone.isOpen && !ctx.worldMap?.open &&
      !ctx.signal.aborted && stationAt(ctx) && canTravelByRail() && !blocked(ctx);
  }
  function key(event) {
    if (event.code !== 'KeyN' || event.repeat || event.defaultPrevented || event.isComposing ||
        event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        event.target?.closest?.('input,textarea,select,[contenteditable]') || !available()) return;
    event.preventDefault();
    event.stopPropagation();
    open();
  }
  function step(dt) {
    next -= dt;
    if (next > 0) return;
    next = .35;
    if (!available()) {
      if (button) button.hidden = true;
      return;
    }
    if (!button) {
      button = el('button', 'atc-trip-stop panel');
      button.type = 'button';
      button.setAttribute('aria-keyshortcuts', 'N');
      button.append(el('kbd', '', 'N'), el('span', '', 'Cesta vlakem'));
      button.addEventListener('click', () => { if (available()) open(); });
      document.body.append(button);
    }
    button.hidden = false;
  }
  window.addEventListener('keydown', key, true);
  return { step, dispose() {
    window.removeEventListener('keydown', key, true);
    button?.remove();
  } };
}
