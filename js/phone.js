// ---- phone.js: the phone the player takes out of his pocket ----
// Frank, 22 Nov 2026: "vytáhnu mobil a tam si to koupím." The campaign already
// shows a phone (js/prologue-hud.js `.journey-phone`: a call, a message); this
// is the one the player holds himself, in the same dark frame, and it is a
// panel (js/panel.js) in everything that matters: Escape and a click outside
// put it away, it never keeps the mouse, and it closes its siblings.
//
// The game does not stop under it. That is the point of buying a ticket on a
// phone: the train leaves while he is still looking at the screen.
//
// The launcher, calls and apps share one panel. A screen is
// { title, build(body), refresh(), key(digit) }.

import { makePanel, el } from './panel.js';
import { icon } from './welcome/premium/icons.js';

const TICK = 400;      // ms between refreshes of an open screen

/**
 * makePhone({ clock }) → { panel, isOpen, show(screen), close(), toggle(screen) }
 *   clock() → "14:32", the game's hour for the status bar
 */
export function makePhone({ clock = () => '' } = {}) {
  let screen = null, home = null, timer = 0;
  const panel = makePanel({ title: 'Mobil', narrow: true, onClose: () => { screen?.leave?.(); clearInterval(timer); timer = 0; } });
  panel.root.classList.add('atc-phone-back');
  panel.root.lang = 'cs';
  panel.card.classList.add('atc-phone');
  panel.card.tabIndex = -1;
  const back = el('button', 'ph-back');
  back.type = 'button';
  back.hidden = true;
  back.title = 'Zpět na plochu';
  back.setAttribute('aria-label', back.title);
  back.innerHTML = icon('arrow');
  back.addEventListener('click', () => phone.show(home));
  panel.card.querySelector('.atc-pn-head').prepend(back);
  // the status bar over the app: the hour, the speaker slot, the signal
  const bar = el('div', 'atc-phone-bar');
  const time = el('span', 'ph-time');
  bar.append(time, el('i'), el('span', 'ph-net', '5G'));
  panel.card.prepend(bar);

  const refresh = () => {
    time.textContent = clock();
    screen?.refresh?.();
  };

  panel.card.addEventListener('keydown', (event) => {
    // Let Space activate a phone button without also reaching the player.
    if (event.code === 'Space') event.stopPropagation();
    if (event.key !== 'Tab') return;
    const buttons = [...panel.card.querySelectorAll('button:enabled')].filter(b => b.getClientRects().length);
    const first = buttons[0], last = buttons.at(-1);
    if (event.shiftKey ? event.target === first || event.target === panel.card : event.target === last) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  });

  // the screen's own keys: 1, 2, 3 press its buttons
  window.addEventListener('keydown', (e) => {
    if (!panel.isOpen || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
    if (m && screen?.key?.(Number(m[1]))) e.preventDefault();
  });

  const phone = {
    panel,
    get isOpen() { return panel.isOpen; },
    get screen() { return screen; },
    setHome(next) { home = next; },
    refresh,
    show(next) {
      if (next && next !== screen) {
        const previous = screen;
        screen = next;
        if (panel.isOpen) previous?.leave?.();
        panel.body.textContent = '';
        panel.body.scrollTop = 0;
        screen.build(panel.body);
      } else if (!panel.isOpen) screen?.enter?.();
      if (screen) {
        panel.setTitle(screen.title);
        panel.card.setAttribute('aria-label', screen.title);
      }
      back.hidden = !home || screen === home;
      panel.card.classList.toggle('ph-launcher', !!home && screen === home);
      panel.open();
      refresh();
      panel.card.focus({ preventScroll: true });
      if (!timer) timer = setInterval(refresh, TICK);
    },
    close() { panel.close(); },
    toggle(next) { if (panel.isOpen) panel.close(); else this.show(next); },
  };
  return phone;
}
