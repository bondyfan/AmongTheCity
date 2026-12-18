import { radioKey } from './carradio.js';

const states = {
  loading: 'Ladím…',
  retry: 'Výpadek · zkus jinou stanici',
  silent: 'Bez zvuku · přelaď',
  blocked: 'Stiskni R pro poslech',
  live: 'Živě',
};

export function radioHud(root, radio, driver, unlock) {
  function act(key) {
    const car = driver();
    if (!car || !key) return;
    unlock();
    radio.command(car, key);
  }
  window.addEventListener('keydown', e => {
    const key = radioKey(e);
    if (!key || !driver()) return;
    e.preventDefault();
    act(key);
  });
  root.addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button) return;
    button.blur();
    act(button.dataset.radio);
  });
  window.addEventListener('offline', () => radio.network(true));
  window.addEventListener('online', () => radio.network(false));
  window.addEventListener('pagehide', () => radio.stop(true));
  document.addEventListener('visibilitychange', () => radio.visibility(document.hidden));

  const power = root.querySelector('[data-radio="power"]');
  const label = root.querySelector('strong'), status = root.querySelector('small');
  const volume = root.querySelector('output');
  let previous;
  return (car, muted, cabin) => {
    const on = car && radio.car === car;
    const state = !car ? 'hidden' : on ? radio.status : 'off';
    if (!car && previous === 'hidden') return;
    const stamp = car ? state + radio.index + '/' + radio.volume + '/' + muted + '/' + cabin : 'hidden';
    if (previous === stamp) return;
    previous = stamp;
    root.classList.toggle('hidden', !car);
    root.dataset.state = state;
    if (!car) return;
    root.classList.toggle('compact', cabin);
    power.setAttribute('aria-pressed', String(!!on));
    power.title = state === 'blocked' ? 'Povolit přehrávání (R)'
      : on ? 'Vypnout rádio (R)' : 'Zapnout internetové rádio (R)';
    power.setAttribute('aria-label', power.title);
    label.textContent = on ? radio.station.name : 'Rádio';
    status.textContent = state === 'live' && (muted || !radio.volume) ? 'Ztlumeno' : states[state] ?? '';
    volume.textContent = radio.volume + ' %';
  };
}
