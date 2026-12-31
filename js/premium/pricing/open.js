import { el } from '../../panel.js';
import { outside } from '../../varin/backdrop.js';
import { crest, icon } from '../../welcome/premium/icons.js';
import { PREMIUM_CSS } from '../../welcome/premium/style.js';
import { offerCopy } from '../offers/catalog.js';
import { showcase } from './showcase.js';
import { guardKeys } from './keys.js';
import { mountPlans } from './plans.js';

function content(dialog, feature, source, fromMenu, close, signal) {
  dialog.lang = 'cs';
  dialog.setAttribute('aria-labelledby', 'atc-premium-title');
  dialog.setAttribute('aria-describedby', 'atc-premium-free');
  const card = el('div', 'premium-card');
  const head = el('header');
  const title = el('h2');
  title.id = 'atc-premium-title';
  title.innerHTML = crest + '<span class="premium-reader">Among The City </span>Premium';
  const back = el('button', 'premium-back');
  back.type = 'button';
  back.autofocus = true;
  back.innerHTML = icon('arrow');
  back.append(fromMenu ? 'Zpět do menu' : offerCopy(feature, source)?.back || 'Zpět');
  back.onclick = close;
  const { topics, section } = showcase(feature, source);
  head.append(title, back, topics);

  const copy = el('footer', 'premium-copy');
  const free = el('p', 'premium-free');
  free.id = 'atc-premium-free';
  free.append(el('strong', '', 'Zdarma pro každého'),
    'Celá mapa, příběh, 8 mužských postav, MHD a veřejný multiplayer.');
  copy.append(free);
  card.append(head, section, copy);
  dialog.append(el('style', 'atc-premium-css', PREMIUM_CSS), card);
  mountPlans(copy, signal);
}

function keyboard(dialog, close, event) {
  if (event.key === 'Escape') {
    event.preventDefault();
    close();
  } else if (event.target.matches('.premium-topic, .premium-benefit')) {
    const keys = event.target.matches('.premium-topic') ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
    if (keys.includes(event.key)) {
      event.preventDefault();
      const items = [...event.target.parentNode.querySelectorAll('button:not([hidden])')];
      const step = event.key === keys[0] ? -1 : 1;
      const target = items[(items.indexOf(event.target) + step + items.length) % items.length];
      target.click();
      target.focus({preventScroll:true});
    }
  }
  if (event.key === 'Tab') {
    const buttons = [...dialog.querySelectorAll('button:enabled:not([hidden]), select')];
    const start = buttons[0], end = buttons.at(-1);
    if (event.target === dialog || event.target === (event.shiftKey ? start : end)) {
      event.preventDefault();
      (event.shiftKey ? end : start).focus();
    }
  }
}

let current;

// A second makePanel would close the phone, dealer or character picker and
// discard the selection. Use native modality above it and keep its flag intact.
export async function openPricing({ feature, source, signal } = {}) {
  if (!globalThis.document?.body || signal?.aborted) return false;
  if (current) return current;
  const dialog = el('dialog', 'atc-premium atc-open panel');
  if (!dialog.showModal) return false;
  const previous = document.activeElement;
  const state = document.body.dataset;
  const fromMenu = !feature && source === 'menu' && !state.panelOpen &&
    !!document.querySelector('#atc-menu:not(.atc-menu-out) .atc-premium-entry');
  const ownsFlag = state.panelOpen === undefined;
  const controller = new AbortController();
  const close = () => {
    // Detach listeners before the queued close event.
    controller.abort();
    dialog.close();
  };
  content(dialog, feature, source, fromMenu, close, controller.signal);
  const release = guardKeys(dialog, event => keyboard(dialog, close, event));
  outside(dialog, target => target === dialog, close, controller.signal);
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  const done = new Promise(resolve => dialog.addEventListener('close', () => resolve(true), { once: true }));
  try {
    document.body.append(dialog);
    document.exitPointerLock?.();
    dialog.showModal();
    dialog.querySelector('.premium-benefit[aria-pressed=true]').scrollIntoView({ block: 'nearest' });
    if (ownsFlag) state.panelOpen = '1';
    signal?.addEventListener('abort', close, { once: true });
    window.addEventListener('pagehide', close, { once: true });
    current = done;
    return await done;
  } finally {
    current = null;
    window.removeEventListener('pagehide', close);
    signal?.removeEventListener('abort', close);
    release();
    controller.abort();
    dialog.remove();
    if (ownsFlag && !document.querySelector('.atc-pn-back.atc-open, #atc-set.atc-open, #atc-map.atc-open, dialog[open].panel'))
      delete state.panelOpen;
    if (previous?.isConnected && !signal?.aborted) previous.focus?.({ preventScroll: true });
  }
}
