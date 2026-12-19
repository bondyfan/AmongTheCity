// ---- flight-booking.js: "Kam letíme?" at the check-in desk ----
// The list js/flight-destinations.js gives for this airport, on js/panel.js
// (Escape and a click outside close it, by the panel's own rules). A view
// only: the buying is the caller's `onBuy(dest)`, which answers true when the
// ticket was sold, and the panel then closes.

import { charge } from './playrules.js';
import { makePanel, el } from './panel.js';
import { kc } from './prices.js';
import { durationLabel } from './flight-trip.js';
import { destinationsFrom } from './flight-destinations.js';

const ICON = { sez: '🏝️', ped: '🏠', prg: '🏰' };

export function bookingPanel({ money, onBuy }) {
  const panel = makePanel({ title: 'Kam letíme?', narrow: true });
  let home = null, online = false, shared = true;

  function row(d, have) {
    const r = el('div', 'atc-pn-row');
    r.appendChild(el('span', 'pr-icon', ICON[d.id] ?? '✈️'));
    const main = el('div', 'pr-main');
    main.appendChild(el('div', 'pr-title', d.name + ' · ' + d.country));
    main.appendChild(el('div', 'pr-line', d.open
      ? d.no + (d.via ? ' přes ' + d.via : ' přímo') + ' · ' + durationLabel(d.hours)
      : 'Připravujeme'));
    const side = el('div', 'pr-side');
    if (d.open) {
      const price = charge(d.fare);
      side.appendChild(el('span', 'pr-pay cost', price ? kc(price) : 'Zdarma'));
      const b = el('button', 'atc-btn', price ? 'Koupit' : 'Vybrat');
      b.type = 'button';
      b.disabled = price > 0 && have < price;
      b.title = b.disabled ? 'Na letenku nemáš dost peněz' : b.textContent + ' letenku';
      b.addEventListener('click', () => { if (onBuy({ ...d, shared:online && shared })) panel.close(); else draw(); });
      side.appendChild(b);
    } else {
      r.style.opacity = '0.55';
    }
    r.append(main, side);
    return r;
  }
  function draw() {
    const have = money();
    panel.body.textContent = '';
    panel.sub.textContent = kc(have);
    if (online) {
      const label = el('label', 'atc-pn-row');
      const check = el('input');
      check.type = 'checkbox';
      check.checked = shared;
      check.onchange = () => { shared = check.checked; };
      const main = el('div', 'pr-main');
      main.append(el('div', 'pr-title', 'Letět společně'), el('div', 'pr-line',
        'Kupte si stejný let na stejném serveru. Počkáme na připoutání všech. Let přeskočíte, když každý stiskne T.'));
      label.append(check, main);
      panel.body.append(label);
    }
    for (const d of destinationsFrom(home)) panel.body.appendChild(row(d, have));
    panel.body.appendChild(el('p', 'atc-pn-note',
      'Letadlo už stojí na ploše. Po odbavení projdi bezpečnostní kontrolou a u brány naskenuj palubní vstupenku.'));
  }

  return {
    /** Open the list for airport `at` ('LKPD', 'LKPR', 'SEZ'). */
    open(at, title = 'Kam letíme?', multiplayer = false) {
      online = multiplayer; shared = true;
      home = at;
      panel.setTitle(title);
      draw();
      if (!panel.isOpen) panel.open();
    },
    close() { panel.close(); },
    get isOpen() { return panel.isOpen; },
  };
}
