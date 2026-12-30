import { el } from '../../panel.js';
import { lengthOf } from './validation.js';

export function button(text, fn, cls = 'ghost') {
  const b = el('button', 'atc-btn ' + cls, text);
  b.type = 'button';
  b.addEventListener('click', fn);
  return b;
}

export function field(title, control) {
  const label = el('label', 'rt-field', title);
  label.append(control);
  return label;
}

export const gate = (i, n) => !i ? 'Start' : i === n-1 ? 'Cíl' : 'Kontrola ' + i;
export const distance = m => m >= 1000 ? (m/1000).toFixed(2).replace('.', ',') + ' km' : Math.round(m) + ' m';
export function summary(points) {
  if (points.length < 2) return points.length ? 'Přidej cíl' : 'Vyber start';
  const n = points.length - 2;
  const checks = n === 0 ? 'Bez kontrol' : n + (n === 1 ? ' kontrola' : n <= 4 ? ' kontroly' : ' kontrol');
  return checks + ' · ' + distance(lengthOf(points)) + ' vzdušně';
}

export function trapKeys(card) {
  card.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key !== 'Tab') return;
    const items = [...card.querySelectorAll('button:enabled,input:enabled,select:enabled,[tabindex="0"]')]
      .filter(node => node.getClientRects().length);
    if (e.target === card || e.target === (e.shiftKey ? items[0] : items.at(-1))) {
      e.preventDefault();
      (e.shiftKey ? items.at(-1) : items[0])?.focus();
    }
  });
}
