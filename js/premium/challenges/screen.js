import { el } from '../../panel.js';
import { summary } from '../routes/controls.js';
import { CARS, WEATHER } from '../routes/validation.js';
import { formatTime } from './race.js';
import { worldMatches } from './session.js';

function field(label, value) {
  const title = el('label', '', label), input = el('input');
  input.type = 'text';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.value = value;
  input.maxLength = 1024;
  input.addEventListener('keydown', e => {
    if (!['Tab', 'Escape'].includes(e.key)) e.stopPropagation();
  });
  title.append(input);
  return { title, input };
}

function routeCard(item) {
  const { route, ghost, result, best } = item, r = route.rules;
  const card = el('section', 'ch-card');
  const weather = r.weather === 'auto' ? 'Počasí světa' : WEATHER[r.weather];
  const hour = r.hour === null ? 'čas světa' : String(r.hour).padStart(2, '0') + ':00';
  const details = el('details'), list = el('ol');
  route.points.forEach((p, index) => {
    const gate = !index ? 'Start' : index === route.points.length - 1 ? 'Cíl' : 'Kontrola ' + index;
    list.append(el('li', '', gate + ' · X ' + Math.round(p.x) + ', Z ' + Math.round(p.z)));
  });
  details.append(el('summary', '', 'Body trasy'), list);
  card.append(el('small', '', item.id ? 'Přijatá výzva · zdarma' : 'Moje trasa'),
    el('h3', '', route.name), el('p', '', summary(route.points)),
    el('p', '', CARS[r.car] + ' · ' + weather + ' · ' + hour),
    el('p', '', (r.traffic ? 'S provozem' : 'Bez provozu') + ' · ' + (r.police ? 's policií' : 'bez policie')), details);
  if (ghost) card.append(el('p', '', 'Duch soupeře · ' + formatTime(ghost.ms)));
  if (best) card.append(el('p', '', 'Osobní rekord · ' + formatTime(best.ms)));
  if (result) card.append(el('p', 'ch-result', result));
  return card;
}

export function drawScreen(root, state, actions) {
  const { entries, selected: item, running, message, pending, room } = state;
  const box = el('div', 'ch-screen'), note = text => box.append(el('p', '', text));
  const status = el('div', '', message);
  status.setAttribute('role', 'status');
  const button = (text, fn, primary = false) => {
    const b = el('button', primary ? 'ph-primary' : 'ph-secondary', text);
    b.type = 'button';
    b.disabled = pending;
    b.addEventListener('click', fn);
    box.append(b);
  };
  if (!item) {
    box.append(el('h3', '', 'Závod s přáteli'));
    note('S pozvánkou jedeš zdarma. Na čas se podíváš před startem.');
    for (const entry of entries) {
      button(entry.roomId ? 'Výzva od hostitele' : 'Otevřít přijatý odkaz', () => actions.receive(entry), true);
      button('Odmítnout', () => actions.dismiss(entry));
    }
    const { input, title } = field('Odkaz nebo kód výzvy', state.input);
    input.placeholder = 'Vlož odkaz';
    input.disabled = pending;
    input.addEventListener('input', () => actions.edit(input.value));
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); actions.receive(); }
    });
    box.append(title);
    button('Načíst výzvu', () => actions.receive(), true);
    box.append(status);
    button('Zpět na Trasy', actions.routes);
  } else if (running) {
    box.append(routeCard(item));
    note('Zavři mobil a pokračuj podle navigace.');
    button('Ukončit výzvu', actions.stop);
  } else {
    box.append(routeCard(item), status);
    if (worldMatches(item.route, room)) {
      note('Za volantem dojeď na start a na 3 sekundy zastav. Projeď body v pořadí do hodiny.');
      button(item.ghost ? 'Závodit s duchem' : 'Jet na čas', () => actions.start(item.ghost), true);
      if (item.best) button('Jet proti svému času', () => actions.start(item.best));
    } else {
      note('Pro tuto trasu potřebuješ soukromý svět se stejnými pravidly.');
      button('Otevřít Světy', actions.rooms, true);
    }
    if (!item.id || item.best) {
      box.append(el('div', 'ch-separator'));
      note('Testovací sdílení · odkaz platí nejvýš 24 hodin a zanikne při restartu serveru. Každý s odkazem uvidí trasu a přiloženou jízdu.');
      if (item.best) button('Sdílet můj nejlepší čas s duchem', () => actions.share(item.best));
      if (!item.id) button('Sdílet jen trasu', () => actions.share(null));
    }
    if (item.shared) {
      const { input, title } = field(item.shared.ghost ? 'Odkaz s duchem' : 'Odkaz na trasu', item.shared.link);
      input.readOnly = true;
      input.addEventListener('focus', () => input.select());
      box.append(title);
      button('Kopírovat odkaz', async () => {
        try {
          await navigator.clipboard.writeText(input.value);
          status.textContent = 'Odkaz je ve schránce.';
        } catch {
          input.focus();
          input.select();
          status.textContent = 'Zkopíruj označený odkaz ručně.';
        }
      }, true);
      if (room?.isHost && worldMatches(item.route, room)) button('Pozvat hráče ve světě', actions.invite);
    }
    button(entries.length ? 'Další pozvánky (' + entries.length + ')' : 'Přijaté výzvy', actions.back);
    button('Zpět na Trasy', actions.routes);
  }
  const focused = root.contains(document.activeElement);
  root.replaceChildren(box);
  if (focused) {
    const target = status.textContent && !running ? status : box;
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
    if (target === status) status.scrollIntoView({ block: 'nearest' });
  }
}
