import { el } from '../../panel.js';
import { titleLimit, descriptionLimit, proposal } from './model.js';

const paths = {
  heart: 'M12 21 3.8 13C-1 8 3 2 7.5 3.9Q10 4 12 7q2-3 4.5-3.1C21 2 25 8 20.2 13Z',
  idea: 'M9 17c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9ZM10 21h4',
  bug: 'M6 4h12l4 4v8l-4 4H6l-4-4V8ZM12 8v5m0 3v.2',
  refresh: 'M20 5v6h-6m6 0a8 8 0 1 0-2 7',
  add: 'M5 12h14M12 5v14',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3m-4 4v3',
  chat: 'M3 4h18v13H9l-5 4v-4H3zM7 9h10m-10 4h6',
};

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  const path = document.createElementNS(svg.namespaceURI,'path');
  path.setAttribute('d',paths[name]);
  svg.append(path);
  return svg;
}

export function button(cls, text, action) {
  const b = el('button', 'fb-' + cls, text);
  b.type = 'button';
  b.onclick = action;
  return b;
}

const dates = new Intl.DateTimeFormat('cs-CZ', {day:'numeric', month:'numeric', year:'numeric'});

export function card(item, vote) {
  const row = el('li', 'fb-post');
  const tag = el('span', 'fb-tag fb-' + item.category, item.category === 'idea' ? 'Nápad' : 'Chyba');
  tag.prepend(icon(item.category));
  const meta = el('div', 'fb-meta');
  meta.append(tag, el('time', '', dates.format(item.created)));
  const copy = el('div');
  copy.append(meta, el('h3', '', item.title), el('p', '', item.description));
  const like = button('like', String(item.votes), () => vote({op:'like', id:item.id, liked:!item.liked}));
  like.prepend(icon('heart'));
  like.setAttribute('aria-pressed', String(item.liked));
  like.title = item.liked ? 'Odebrat hlas' : 'Dát hlas';
  like.setAttribute('aria-label', like.title + ' pro „' + item.title + '“. Počet hlasů ' + item.votes);
  row.append(copy, like);
  return row;
}

export const invalid = 'Titulek musí mít 3 až 80 znaků a popis 5 až 600 znaků. Vynech e-mail a identifikátory účtů.';

export function composer(publish, cancel, notify) {
  const form = el('form','fb-form');
  const group = el('div','fb-categories');
  group.setAttribute('role','group');
  group.setAttribute('aria-label','Kategorie');
  let category;
  const title = el('input'), description = el('textarea');
  function choose(value) {
    category = value;
    for (const option of group.children) option.setAttribute('aria-pressed',String(option.value === value));
    title.placeholder = value === 'idea' ? 'Co ve hře chybí?' : 'Co nefunguje?';
    description.placeholder = value === 'idea' ? 'Jak by to fungovalo a proč by se ti to hodilo?' :
      'Kde se chyba objevila? Jak ji můžeme zopakovat?';
  }
  const kind = (value, label) => {
    const b = button(value, label, () => choose(value));
    b.value = value;
    b.prepend(icon(value));
    return b;
  };
  group.append(kind('idea','Nápad'), kind('bug','Chyba'));
  choose('idea');
  function field(text, control, min, max) {
    const label = el('label','',text);
    const count = el('small');
    label.append(count, control);
    control.required = true;
    control.autocomplete = 'off';
    control.minLength = min;
    control.maxLength = max;
    control.oninput = () => { count.textContent = control.value.length + ' / ' + max; };
    control.oninput();
    return label;
  }
  const submit = button('primary', 'Zveřejnit návrh');
  submit.type = 'submit';
  const actions = el('div','fb-actions');
  actions.append(button('cancel', 'Zpět', cancel), submit);
  form.append(group, field('Titulek', title, 3, titleLimit), field('Popis a důvod', description, 5, descriptionLimit),
    el('p','','Text uvidí všichni přihlášení hráči. Nepiš do něj osobní údaje.'), actions);
  form.onsubmit = e => {
    e.preventDefault();
    const data = proposal({category, title:title.value, description:description.value});
    if (data) publish(data);
    else notify(invalid);
  };
  return { form, reset() {
    form.reset();
    choose('idea');
    title.oninput();
    description.oninput();
  }};
}
