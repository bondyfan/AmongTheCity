import { el } from '../../panel.js';
import { outside } from '../../varin/backdrop.js';
import { crest, icon } from '../../welcome/premium/icons.js';
import { PREMIUM_CSS } from '../../welcome/premium/style.js';
import { offerCopy } from '../offers/catalog.js';
import { previewIndex, previews } from './features.js';
import { guardKeys } from './keys.js';
import { mountPlans } from './plans.js';
import { illustration } from './scenes.js';

function arrow(label, direction) {
  const button = el('button', 'premium-' + direction);
  button.type = 'button';
  button.setAttribute('aria-label', label);
  button.innerHTML = icon('more');
  return button;
}

function showcase(feature, source) {
  const section = el('section', 'premium-preview');
  section.setAttribute('aria-label', 'Výhody Premium');
  const picture = el('div', 'premium-art');
  const row = el('div', 'premium-navigation');
  const count = el('span');
  const previous = arrow('Předchozí výhoda', 'prev');
  const next = arrow('Další výhoda', 'next');
  row.append(el('strong', '', 'Co získáš'), count, previous, next);

  const label = el('label', 'premium-picker');
  const title = el('span');
  title.setAttribute('aria-hidden', 'true');
  const select = el('select');
  select.setAttribute('aria-label', 'Vybrat výhodu');
  const detail = el('p');
  detail.setAttribute('aria-live', 'polite');
  detail.setAttribute('aria-atomic', 'true');
  label.innerHTML = icon('more');
  label.prepend(title);
  label.append(select);
  section.append(picture, row, label, detail);

  const specific = offerCopy(feature, source);
  const items = previews.map(item => {
    if (item.id !== feature || !specific || specific === offerCopy(feature)) return item;
    const art = feature === 'delivery' ? 'city' : feature === 'travel' ? 'home' : item.art;
    return { ...item, title: specific.title, description: specific.benefit, art };
  });
  for (const item of items) select.append(el('option', '', item.title));
  function display(index) {
    index = (index + items.length) % items.length;
    const item = items[index];
    select.selectedIndex = index;
    count.textContent = (index + 1) + ' / ' + items.length;
    title.textContent = item.title;
    detail.replaceChildren(el('span', 'premium-reader', item.title + '. '), item.description);
    picture.innerHTML = illustration(item.art);
  }
  select.onchange = () => display(select.selectedIndex);
  previous.onclick = () => display(select.selectedIndex - 1);
  next.onclick = () => display(select.selectedIndex + 1);
  display(previewIndex(feature));
  return section;
}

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
  head.append(title, back);

  const body = el('div', 'premium-body');
  body.dataset.scroll = 'premium';
  body.tabIndex = 0;
  body.setAttribute('role', 'region');
  body.setAttribute('aria-label', 'Výhody a cena');
  const copy = el('section', 'premium-copy');
  const free = el('p', '', 'Celá mapa, osm mužských postav, hlavní příběh, MHD a veřejný multiplayer. Stejná grafika a fyzika pro všechny, bez výhod v závodech.');
  free.id = 'atc-premium-free';
  copy.append(el('h3', '', 'Co zůstává zdarma'), free, el('h3', '', 'Předplatné Premium'));
  body.append(showcase(feature, source), copy);
  card.append(head, body);
  dialog.append(el('style', 'atc-premium-css', PREMIUM_CSS), card);
  mountPlans(copy, fromMenu, signal);
}

function keyboard(dialog, close, event) {
  if (event.key === 'Escape') {
    event.preventDefault();
    close();
  } else if (event.key === 'Tab') {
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
  outside(dialog, target => target === dialog, close);
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  const done = new Promise(resolve => dialog.addEventListener('close', () => resolve(true), { once: true }));
  try {
    document.body.append(dialog);
    document.exitPointerLock?.();
    dialog.showModal();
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
