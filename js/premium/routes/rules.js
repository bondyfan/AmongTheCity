import { el } from '../../panel.js';
import { field } from './controls.js';
import { CARS, WEATHER } from './validation.js';

const hours = Array.from({length:24}, (_,i) => String(i).padStart(2,'0') + ':00');
const yesNo = { true:'Zapnuto', false:'Vypnuto' };
const fields = [
  ['car','Auto',CARS],
  ['weather','Počasí',WEATHER],
  ['hour','Start v místním čase', { ...hours, null:'Podle světa' }],
  ['traffic','Provoz',yesNo],
  ['police','Policie',yesNo],
];

export function rulesForm(draft, canEdit) {
  const form = el('section', 'rt-settings');
  const name = el('input');
  name.type = 'text';
  name.maxLength = 48;
  name.autocomplete = 'off';
  name.placeholder = 'Např. Večer u Labe';
  name.value = draft.name;
  name.addEventListener('input', () => {
    if (canEdit()) draft.name = name.value;
    else name.value = draft.name;
  });
  form.append(field('Název trasy', name));
  for (const [key,label,values] of fields) {
    const select = el('select');
    for (const [value,text] of Object.entries(values)) select.add(new Option(text,value));
    select.value = String(draft.rules[key]);
    select.addEventListener('change', () => {
      if (!canEdit()) { select.value = String(draft.rules[key]); return; }
      const value = select.value;
      if (key === 'hour') draft.rules.hour = value === 'null' ? null : Number(value);
      else if (values === yesNo) draft.rules[key] = value === 'true';
      else draft.rules[key] = value;
    });
    form.append(field(label,select));
  }
  return { form, name };
}

export function rulesPreview(rules) {
  const list = el('dl', 'rt-settings');
  for (const [key,label,values] of fields) {
    const row = el('div');
    row.append(el('dt', '', label), el('dd', '', values[rules[key]]));
    list.append(row);
  }
  return list;
}
