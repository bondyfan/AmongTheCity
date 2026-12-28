import { region } from '../regions.js';
import { START_PLACES } from '../config.js';
import { czechMap } from './czech-map.js';
import { bootProgress, marker } from './progress.js';
import { mobileStart } from './mobile-start.js';

let work, root, chart, label, percent, anchor;
let animation, visible = 0, catalogueReady = false;
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function mount() {
  if (root) return;
  root = document.getElementById('enter-overlay');
  chart = root.querySelector('.load-chart');
  label = root.querySelector('#enter-label');
  percent = root.querySelector('#load-percent');
  anchor = chart.querySelector('.load-anchor');
  if (region().czech) {
    chart.insertAdjacentHTML('afterbegin', czechMap);
    root.querySelector('.load-place').hidden = false;
  } else {
    chart.classList.add('load-bar');
  }
  root.querySelector('.load-body').hidden = false;
}

function paint(n) {
  visible = n;
  if (chart.getAttribute('aria-valuenow') === String(n)) return;
  chart.setAttribute('aria-valuenow', n);
  chart.style.setProperty('--loaded', n / 100);
  percent.textContent = n + ' %';
}

function phase(text) {
  mobileStart?.phase(text);
  if (label.textContent !== text) label.textContent = text;
}

function destination(sp) {
  const pos = region().czech && sp && marker(sp.x, sp.z);
  anchor.hidden = !pos;
  if (!pos) return;
  anchor.style.left = (pos.left * 100) + '%';
  anchor.style.top = (pos.top * 100) + '%';
  anchor.classList.toggle('west', pos.left > .64);
  anchor.classList.toggle('south', pos.top < .36);
  // A saved position may be far from its nearest named starting city.
  const near = sp.place && Math.hypot(sp.x - sp.place.x, sp.z - sp.place.z) < 8000;
  anchor.querySelector('b').textContent = sp.devPlace || (near ? sp.place.name : 'Cíl');
}

function begin(text) {
  mount();
  work = bootProgress();
  destination(null);
  mobileStart?.begin(text);
  label.textContent = text;
  cancelAnimationFrame(animation);
  animation = 0;
  paint(0);
  root.style.visibility = 'visible';
}

function enter(choice) {
  begin(choice.mode === 'server' ? 'Připojuji se' : 'Načítám hru');
  if (catalogueReady) paint(work.step('people'));
  const place = START_PLACES.find(p => p.id === choice.start);
  if (place) destination({ ...place, place });
}

function step(name, done, total) {
  const target = work.step(name, done, total);
  mobileStart?.progress(target);
  if (target <= visible || animation) return;
  if (reduce() || document.hidden) return paint(target);
  // Interpolate only up to confirmed work. One value drives the SVG and
  // the label, even when a long frame interrupts the transition.
  const from = visible, start = performance.now();
  const advance = now => {
    const fraction = Math.min(1, Math.max(0, now - start) / 180);
    paint(Math.round(from + (work.value() - from) * fraction));
    animation = fraction < 1 ? requestAnimationFrame(advance) : 0;
  };
  animation = requestAnimationFrame(advance);
}

function complete() {
  cancelAnimationFrame(animation);
  mobileStart?.entered();
  paint(work.complete());
  label.textContent = 'Hotovo';
  root.classList.add('fade');
  const music = document.getElementById('loading-music');
  const level = music.volume;
  const fadeStart = performance.now();
  function fadeMusic(now) {
    if (music.paused) return;
    const remaining = Math.max(0, 1 - Math.max(0, now - fadeStart) / 500);
    music.volume = level * remaining;
    if (remaining > 0) requestAnimationFrame(fadeMusic);
  }
  requestAnimationFrame(fadeMusic);
  setTimeout(() => { music.pause(); root.remove(); root = chart = label = percent = anchor = work = null; }, 700);
}

function fail(error) {
  cancelAnimationFrame(animation);
  if (!work) begin('Spouštím hru');
  root.style.visibility = 'visible';
  root.classList.add('load-error');
  mobileStart?.fail(error);
  label.textContent = 'Chyba při načítání města: ' + (error?.message || String(error));
  percent.hidden = true;
}

export const loading = {
  begin, enter, phase, step, destination, fail,
  progress: () => work?.value() ?? 0,
  catalogueLoaded() { catalogueReady = true; step('people'); },
  hide() { mobileStart?.stop(); cancelAnimationFrame(animation); root.style.visibility = 'hidden'; },
  complete,
};
