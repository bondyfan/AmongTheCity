import { anyPanelOpen, el, makePanel } from '../../panel.js';
import { crest, icon } from './icons.js';
import { PREMIUM_CSS } from './style.js';

const plans = [
  ['trophy', 'Rozšířená závodní kariéra'],
  ['story', 'Další příběhy z města'],
  ['route', 'Tvorba vlastních závodů'],
  ['tuning', 'Speciální tuning aut'],
  ['home', 'Vlastní nemovitosti'],
];

// input.js cancels Space on window. Keep native button activation inside Premium.
function buttonKey(event) {
  if (event.code === 'Space') event.stopPropagation();
}

function createPreview(onClose) {
  const panel = makePanel({ onClose });
  const { root, card, body } = panel;
  root.classList.add('atc-premium');
  root.lang = 'cs';
  card.setAttribute('aria-labelledby', 'atc-premium-title');
  card.setAttribute('aria-describedby', 'atc-premium-price');

  const title = card.querySelector('h2');
  title.id = 'atc-premium-title';
  title.innerHTML = `<span>${crest}Among The City</span> Premium`;
  const price = el('p', 'premium-price');
  price.id = 'atc-premium-price';
  price.innerHTML = '<span><strong>299 Kč</strong> jednorázově</span> <b>Připravujeme</b>';
  const list = el('ul');
  for (const [symbol, label] of plans) {
    const row = el('li');
    row.innerHTML = icon(symbol);
    row.append(label);
    list.append(row);
  }
  const back = el('button', 'premium-back');
  back.type = 'button';
  back.innerHTML = icon('arrow') + 'Zpět do menu';
  back.addEventListener('click', panel.close);
  const poster = el('div', 'premium-poster');
  poster.append(title, price, el('h3', '', 'Co plánujeme'), list, back);
  body.append(poster);

  const close = card.querySelector('.atc-pn-close');
  // Keep the focus loop local even after a click on text or on the backdrop.
  root.tabIndex = -1;
  body.tabIndex = -1;
  root.addEventListener('keydown', buttonKey);
  root.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    event.preventDefault();
    if (event.target === close || (event.shiftKey && event.target !== back)) back.focus();
    else close.focus();
  });
  return panel;
}

/** Mount one menu entry. Only the first visit creates the reusable panel. */
export function mountPremium(card) {
  const style = el('style', 'atc-premium-css', PREMIUM_CSS);
  document.head.append(style);
  const entry = el('button', 'atc-premium-entry');
  entry.type = 'button';
  entry.setAttribute('aria-haspopup', 'dialog');
  entry.setAttribute('aria-label', 'Premium');
  entry.setAttribute('aria-describedby', 'atc-premium-status');
  entry.innerHTML = `${crest}Premium<small id="atc-premium-status">Připravujeme</small>${icon('more')}`;
  card.insertBefore(entry, card.querySelector(':scope > .atc-account'));

  let panel;
  const menu = card.closest('#atc-menu') || card;
  // On short screens the row may be below the fold. Tell input.js to let the menu scroll.
  const markScroll = !menu.hasAttribute('data-scroll');
  if (markScroll) menu.dataset.scroll = 'premium';
  function show() {
    if (menu.inert || anyPanelOpen()) return;
    panel ??= createPreview(() => {
      menu.inert = false;
      if (entry.isConnected) entry.focus({ preventScroll: true });
    });
    menu.inert = true;
    panel.open();
    // A selection in a display:none panel is only exposed again once visible.
    const selection = document.getSelection();
    if (selection?.containsNode(panel.body, true)) selection.removeAllRanges();
    panel.card.querySelector('.atc-pn-close').focus({ preventScroll: true });
  }
  entry.addEventListener('click', show);
  entry.addEventListener('keydown', buttonKey);
  return () => {
    entry.removeEventListener('click', show);
    entry.removeEventListener('keydown', buttonKey);
    entry.remove();
    if (markScroll && menu.dataset.scroll === 'premium') delete menu.dataset.scroll;
    panel?.close();
    panel?.root.remove();
    style.remove();
  };
}
