import { radioKey } from './carradio.js';
import { MOBILE } from './mobile.js';

const states = {
  loading: 'Ladím…',
  retry: 'Výpadek',
  silent: 'Bez zvuku',
  blocked: MOBILE ? 'Klepni na zapnutí' : 'Povolit klávesou R',
  live: 'Živě',
};

export function radioHud(root, radio, receiver, unlock) {
  let timeout;
  function fold() {
    clearTimeout(timeout);
    root.classList.remove('tuning');
  }
  function act(key) {
    const car = receiver();
    if (!car || !key || (car.proxy && (key === 'next' || key === 'prev'))) return;
    unlock();
    radio.command(car, key);
  }
  window.addEventListener('keydown', e => {
    const key = radioKey(e);
    if (!key || !receiver()) return;
    e.preventDefault();
    act(key);
    if (!MOBILE) {
      clearTimeout(timeout);
      root.classList.add('tuning');
      timeout = setTimeout(fold, 2200);
    }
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
    if (!car && !radio.ride && previous === 'hidden') return;
    const passenger = !!radio.ride;
    const stamp = car ? state + radio.index + '/' + radio.volume + '/' + muted + '/' + cabin + '/' + passenger
      : passenger ? 'passenger' : 'hidden';
    if (previous === stamp) return;
    previous = stamp;
    root.classList.toggle('hidden', !car);
    root.dataset.state = state;
    root.classList.toggle('passenger', passenger);
    if (!car) { fold(); return; }
    root.classList.toggle('compact', cabin);
    power.setAttribute('aria-pressed', String(!!on));
    power.title = state === 'blocked' ? 'Povolit přehrávání (R)'
      : passenger ? (on ? 'Ztlumit jen pro mě (R)' : 'Poslouchat rádio řidiče (R)')
      : on ? 'Vypnout rádio (R)' : 'Zapnout internetové rádio (R)';
    power.setAttribute('aria-label', power.title);
    label.textContent = on ? radio.station.name : passenger ? 'Rádio řidiče' : 'Rádio';
    status.textContent = (passenger && !on) || (state === 'live' && (muted || !radio.volume)) ? 'Ztlumeno'
      : passenger && state === 'live' ? 'Ladí řidič'
      : passenger && state === 'retry' ? 'Zkouším znovu'
      : passenger && state === 'silent' ? 'Bez zvuku' : states[state] ?? '';
    volume.textContent = radio.volume + ' %';
  };
}
