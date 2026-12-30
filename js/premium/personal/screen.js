import { el } from '../../panel.js';
import { icon } from '../../welcome/premium/icons.js';
import { ACHIEVEMENTS } from '../../progress.js';
import { STATIONS } from '../../carradio.js';
import { initAudio } from '../../audio.js';
import { premiumStatus } from '../access.js';
import { offerPremium } from '../offers.js';
import { canTune, displayPins, rings, themes, tune, walls } from './model.js';
import { ringtone } from './ring.js';
import './personal.css';

function button(label, action, cls = '') {
  const b = el('button', cls, label);
  b.type = 'button';
  b.addEventListener('click', () => action(b));
  return b;
}
function trophy() {
  const mark = el('span', 'pp-trophy');
  mark.innerHTML = icon('trophy');
  return mark;
}
const pressed = (b, state) => b.setAttribute('aria-pressed', String(state));
const tabs = ['Profil', 'Telefon', 'Rádio'];
const status = { live: 'Živě', retry: 'Výpadek', silent: 'Bez zvuku', loading: 'Ladím…', blocked: 'Přehrávání blokováno' };

export function profileScreen(ctx, prefs, apply) {
  let tab = 0, last, preview, body, cover, pages, panel, note, saved, field, draft;
  let savedUntil = 0;
  const owns = () => ctx.phone.isOpen && ctx.phone.screen === screen && prefs.current();
  function stopPreview() {
    preview?.stop();
    preview = null;
  }
  function feedback(message = '', success = false) {
    savedUntil = success ? performance.now() + 2800 : 0;
    saved.textContent = success ? 'Uloženo' : '';
    note.textContent = message;
  }
  function change(key, choice, anchor) {
    if (!owns()) return;
    const message = prefs.change(key, choice);
    if (message === 'premium') {
      const ready = premiumStatus().ready;
      feedback(ready ? 'Pro tuto úpravu potřebuješ Premium.' : 'Premium teď nelze ověřit.');
      if (ready && !ctx.isBusy()) void offerPremium('personal', { source: 'phone/' + key, anchor });
      return;
    }
    if (key === 'motto' && !message) draft = undefined;
    apply();
    feedback(message, !message);
    refresh();
  }

  function header(profile, pins, count) {
    const name = profile.name || ctx.account()?.character?.name || 'Moje postava';
    const copy = el('div', 'pp-identity');
    copy.append(el('strong', '', name), el('small', '', prefs.value.motto ||
      Math.floor(profile.driveM / 1000) + ' km za volantem · Objevená místa ' + profile.districts));
    const badge = el('span', 'pp-initial', Array.from(name)[0].toLocaleUpperCase('cs'));
    badge.setAttribute('aria-hidden', 'true');
    const shelf = el('div', 'pp-shelf');
    for (const id of pins) {
      const item = el('span');
      item.append(trophy(), ACHIEVEMENTS.find(a => a.id === id).name);
      shelf.append(item);
    }
    if (!pins.length) shelf.append(el('small', '', count ? 'Vyber odznaky do vitríny.' : 'První odznak získáš třeba za 300 m pěšky.'));
    cover.replaceChildren(badge, copy, shelf);
  }

  function profileTab(profile, pins, count, active) {
    const label = el('label', 'pp-field', 'Moje motto');
    const input = field = el('input');
    input.type = 'text';
    input.maxLength = 42;
    input.placeholder = 'Pár slov o sobě';
    input.autocomplete = 'off';
    input.value = draft ?? prefs.value.motto;
    input.addEventListener('input', () => { draft = input.value; });
    const save = button('Uložit', b => change('motto', input.value, b), 'pp-save');
    input.addEventListener('keydown', e => {
      if (e.key !== 'Tab') e.stopPropagation();
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); save.click(); }
    });
    label.append(input);
    panel.append(label, save);
    const heading = el('h3', '', 'Vitrína · ' + count + ' / ' + ACHIEVEMENTS.length);
    panel.append(heading, el('p', '', active ? 'Vystav si na profilu až tři získané odznaky.'
      : 'Odznaky získáváš hraním zdarma. S Premium si upravíš motto a vybereš až tři do vitríny.'));
    for (const award of ACHIEVEMENTS) {
      const earned = !!profile.unlocked[award.id];
      const row = button('', b => change('pins', award.id, b), 'pp-row');
      row.disabled = !earned;
      if (earned) pressed(row, pins.includes(award.id));
      const info = el('span', 'pp-copy');
      info.append(el('strong', '', award.name), el('small', '', award.desc));
      row.append(trophy(), info, el('span', 'pp-mark', !earned ? 'Zamčeno' : pins.includes(award.id) ? 'Vystaveno' : 'Vystavit'));
      row.dataset.pin = award.id;
      panel.append(row);
    }
  }

  function phoneTab(active) {
    if (!active) panel.append(el('p', '', 'Máta, Náplavka, Klasika i tichý režim jsou zdarma. Další volby uložíš s Premium.'));
    for (const [label, key, choices] of [['Motiv', 'theme', themes], ['Tapeta', 'wall', walls]]) {
      panel.append(el('h3', '', label));
      const list = el('div', 'pp-choices');
      for (const [id, title] of Object.entries(choices)) {
        const b = button(title, anchor => change(key, id, anchor), 'pp-choice');
        const sample = el('i');
        sample.dataset[key] = id;
        b.prepend(sample);
        pressed(b, id === prefs.value[key]);
        list.append(b);
      }
      panel.append(list);
    }
    panel.append(el('h3', '', 'Vyzvánění'));
    for (const [id, title] of Object.entries(rings)) {
      const row = el('div', 'pp-sound');
      const set = button(title, b => {
        stopPreview();
        change('ring', id, b);
      });
      set.setAttribute('aria-label', title);
      pressed(set, id === prefs.value.ring);
      row.append(set);
      if (id !== 'quiet') {
        const listen = button('Poslech', () => {
          if (!owns()) return;
          stopPreview();
          initAudio();
          preview = ringtone(id, false);
        }, 'pp-listen');
        listen.setAttribute('aria-label', 'Poslechnout vyzvánění ' + title);
        row.append(listen);
      }
      panel.append(row);
    }
  }

  function radioTab(active, driving) {
    const { favorites } = prefs.value;
    panel.append(el('h3', '', 'Autorádio'), el('p', '', driving
      ? 'Klepnutím na název přeladíš rádio v autě.' : 'Stanici můžeš naladit za volantem auta.'));
    if (!active) panel.append(el('p', '', 'Poslech je zdarma. S Premium přidáš stanice mezi oblíbené.'));
    const favorite = s => favorites.includes(s.name);
    for (const saved of [true, false]) {
      const rows = STATIONS.filter(s => favorite(s) === saved);
      if (!rows.length) continue;
      panel.append(el('h3', '', saved ? 'Oblíbené' : favorites.length ? 'Další stanice' : 'Všechny stanice'));
      for (const { name } of rows) {
        const row = el('div', 'pp-sound');
        const on = driving && ctx.radio.car === ctx.game.car && ctx.radio.station?.name === name;
        const select = button(name, () => {
          if (!owns() || !canTune(ctx)) return;
          initAudio();
          tune(ctx, name);
          feedback();
          refresh();
        });
        select.disabled = !driving;
        select.dataset.station = name;
        if (on) select.append(el('small', '', status[ctx.radio.status] || 'Naladěno'));
        pressed(select, on);
        const star = button(saved ? '★' : '☆', b => change('favorites', name, b), 'pp-star');
        star.setAttribute('aria-label', 'Oblíbená stanice ' + name);
        star.dataset.favorite = name;
        pressed(star, saved);
        row.append(select, star);
        panel.append(row);
      }
    }
  }

  function refresh() {
    if (!owns()) return;
    if (savedUntil && performance.now() >= savedUntil) feedback();
    const { active } = premiumStatus();
    const profile = ctx.career.phoneProfile();
    const driving = tab === 2 && canTune(ctx);
    const stamp = JSON.stringify([tab, active, prefs.value, profile.name, profile.unlocked,
      Math.floor(profile.driveM / 1000), profile.districts, driving,
      driving && ctx.radio.station?.name, driving && ctx.radio.status, driving && ctx.radio.car === ctx.game.car]);
    if (stamp === last) return;
    last = stamp;
    const focused = document.activeElement;
    const restore = panel.contains(focused);
    const at = restore ? Array.from(panel.querySelectorAll('button,input')).indexOf(focused) : -1;
    const start = field && focused === field ? field.selectionStart : null;
    const end = field && focused === field ? field.selectionEnd : null;
    const top = body.scrollTop;
    const pins = displayPins(prefs.value.pins, profile.unlocked);
    const count = ACHIEVEMENTS.filter(a => profile.unlocked[a.id]).length;
    header(profile, pins, count);
    Array.from(pages.children).forEach((b, i) => pressed(b, i === tab));
    panel.replaceChildren();
    field = null;
    if (tab === 0) profileTab(profile, pins, count, active);
    if (tab === 1) phoneTab(active);
    if (tab === 2) radioTab(active, driving);
    if (restore) {
      const items = Array.from(panel.querySelectorAll('button,input'));
      const id = ['favorite', 'station', 'pin'].find(key => focused.dataset[key]);
      const next = id ? items.find(b => b.dataset[id] === focused.dataset[id]) : items[at];
      next?.focus({ preventScroll: true });
      if (start !== null) field?.setSelectionRange(start, end);
    }
    body.scrollTop = top;
  }

  const screen = {
    title: 'Můj profil', refresh, stopPreview,
    build(root) {
      body = root;
      last = null;
      draft = undefined;
      field = null;
      const app = el('div', 'pp-app');
      cover = el('div', 'pp-cover');
      pages = el('div', 'pp-pages');
      pages.setAttribute('role', 'group');
      pages.setAttribute('aria-label', 'Části profilu');
      panel = el('div', 'pp-panel');
      note = el('p', 'pp-status');
      note.setAttribute('role', 'status');
      saved = el('span', 'pp-saved');
      saved.setAttribute('role', 'status');
      tabs.forEach((name, i) => pages.append(button(name, () => {
        if (tab === i || !owns()) return;
        stopPreview();
        tab = i;
        feedback();
        body.scrollTop = 0;
        refresh();
      })));
      app.append(cover, pages, panel);
      root.append(app);
      screen.enter();
    },
    enter() {
      ctx.phone.panel.sub.append(saved);
      ctx.phone.panel.card.append(note);
      document.addEventListener('visibilitychange', stopPreview);
    },
    leave() {
      stopPreview();
      saved.remove();
      note.remove();
      document.removeEventListener('visibilitychange', stopPreview);
    },
  };
  return screen;
}
