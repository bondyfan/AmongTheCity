// Dev-only controls. Only the open Dev tab needs a ticking readout.
import { devTimeMode, pauseDevTime, resetDevTime, setDevTime, tod } from './worldclock.js';
import { seasonNames } from './dayvote.js';
import { region, todShift } from './regions.js';

const pad = n => String(n).padStart(2, '0');
const modes = {
  auto: 'Podle hry', running: 'Běží', paused: 'Zastaveno',
  shared: 'Společná hra', script: 'Podle scénáře',
};

export function makeDevDay(el, climate, shared, apply, propose, currentSeason, enabled) {
  const section = el('section');
  section.id = 'atc-dev-day';
  section.addEventListener('keydown', e => e.stopPropagation());

  const heading = el('div', 'day-heading');
  const clock = el('time');
  const status = el('span', 'day-status');
  heading.append(el('h3', 'atc-set-h3', 'Čas a počasí'), clock, status);

  const controls = el('div', 'atc-opt day-controls');
  const fields = el('div', 'day-fields');
  function field(name, count) {
    const select = el('select');
    select.setAttribute('aria-label', name);
    for (let i = 0; i < count; i++) select.appendChild(el('option', '', pad(i)));
    select.addEventListener('change', () => {
      if (enabled() && !shared()) setDevTime(Number(hours.value), Number(minutes.value));
      refresh();
    });
    return select;
  }
  const hours = field('Hodiny', 24), minutes = field('Minuty', 60);
  fields.append(hours, ':', minutes);

  function button(label, action) {
    const b = el('button', 'atc-set-act', label);
    b.type = 'button';
    b.addEventListener('click', () => {
      if (!enabled() || shared()) return;
      action();
      refresh();
    });
    return b;
  }
  const pause = button('Zastavit čas', () => {
    pauseDevTime(devTimeMode() !== 'paused');
    apply(false);
  });
  const auto = button('Čas podle hry', () => { resetDevTime(); apply(false); });
  const sendTime = el('button', 'atc-set-act', 'Navrhnout čas');
  sendTime.onclick = () => enabled() && shared() && propose('time', Number(hours.value) * 60 + Number(minutes.value));
  controls.append(fields, pause, auto, sendTime);

  const seasons = el('div', 'atc-opt day-controls');
  const season = el('select');
  season.setAttribute('aria-label', 'Navrhované roční období');
  for (const [value, name] of Object.entries(seasonNames)) {
    const option = el('option', '', name);
    option.value = value;
    season.append(option);
  }
  const sendSeason = el('button', 'atc-set-act', 'Navrhnout období');
  sendSeason.onclick = () => enabled() && shared() && propose('season', season.value);
  seasons.append(season, sendSeason);

  const footer = el('div', 'day-footer');
  const note = el('p', 'atc-set-note');
  const reset = button('Vše automaticky', () => { resetDevTime(); apply(true); });
  footer.append(note, reset);
  section.append(heading, controls, seasons, climate, footer);

  let lastSeason;
  function refresh() {
    const mode = shared() ? 'shared' : devTimeMode();
    const multi = mode === 'shared';
    const local = tod() - (multi ? todShift() : 0);
    const m = Math.floor((local + 1) * 1440 + 1e-6) % 1440;
    if (multi && lastSeason !== currentSeason()) {
      lastSeason = currentSeason();
      season.value = lastSeason ?? 'auto';
    }
    const h = pad(Math.floor(m / 60)), min = pad(m % 60);
    const time = h + ':' + min;
    if (clock.textContent !== time) clock.textContent = time;
    // Leave an open picker alone while the user is choosing a minute.
    if (multi ? section.dataset.mode !== mode : !fields.contains(document.activeElement)) {
      if (hours.value !== h) hours.value = h;
      if (minutes.value !== min) minutes.value = min;
    }
    if (section.dataset.mode === mode) return;
    section.dataset.mode = mode;
    status.textContent = modes[mode];
    pause.textContent = mode === 'paused' ? 'Spustit čas' : 'Zastavit čas';
    hours.disabled = minutes.disabled = pause.disabled = mode === 'script';
    pause.hidden = auto.hidden = reset.hidden = climate.hidden = multi;
    sendTime.hidden = seasons.hidden = !multi;
    auto.disabled = pause.disabled || mode === 'auto';
    reset.disabled = mode === 'shared';
    note.textContent = mode === 'shared' ? 'Čas je uveden pro Česko. Odesláním hlasuješ pro změnu. Ostatní mají 30 s na souhlas.'
      : mode === 'script' ? 'Čas teď řídí příběh nebo let.'
      : (region().czech || region().seasonal) ? 'Zastaví se jen denní čas. Změny platí pro tuto hru.'
      : region().id==='us-cape' ? 'Na Floridě místo sněhu prší.'
      : 'Na Mahé se roční období nemění a místo sněhu prší.';
  }

  let timer;
  function show(visible) {
    clearInterval(timer);
    if (!visible) return;
    if (shared()) {
      lastSeason = null;
      delete section.dataset.mode;
    }
    refresh();
    timer = setInterval(refresh, 200);
  }
  return { section, show, refresh };
}
