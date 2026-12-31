import { relaxed } from './playrules.js';
import { CLIMATE_ROWS, WORLD_ROWS } from './worldsettings.js';
import { cityView, worldIcon } from './settings-world-art.js';
import { crest, icon } from './welcome/premium/icons.js';

function choices(el, S, [key, title, options], pick, caption = '') {
  const block = el('div', 'sw-field sw-' + key);
  const heading = el('h3', '', title);
  const tip = el('small', '', caption);
  heading.append(tip);
  const group = el('div', 'sw-options');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', title);

  const tiles = options.map(([value, name]) => {
    const art = key === 'season' ? cityView(value) : key === 'weather' ? worldIcon(value) : '';
    const tile = el('button', 'sw-choice', art);
    tile.type = 'button';
    tile.value = String(value);
    tile.setAttribute('aria-label', name);
    tile.append(el('span', '', name));
    if (value === 'auto') tile.append(el('span', 'sw-compact', 'Auto'));
    tile.addEventListener('click', () => {
      if (block.isConnected) pick(key, value);
    });
    group.append(tile);
    return tile;
  });
  group.addEventListener('keydown', event => {
    const index = tiles.indexOf(event.target);
    if (index < 0 || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const step = event.key === 'ArrowLeft' ? -1 : 1;
    const target = tiles[(index + step + tiles.length) % tiles.length];
    target.focus();
    target.click();
  });
  block.append(heading, group);
  function refresh() {
    for (const tile of tiles) {
      const current = tile.value === String(S[key]);
      tile.setAttribute('aria-pressed', String(current));
      tile.tabIndex = current ? 0 : -1;
    }
    if (key === 'weather') tip.textContent = S.weather === 'snow' ? 'Při sněžení je vždy zima.' : '';
  }
  return { block, refresh };
}

export function climatePicker(el, S, pick, solo = false) {
  const section = el('div', 'sw-fields');
  const season = choices(el, S, CLIMATE_ROWS[0], pick, solo ? 'Hra pro jednoho' : '');
  const weather = choices(el, S, CLIMATE_ROWS[1], pick);
  section.append(season.block, weather.block);
  // Keep the named Dev inputs used by the existing capture tools.
  const inputs = [];
  if (!solo) for (const [key, , options] of CLIMATE_ROWS) {
    const select = el('select');
    select.name = key;
    select.hidden = true;
    for (const [value, name] of options) {
      const option = el('option', '', name);
      option.value = value;
      select.append(option);
    }
    select.addEventListener('change', () => {
      if (select.isConnected) pick(key, select.value);
    });
    section.append(select);
    inputs.push([select, key]);
  }
  return { section, refresh() {
    season.refresh();
    weather.refresh();
    for (const [select, key] of inputs) select.value = S[key];
  } };
}

export function policeSwitch(el, S, pick) {
  const police = el('div', 'sw-field sw-police');
  const toggle = el('button', 'sw-toggle');
  toggle.type = 'button';
  toggle.setAttribute('role', 'switch');
  toggle.setAttribute('aria-label', 'Policie');
  const value = el('span');
  toggle.append(value, el('i'));
  toggle.addEventListener('click', () => {
    if (toggle.isConnected && !relaxed) pick('policeOff', !S.policeOff);
  });
  const note = el('span', 'sw-rule', 'Bez realistických pravidel policie nezasahuje.');
  police.append(el('h3', '', worldIcon('shield') + 'Policie'), toggle, note);
  return { section: police, refresh() {
    note.hidden = !relaxed;
    toggle.hidden = relaxed;
    toggle.setAttribute('aria-checked', String(!S.policeOff));
    value.textContent = S.policeOff ? 'Vypnutá' : 'Zapnutá';
  } };
}

function controls(el, S, pick) {
  const climate = climatePicker(el, S, pick, true);
  const traffic = choices(el, S, WORLD_ROWS[0], pick);
  const lower = el('div', 'sw-lower');
  const police = policeSwitch(el, S, pick);
  lower.append(traffic.block, police.section);
  climate.section.append(lower);
  return { section: climate.section, refresh() {
    climate.refresh();
    traffic.refresh();
    police.refresh();
  } };
}

function locked(el, allowed) {
  const section = el('div');
  const button = el('button', 'sw-locked', cityView('autumn'));
  button.type = 'button';
  const copy = el('span', 'sw-copy');
  copy.append(el('strong', '', worldIcon('lock') + 'Svět pro jednoho'),
    el('span', '', 'Vyber si roční období, počasí a hustotu provozu nebo vypni policii.'),
    el('b', '', crest + 'Prohlédnout Premium' + icon('more')));
  const error = el('p', 'atc-set-scale');
  error.setAttribute('role', 'status');
  button.append(copy);
  button.addEventListener('click', async () => {
    if (!button.isConnected || !allowed()) return;
    error.textContent = '';
    try {
      const { openPricing } = await import('./premium/pricing/open.js');
      if (!button.isConnected || !allowed()) return;
      if (await openPricing({ feature: 'world', source: 'settings/world' })) return;
    } catch { /* A missing chunk or offline connection should leave the settings usable. */ }
    error.textContent = 'Nabídku Premium se nepodařilo načíst. Zkus to znovu.';
  });
  section.append(button, error);
  return { section };
}

// Only mount active controls. No editable climate fields in Graphics or on
// the locked page, including for an administrator testing a Free account.
export function worldPage(el, page, S, world, pick) {
  let previous, view;
  return function refresh() {
    const mode = world.online ? 'online' : world.solo ? 'solo' : 'locked';
    if (mode !== previous) {
      previous = mode;
      page.textContent = '';
      view = mode === 'online' ? null : world.solo ? controls(el, S, pick)
        : locked(el, () => !world.solo && !world.online && page.classList.contains('on') &&
            page.closest('#atc-set')?.classList.contains('atc-open'));
      if (view) page.append(view.section);
    }
    view?.refresh?.();
  };
}
