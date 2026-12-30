import { el } from '../../panel.js';
import { DOG_TINTS } from '../../pedprops.js';
import { offerPremium } from '../offers.js';
import { breeds, coats } from './model.js';
import './screen.css';

const hex = n => '#' + n.toString(16).padStart(6, '0');
const status = { home: 'Čeká doma', wait: 'Čeká na místě', follow: 'Jde s tebou' };

function button(title, run, cls = 'ph-secondary') {
  const b = el('button', cls, title);
  b.type = 'button';
  b.addEventListener('click', run);
  return b;
}

function portrait(breed, tint) {
  const mark = el('span', 'pet-portrait');
  mark.setAttribute('aria-hidden', 'true');
  mark.style.color = hex(tint);
  const ear = {
    large: 'M15 31Q6 -4 13 3L34 21Z',
    low: 'M25 21Q6 14 4 41Q2 68 18 55L26 32Z',
    small: 'M26 21Q4 7 8 24L12 36Z',
    medium: 'M22 18Q-1 14 9 28L14 34Z',
  }[breed];
  // Fixed paths only. Names and addresses always go through textContent.
  mark.innerHTML = `<svg viewBox="0 0 72 72" fill="currentColor">
    <path d="${ear}"/><path d="${ear}" transform="translate(72) scale(-1 1)"/>
    <path d="M22 48h28l9 24H13Z"/>
    <path fill="#164b49" d="M19 54q17 8 34 0l1 7q-18 7-36 0Z"/>
    <circle cx="36" cy="64" r="4" fill="#ffd47f"/>
    <rect x="14" y="16" width="44" height="41" rx="${breed === 'medium' ? 13 : 20}"/>
    <path fill="#fff3df" d="M34 22Q27 40 23 43C15 60 57 60 49 43Q45 40 38 22Z"/>
    <path fill="#f58983" d="M32 50h8v4a4 4 0 0 1-8 0Z"/>
    <g fill="#201918" stroke="#fff3df" stroke-width="1">
      <circle cx="25" cy="34" r="3.3"/><circle cx="47" cy="34" r="3.3"/>
    </g>
    <path fill="#201918" d="M30 43q6-5 12 0q-6 10-12 0Z"/>
    <path d="M28 49q4 5 8-2 4 7 8 2" fill="none" stroke="#201918" stroke-width="2" stroke-linecap="round"/>
  </svg>`;
  return mark;
}

function options(box, title, values, selected, pick) {
  const field = el('fieldset');
  const label = el('legend', '', title);
  field.append(label);
  const grid = el('div', 'pet-options');
  for (const [value, text, tint] of values) {
    const b = button(tint ? '' : text, () => {
      pick(value);
      if (tint) label.textContent = title + ' · ' + text;
      for (const item of grid.children) item.setAttribute('aria-pressed', String(item === b));
    }, 'pet-choice');
    b.setAttribute('aria-pressed', String(value === selected));
    if (tint) {
      grid.classList.add('pet-coats');
      b.title = text;
      b.setAttribute('aria-label', text);
      b.style.setProperty('--coat', hex(tint));
      if (selected === value) label.textContent = title + ' · ' + text;
    }
    grid.append(b);
  }
  field.append(grid);
  box.append(field);
}

