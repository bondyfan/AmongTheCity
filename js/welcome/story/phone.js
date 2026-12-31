import { el } from '../../panel.js';
import { chapter, chapters } from './chapters.js';

const parts = [
  ['7A', 'Poslední vlak', 'Kolín před dvěma týdny. Jako táta nemocné holčičky se musíš dostat za Vaškem do Pardubic.'],
  ['7B', 'Pod Kunětickou horou', 'Pokračuj za otce. Vašek čeká na Dražkovické a potřebuje pomoc s jedním autem.'],
];

function heading(label, title) {
  const cover = el('div', 'ph-cover');
  cover.append(el('small', '', label), el('h3', '', title));
  return cover;
}

function objective(number, title, place) {
  const list = el('ol', 'ph-missions');
  const row = el('li'), copy = el('div');
  row.setAttribute('aria-current', 'step');
  copy.append(el('strong', '', title), el('p', '', place));
  row.append(el('span', '', String(number)), copy);
  list.append(row);
  return list;
}

function memories(body, story, button, primary) {
  const { past } = story;
  const n = past.completed;
  if (n < 2) {
    const [label, title, detail] = parts[n];
    if (primary) body.append(heading('Vzpomínka ' + label, title));
    body.append(objective(label, title, detail));
    body.append(el('p','ph-result','Vzpomínku si přehraješ u Vaškovy garáže Na Staré poště. Po návratu budeš mít svoji postavu, auto i peníze.'));
    body.append(button('Navigovat k Vaškově garáži', 'ph-primary', () => past.navigate(n + 1)));
    const known = past.known();
    if (known > n) body.append(button(known === 2 ? 'Přeskočit dohrané vzpomínky' :
      'Přeskočit dohranou část 7A', 'ph-secondary', past.skip));
  } else {
    if (primary) body.append(heading('Pardubice · současnost', 'Zpátky u Vaška'));
    body.append(objective('7', 'Garáž Na Staré poště', 'Poznáš muže, který přinesl kufřík? Promluv s Vaškem.'));
    body.append(button('Navigovat k Vaškovi', 'ph-primary', () => story.navigate('garage')));
  }
}

export function continuation(body, story, button) {
  const { number, through, ending, past } = story;
  const n = number ?? through + 1;
  if (past?.required && !number) memories(body, story, button, true);
  else if (n === 'garage' || n <= 9) {
    const [, title, place] = chapter(n);
    const label = n === 'garage' ? 'Pardubice · současnost' : 'Mise ' + n + ' z 9';
    body.append(heading(label, n === 2 ? 'S Kubou na Dubinu' : 'Špinavý prachy'),
      objective(n === 'garage' ? 7 : n, title, story.hint || place));
    if (number) {
      if (story.ready) body.append(button('Obnovit navigaci', 'ph-primary', story.route));
      body.append(button('Ukončit misi', 'ph-secondary', story.cancel));
      return;
    }
    if (story.available(n)) body.append(button('Navigovat na začátek mise ' + n, 'ph-primary', () => story.navigate(n)));
    else body.append(el('p', 'ph-result', 'Tahle mise zatím není k dispozici.'));
  } else {
    body.append(heading('Příběh dokončen', 'Špinavý prachy'));
    body.append(el('p', 'ph-result', ending === 'betray'
      ? 'Vzal jsi peníze a odjel bez Kuby.' : 'S Kubou jste se vrátili do Pardubic.'));
  }
  if (past && !past.required && !past.returned) {
    const extra = el('details','ph-replays');
    extra.append(el('summary','','Poslední vlak · příběh Mercedesu 017'));
    memories(extra, story, button, false);
    body.append(extra);
  }
  if (through > 3) {
    const replays = el('details', 'ph-replays');
    replays.append(el('summary', '', 'Opakování dokončených misí'));
    replays.append(el('p', 'ph-result', 'Vyber misi pro navigaci. Opakování zahájíš až na místě.'));
    if (ending) replays.append(el('p', 'ph-result', 'Opakování nemění uložený konec ani odměnu.'));
    for (const [id, label] of chapters) {
      if (id > through || !story.available(id)) continue;
      replays.append(button(id + '. ' + label, 'ph-secondary', () => story.navigate(id)));
      if (id !== 7 || !past) continue;
      parts.slice(0, past.completed).forEach(([code, name], i) => {
        replays.append(button(code + '. ' + name, 'ph-secondary', () => past.navigate(i + 1)));
      });
      if (past.returned) replays.append(button('Zpátky u Vaška', 'ph-secondary', () => story.navigate('garage')));
    }
    body.append(replays);
  }
  body.append(el('h3', 'ph-history', 'S Kubou na Dubinu'));
}
