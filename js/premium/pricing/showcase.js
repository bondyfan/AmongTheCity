import { el } from '../../panel.js';
import { icon } from '../../welcome/premium/icons.js';
import { offerCopy } from '../offers/catalog.js';
import { groups, previewIndex } from './features.js';
import { illustration } from './scenes.js';
import { emblem } from './symbols.js';

function control(cls, label, glyph) {
  const button = el('button', 'premium-' + cls);
  button.type = 'button';
  button.setAttribute('aria-label', label);
  button.innerHTML = glyph;
  return button;
}

// Preserve the action the player came from (e.g. choosing a plate or paint)
// even after browsing other topics. Never display a caller-supplied string.
function contextual(item, feature, source) {
  if (item.id !== feature) return item;
  const specific = offerCopy(feature, source);
  if (!specific || specific === offerCopy(feature)) return item;
  const art = feature === 'travel' ? 'home' : item.art;
  return { ...item, title: specific.title, description: specific.benefit, hint: item.title, art };
}

export function showcase(feature, source) {
  const section = el('section', 'premium-preview');
  section.setAttribute('aria-label', 'Výhody Premium');
  const topics = el('div', 'premium-topics');
  topics.setAttribute('role', 'group');
  topics.setAttribute('aria-label', 'Témata');
  const body = el('div', 'premium-body');
  const list = el('div', 'premium-list');
  list.dataset.scroll = 'premium';
  list.setAttribute('role', 'group');
  list.setAttribute('aria-label', 'Výběr výhody');
  const detail = el('div', 'premium-detail');
  const picture = el('div', 'premium-art');
  const nav = el('div', 'premium-navigation');
  const picker = el('label', 'premium-picker');
  picker.title = 'Vybrat ze všech výhod';
  const select = el('select');
  select.setAttribute('aria-label', 'Vybrat ze všech výhod');
  const count = el('span');
  count.setAttribute('aria-hidden', 'true');
  picker.innerHTML = icon('more');
  picker.prepend(count);
  picker.append(select);
  const previous = control('prev', 'Předchozí výhoda', icon('more'));
  const next = control('next', 'Další výhoda', icon('more'));
  nav.append(picker, previous, next);
  const copy = el('div', 'premium-description');
  copy.setAttribute('aria-live', 'polite');
  copy.setAttribute('aria-atomic', 'true');
  const title = el('h3');
  const description = el('p');
  copy.append(title, description);
  detail.append(picture, nav, copy);
  body.append(list, detail);
  section.append(body);

  const items = [];
  const buttons = [];
  for (const group of groups) {
    const topic = el('button', 'premium-topic', group.name);
    topic.type = 'button';
    topic.setAttribute('aria-label', group.name);
    topic.append(el('small', '', group.items.length));
    const first = items.length;
    topic.onclick = () => display(first);
    buttons.push(topic);
    topics.append(topic);
    const options = el('optgroup');
    options.label = group.name;
    select.append(options);
    for (const entry of group.items) {
      const item = contextual(entry, feature, source);
      const index = items.length;
      const button = el('button', 'premium-benefit');
      button.type = 'button';
      button.dataset.feature = item.id;
      button.setAttribute('aria-label', item.title);
      button.setAttribute('aria-description', item.hint);
      const label = el('span', '', item.title);
      label.append(el('small', '', item.hint));
      button.innerHTML = emblem(item.id) + icon('more');
      button.firstChild.after(label);
      button.onclick = () => display(index);
      list.append(button);
      options.append(el('option', '', item.title));
      items.push({ item, topic, button });
    }
  }

  function display(index) {
    index = (index + items.length) % items.length;
    const { item, topic, button } = items[index];
    select.selectedIndex = index;
    count.textContent = (index + 1) + ' / ' + items.length;
    for (const t of buttons) t.setAttribute('aria-pressed', t === topic);
    for (const entry of items) {
      entry.button.hidden = entry.topic !== topic;
      entry.button.setAttribute('aria-pressed', entry.button === button);
    }
    title.textContent = item.title;
    description.textContent = item.description;
    picture.innerHTML = illustration(item.art);
    // Keep the modal, its host and the game camera still when changing pages.
    if (section.isConnected) {
      const dy = button.getBoundingClientRect().top - list.getBoundingClientRect().top;
      if (dy < 0) list.scrollTop += dy;
      else if (dy + button.offsetHeight > list.clientHeight)
        list.scrollTop += dy + button.offsetHeight - list.clientHeight;
      detail.scrollTop = 0;
    }
  }
  select.onchange = () => display(select.selectedIndex);
  previous.onclick = () => display(select.selectedIndex - 1);
  next.onclick = () => display(select.selectedIndex + 1);
  display(previewIndex(feature));
  return { topics, section };
}
