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
import { localDisplay } from './phone-display.js';

const TICK = 400;      // ms between refreshes of an open screen

/**
 * makePhone({ clock }) → { panel, isOpen, show(screen), close(), toggle(screen) }
 *   clock() → "14:32", the game's hour for the status bar
 */
export function makePhone({ clock = () => '', mount = () => null } = {}) {
  let screen = null, home = null, timer = 0;
  let dock = null;
  let launch = null;
  function cancelLaunch() {
    if (!launch) return;
    launch.cancel();
    launch = null;
    panel.card.classList.remove('ph-to-map');
  }
  const panel = makePanel({ title: 'Mobil', narrow: true, onClose: () => {
    dock = null;
    cancelLaunch();
    clearInterval(timer);
    timer = 0;
    const previous = screen;
    if (previous?.call) {
      // Calls belong to exactly one invitation, even after a timeout.
      screen = null;
      panel.body.replaceChildren();
    }
    previous?.leave?.();
  } });
  const display = localDisplay(panel);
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
  const nav = el('button', 'ph-nav', 'Navigace');
  nav.type = 'button';
  nav.title = 'Zpět na navigaci v držáku';
  nav.addEventListener('click', () => panel.close());
  const holder = el('span', 'ph-holder', 'Mobil v držáku');
  bar.append(holder, time, el('i'), el('span', 'ph-net', '5G'), nav);
  panel.card.prepend(bar);

  const refresh = () => {
    time.textContent = clock();
    screen?.refresh?.();
    display.invalidate();
  };

  panel.card.addEventListener('keydown', (event) => {
    // Let Space activate a phone button without also reaching the player.
    if (event.code === 'Space' && !screen?.call) event.stopPropagation();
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
    get openingMap() { return !!launch; },
    get screen() { return screen; },
    get dock() { return dock; },
    get display() { return display.read(screen); },
    get revision() { return display.version; },
    setHome(next) { home = next; },
    refresh,
    openMap(open) {
      if (launch) return phone.close();
      if (!home) return;
      const held = panel.isOpen, reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      phone.show(home);
      panel.body.scrollTop = 0;
      const card = panel.card;
      card.classList.add('ph-to-map');
      // Keep the real launcher interactive during the lift. Choosing another
      // app, closing the panel or a second M cancels this specific animation.
      const lift = launch = card.animate(held || reduced ? [{opacity:.93},{opacity:1}] : [
        { transform:'translate(12%,105%) rotate(9deg)',opacity:.55 },
        { transform:'translateY(-1.3%) rotate(-1deg)',opacity:1,offset:.60 },
        { transform:'none',opacity:1,offset:.77 },
        { transform:'none',opacity:1 },
      ],{duration:held ? 175 : reduced ? 240 : 650,easing:'ease-out'});
      lift.finished.then(() => {
        if (launch!==lift || !panel.isOpen || screen!==home) return;
        phone.close();
        open();
      },()=>{ /* dismissal cancels the animation */ });
    },
    show(next) {
      cancelLaunch();
      if (!panel.isOpen) {
        dock = mount();
        holder.hidden = nav.hidden = !dock;
        panel.root.classList.toggle('ph-mounted', !!dock);
      }
      if (next && next !== screen) {
        const previous = screen;
        screen = next;
        if (panel.isOpen) previous?.leave?.();
        panel.body.textContent = '';
        panel.body.scrollTop = 0;
        screen.build(panel.body);
      } else if (!panel.isOpen) screen?.enter?.();
      if (screen) {
        panel.setTitle(dock && screen === home ? 'Aplikace' : screen.title);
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
