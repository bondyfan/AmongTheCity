import { el } from '../../panel.js';
import { crest, icon } from '../../welcome/premium/icons.js';
import { guardKeys } from '../pricing/keys.js';
import { styles } from './style.js';

const loaders = import.meta.env?.MODE ? import.meta.glob('../pricing/open.js') : {};
const loadPricing = loaders['../pricing/open.js'];

function button(cls, label) {
  const b = el('button', cls, label);
  b.type = 'button';
  return b;
}

function dismissOutside(dialog) {
  // A drag can yield a click on the common ancestor. Touch capture can
  // also retarget the release, so verify the physical hit at both ends.
  let down = null, up = null;
  const reset = () => { down = up = null; };
  const hit = e => e.target === dialog && document.elementFromPoint(e.clientX, e.clientY) === dialog;
  dialog.onpointerdown = e => {
    reset();
    if (e.button === 0 && hit(e)) down = e.pointerId;
  };
  dialog.onpointercancel = reset;
  dialog.onpointerup = e => {
    up = down !== null && down === e.pointerId && hit(e) ? down : null;
    down = null;
  };
  dialog.onclick = e => {
    const dismiss = up !== null && (e.pointerId == null || up === e.pointerId) && hit(e);
    reset();
    if (dismiss) dialog.close();
  };
}

function keys(dialog, e) {
  if (e.key === 'Escape') {
    e.preventDefault();
    dialog.close();
  } else if (e.key === 'Tab') {
    e.preventDefault();
    const buttons = [...dialog.querySelectorAll('button:enabled')];
    const index = buttons.indexOf(document.activeElement);
    const next = index < 0 ? 0 : (index + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length;
    buttons[next].focus();
  }
}

// makePanel closes the caller's panel and destroys its draft. Use a native
// modal above it and never navigate, rerender or submit the caller's form.
export async function explain(copy, signal) {
  const dialog = el('dialog', 'atc-offer panel');
  dialog.lang = 'cs';
  dialog.setAttribute('aria-labelledby', 'offer-brand offer-title');
  dialog.setAttribute('aria-describedby', 'offer-detail offer-free');
  const card = el('section');
  const header = el('header');
  const brand = el('strong');
  brand.id = 'offer-brand';
  brand.innerHTML = crest + 'Premium';
  const close = button('atc-pn-close', '✕');
  close.setAttribute('aria-label', 'Zavřít');
  close.onclick = () => dialog.close();
  header.append(brand, close);
  const title = el('h2', '', copy.title);
  title.id = 'offer-title';
  const detail = el('p', '', copy.benefit);
  detail.id = 'offer-detail';
  const free = el('p');
  free.id = 'offer-free';
  free.append(el('b', '', 'Bez předplatného'), copy.free);
  const footer = el('footer');
  const back = button('atc-btn', copy.back);
  back.autofocus = true;
  back.onclick = () => dialog.close();
  footer.append(back);
  let pricing = null;
  if (loadPricing) {
    const more = button('atc-btn ghost', 'Cena a výhody');
    more.insertAdjacentHTML('beforeend', icon('more'));
    more.setAttribute('aria-haspopup', 'dialog');
    more.onclick = async () => {
      if (more.hasAttribute('aria-busy')) return;
      more.setAttribute('aria-busy', 'true');
      try {
        const module = await loadPricing();
        if (signal.aborted || !dialog.open) return;
        if (typeof module.openPricing !== 'function') throw Error();
        pricing = module.openPricing;
        dialog.close();
      } catch {
        if (!dialog.open) return;
        const note = el('span', '', 'Ceník teď nelze načíst.');
        note.setAttribute('role', 'status');
        more.replaceWith(note);
        back.focus({ preventScroll: true });
      }
    };
    footer.append(more);
  }
  card.append(header, title, detail, free, footer);
  dialog.append(el('style', '', styles), card);
  dismissOutside(dialog);
  const release = guardKeys(dialog, e => keys(dialog, e));
  const cancel = () => dialog.close();
  signal.addEventListener('abort', cancel, { once: true });
  window.addEventListener('pagehide', cancel, { once: true });
  const state = document.body.dataset;
  const ownsFlag = state.panelOpen === undefined;
  const closed = new Promise(resolve => { dialog.onclose = resolve; });
  try {
    document.body.append(dialog);
    document.exitPointerLock?.();
    dialog.showModal();
    if (ownsFlag) state.panelOpen = '1';
    await closed;
    return pricing;
  } finally {
    window.removeEventListener('pagehide', cancel);
    signal.removeEventListener('abort', cancel);
    release();
    dialog.remove();
    if (ownsFlag && !document.querySelector('.atc-pn-back.atc-open, #atc-set.atc-open, #atc-map.atc-open, dialog[open].panel'))
      delete state.panelOpen;
  }
}
