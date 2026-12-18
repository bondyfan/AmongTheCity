// Dev-only controls. Only the open Dev tab needs a ticking readout.
import { devTimeMode, pauseDevTime, resetDevTime, setDevTime, tod } from './worldclock.js';
import { region } from './regions.js';

const pad = n => String(n).padStart(2, '0');
const modes = {
  auto: 'Podle hry', running: 'Běží', paused: 'Zastaveno',
  shared: 'Společná hra', script: 'Podle scénáře',
};

export function makeDevDay(el, rows, shared, apply) {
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
      if (!shared()) setDevTime(Number(hours.value), Number(minutes.value));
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
      if (shared()) return;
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
  controls.append(fields, pause, auto);

  const grid = el('div', 'atc-set-grid');
  grid.append(...rows);
  const footer = el('div', 'day-footer');
  const note = el('p', 'atc-set-note');
  const reset = button('Vše automaticky', () => { resetDevTime(); apply(true); });
  footer.append(note, reset);
  section.append(heading, controls, grid, footer);

  function refresh() {
    const mode = shared() ? 'shared' : devTimeMode();
    const m = Math.floor(tod() * 1440 + 1e-6) % 1440;
    const h = pad(Math.floor(m / 60)), min = pad(m % 60);
    const time = h + ':' + min;
    if (clock.textContent !== time) clock.textContent = time;
    // Leave an open picker alone while the user is choosing a minute.
    if (!fields.contains(document.activeElement)) {
      if (hours.value !== h) hours.value = h;
      if (minutes.value !== min) minutes.value = min;
    }
    if (section.dataset.mode === mode) return;
    section.dataset.mode = mode;
    status.textContent = modes[mode];
    pause.textContent = mode === 'paused' ? 'Spustit čas' : 'Zastavit čas';
    hours.disabled = minutes.disabled = pause.disabled = mode === 'shared' || mode === 'script';
    auto.disabled = pause.disabled || mode === 'auto';
    reset.disabled = mode === 'shared';
    note.textContent = mode === 'shared' ? 'Čas i počasí jsou společné pro všechny hráče.'
      : mode === 'script' ? 'Čas teď řídí příběh nebo let.'
      : (region().czech || region().seasonal) ? 'Zastaví se jen denní čas. Změny platí pro tuto hru.'
      : 'Na Mahé se roční období nemění a místo sněhu prší.';
  }

  let timer;
  function show(visible) {
    clearInterval(timer);
    if (!visible) return;
    refresh();
    timer = setInterval(refresh, 200);
  }
  return { section, show, refresh };
}