export function petScreen(dog) {
  let root, previous, editing, notice, draft, open = false;
  const screen = {
    title: 'Můj pes',
    build(body) {
      root = el('section', 'pet-app');
      body.append(root);
      screen.enter();
    },
    enter() {
      open = true;
      previous = null;
      editing = false;
      notice = '';
      draft = { breed: 'small', tint: DOG_TINTS[2], name: '' };
    },
    leave() { open = false; },
    refresh() {
      if (!open) return;
      const v = dog.view();
      const key = JSON.stringify([v.pet, v.mode, v.note, v.home?.id, v.premium, v.ready, v.busy, v.loading, v.error, editing, notice]);
      if (key === previous) return;
      const focus = root.contains(document.activeElement);
      previous = key;
      root.replaceChildren();
      if (v.error) return root.append(el('p', '', v.error));

      const { pet, home, mode, premium, busy, ready } = v;
      const pick = pet ?? draft;
      const card = el('div', 'pet-card');
      const info = el('div');
      info.append(el('small', '', pet ? breeds[pet.breed] : 'Můj pes'),
        el('h3', '', pet?.name ?? 'Vyber si parťáka'),
        el('p', '', pet ? status[mode] : 'Na procházky po městě'));
      card.append(info, portrait(pick.breed, pick.tint));
      root.append(card);
      if (home) root.append(el('p', 'pet-place', 'Domov · ' + (home.address || home.name)));
      const feedback = el('p', 'pet-feedback', notice || v.note);
      feedback.setAttribute('role', 'status');
      root.append(feedback);

      function redraw(message = '') {
        notice = message;
        screen.refresh();
      }
      async function act(action) {
        const problem = await dog.command(action);
        if (open) redraw(problem);
      }
      if (!pet) {
        const update = () => card.lastChild.replaceWith(portrait(draft.breed, draft.tint));
        options(root, 'Typ psa', Object.entries(breeds), draft.breed, key => { draft.breed = key; update(); });
        options(root, 'Odstín srsti', DOG_TINTS.map((t, i) => [t, coats[i], t]), draft.tint,
          tint => { draft.tint = tint; update(); });
      }
      if (!premium || !home || busy) {
        const explanation = busy ? 'Ke psovi se můžeš vrátit po skončení akce.'
          : !ready ? 'Teď nelze ověřit Premium. Uložené údaje zůstanou v bezpečí.'
          : !premium ? pet ? 'Pes zůstává uložený. Po obnovení Premium můžete zase ven.'
            : 'S Premium můžeš mít doma jednoho psa, pojmenovat ho a brát ho ven.'
          : 'Nejdřív si v aplikaci Reality zvol vlastní domov.';
        root.append(el('p', '', explanation));
        if (!premium && ready && !busy && mode === 'home') {
          root.append(button('O Premium', e => {
            const now = dog.view();
            if (now.ready && !now.premium && !now.busy)
              void offerPremium('pets', { source: 'phone', anchor: e.currentTarget });
          }));
        }
      } else if (!pet || editing) {
        const form = el('form');
        const label = el('label', '', 'Jméno psa');
        const name = el('input');
        name.type = 'text';
        name.autocomplete = 'off';
        name.placeholder = 'Třeba Max';
        name.maxLength = 20;
        name.value = draft.name;
        name.addEventListener('input', () => {
          draft.name = name.value;
          name.removeAttribute('aria-invalid');
          feedback.textContent = '';
        });
        name.addEventListener('keydown', e => {
          if (e.key !== 'Tab' && e.key !== 'Escape') e.stopPropagation();
        });
        label.append(name);
        const submit = el('button', 'ph-primary', pet ? 'Uložit jméno' : 'Vzít si psa');
        submit.type = 'submit';
        if (!pet) form.append(el('p', 'pet-help', 'Vzhled vybíráš jednou pro tento profil na tomto zařízení. Jméno můžeš změnit.'));
        form.append(label, feedback, submit);
        if (pet) form.append(button('Zrušit', () => { editing = false; redraw(); }));
        form.addEventListener('submit', e => {
          e.preventDefault();
          const problem = dog.save(pet ? { name: name.value } : { ...draft, name: name.value });
          if (problem) {
            feedback.textContent = problem;
            name.setAttribute('aria-invalid', 'true');
            name.focus();
            feedback.scrollIntoView({ block: 'nearest' });
            return;
          }
          editing = false;
          redraw();
        });
        root.append(form);
      } else {
        const following = mode === 'follow';
        const call = button(v.loading ? 'Pes je na cestě…' : following ? 'Zůstaň' : mode === 'wait' ? 'Ke mně' : 'Přivolat psa',
          () => act(following ? 'wait' : 'call'), 'ph-primary');
        call.disabled = v.loading;
        root.append(call);
        if (mode === 'home') root.append(el('p', 'pet-help', 'Přivolej psa na volné místo. Když nastoupíš do auta, vrátí se domů.'));
        if (mode === 'wait') root.append(el('p', 'pet-help', 'Když se vzdálíš přes 24 metrů, pes se vrátí domů.'));
      }
      if (pet && mode !== 'home' && (!editing || !premium || !home || busy))
        root.append(button('Poslat domů', () => act('home')));
      if (pet && premium && home && !editing && !busy && !v.loading)
        root.append(button('Přejmenovat', () => { editing = true; draft.name = pet.name; redraw(); }));
      if (focus) root.querySelector('input, .ph-primary:enabled, .ph-secondary')?.focus({ preventScroll: true });
    },
  };
  return screen;
}
