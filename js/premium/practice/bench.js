import { el, makePanel } from '../../panel.js';
import { onPremiumChange, premiumStatus } from '../access.js';
import { exercise } from './session.js';
import './bench.css';

const diagrams = {
  dial: 'M3 23a14 14 0 0 1 28 0M17 9v4m-9 0 3 3m15-3-3 3M5 22h3m18 0h3m-12 1 5-9m-3 9a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  wave: 'M2 17q8-21 15 0t15 0M2 22q8-21 15 0t15 0',
  pulse: 'M2 18h6l4-12 7 22 5-15 3 5h5',
  tiles: 'M4 23h7v-7h12V9h7M4 20l3 3-3 3m23-20 3 3-3 3M14 16l3-3 3 3-3 3z',
};
const outcomes = { success: 'Splněno', fail: 'Nezdařilo se', cancel: 'Přerušeno' };
const time = ms => (ms / 1000).toFixed(1).replace('.', ',') + ' s';
function resultText(run) {
  const n = run.mistakes;
  return time(run.ms) + ' · ' + (n === 0 ? 'bez chyb' : n + (n === 1 ? ' chyba' : n < 5 ? ' chyby' : ' chyb'));
}

function button(text, fn, cls = 'ghost') {
  const b = el('button', 'atc-btn ' + cls, text);
  b.type = 'button';
  b.addEventListener('click', () => fn(b));
  return b;
}

function choices(label, entries, change) {
  const group = el('div', 'prc-group');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', label);
  for (const [value, text] of entries) {
    const b = button(text, () => change(value));
    b.setAttribute('aria-label', label + ' ' + text);
    b.value = value;
    group.append(b);
  }
  return group;
}

export function showBench(session, play, close, message = '') {
  const title = 'Trénink zámků';
  const panel = makePanel({ title, onClose() {
    unsubscribe();
    window.removeEventListener('keydown', keys, true);
    panel.root.remove();
    close();
  } });
  const { root, card, body, sub } = panel;
  root.classList.add('atc-practice');
  root.lang = 'cs';
  card.setAttribute('aria-label', title);
  sub.textContent = 'Premium';
  const options = el('div', 'prc-options');
  const modes = choices('Minihra', [['lock', 'Dveře'], ['start', 'Startér']], mode => {
    session.choose(mode, session.tier);
    draw();
  });
  const tiers = choices('Třída', [1, 2, 3, 4, 5].map(i => [i, String(i)]), tier => {
    session.choose(session.phase, tier);
    draw();
  });
  options.append(modes, el('span', '', 'Třída'), tiers);
  const details = el('div', 'prc-details');
  const lesson = el('div', 'prc-lesson');
  lesson.setAttribute('aria-live', 'polite');
  const figure = el('span', 'prc-figure');
  const name = el('h3');
  const steps = el('span', 'prc-steps');
  const guide = el('p');
  lesson.append(figure, name, steps, guide);
  const status = el('div', 'prc-report');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-atomic', 'true');
  details.append(lesson, status);
  const actions = el('div', 'prc-actions');
  const reset = button('Vynulovat vše', () => {
    session.reset();
    draw('Výsledky všech tříd jsou smazané.');
    modes.firstElementChild.focus();
  });
  reset.title = 'Vynulovat výsledky obou miniher a všech tříd';
  const repeat = button('Zopakovat', b => play(true, b));
  repeat.title = 'Stejné zadání od začátku';
  const start = button('', b => play(false, b), 'prc-start');
  actions.append(reset, repeat, start);
  body.append(options, details,
    el('p', 'prc-note', 'Trénink nemění auta ani výbavu. Nezískáš peníze ani XP. Výsledky platí jen v této hře.'),
    actions);

  function access({ active, ready }) {
    repeat.hidden = !active || !session.score;
    start.disabled = !ready;
    start.textContent = !ready ? 'Premium neověřeno' : !active ? 'Trénink s Premium' :
      session.score ? 'Nové zadání' : 'Spustit trénink';
  }
  function draw(notice) {
    const { phase, tier, score } = session;
    const info = exercise(phase, tier);
    for (const b of modes.children) b.setAttribute('aria-pressed', b.value === phase);
    for (const b of tiers.children) b.setAttribute('aria-pressed', Number(b.value) === tier);
    figure.innerHTML = `<svg viewBox="0 0 34 34" aria-hidden="true" fill="none" stroke="currentColor"
      stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="${diagrams[info.symbol]}"/></svg>`;
    name.textContent = info.name;
    steps.textContent = info.steps + (info.steps < 5 ? ' kroky' : ' kroků');
    guide.textContent = info.help;
    status.replaceChildren();
    if (notice) status.append(el('strong', '', notice));
    else if (!score) {
      status.append(el('strong', '', 'Třída ' + tier + ' z 5'),
        el('span', '', 'Po pokusu tu uvidíš čas a počet chyb. Chyby můžeš opravovat bez omezení.'));
    } else {
      const { last, best, completed } = score;
      status.append(el('strong', '', outcomes[last.outcome]), el('span', '', resultText(last)));
      if (best) status.append(el('small', '', 'Nejlepší · ' + resultText(best)),
        el('small', '', 'Dokončeno ' + completed + '×'));
    }
    reset.disabled = !session.hasScores;
    access(premiumStatus());
  }
  function keys(event) {
    // Keep game shortcuts out of the street even after a tap on plain text.
    if (event.key === 'Escape' || event.target?.closest?.('dialog[open]')) return;
    event.stopPropagation();
    if (event.key !== 'Tab') return;
    const list = [...card.querySelectorAll('button:enabled:not([hidden])')];
    const i = list.indexOf(document.activeElement);
    event.preventDefault();
    const from = i < 0 && event.shiftKey ? 0 : i;
    list[(from + (event.shiftKey ? -1 : 1) + list.length) % list.length].focus();
  }
  const unsubscribe = onPremiumChange(access);
  draw(message);
  panel.open();
  window.addEventListener('keydown', keys, true);
  (session.score && !start.disabled ? start : modes.querySelector('[aria-pressed=true]')).focus({ preventScroll: true });
  return panel;
}
