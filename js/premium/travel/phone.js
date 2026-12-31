import { el } from '../../panel.js';
import { premiumStatus } from '../access.js';
import { asHome, distance } from './destinations.js';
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
      const region = ctx.regionId();
      const reason = blocked(ctx);
      const status = premiumStatus();
      const home = asHome(activeHome());
      const key = [region, reason, status.ready, status.active, home?.region, home?.id,
        home?.x, home?.z, home?.name].join('|');
      if (previous === key) return;
      previous = key;
      const focus = buttons?.indexOf(document.activeElement);
      buttons = [];
      list.replaceChildren();
      const cover = el('div', 'ph-cover');
      cover.append(el('small', '', 'Rychlá cesta · Premium'), el('h3', '', 'Návrat domů'));
      list.append(cover);
      const note = text => list.append(el('p', 'ph-result', text));
      if (reason) return note(reason);
      if (!status.ready) return note('Premium teď nelze ověřit.');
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
      if (home?.region === region) {
        add(home, 'Domů · ' + home.name, status.active);
        note('Dorazíš ke vchodu domů. Auto zůstane na místě.');
      } else if (!home && status.active) note('Domov si vyber v aplikaci Reality.');
      else note('V této oblasti zatím nemáš domov.');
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
