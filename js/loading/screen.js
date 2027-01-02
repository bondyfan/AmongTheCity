import { setLoadingAudio } from '../audio.js';
import { START_PLACES } from '../config.js';
import { startArtwork } from './artwork.js';
import { bootProgress } from './progress.js';
import { mobileStart } from './mobile-start.js';

let work, root, chart, label, percent, placeName, stopArt, country;
let animation, visible = 0, catalogueReady = false;
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function mount() {
  if (root) return;
  root = document.getElementById('enter-overlay');
  chart = root.querySelector('.load-chart');
  label = root.querySelector('#enter-label');
  percent = root.querySelector('#load-percent');
  placeName = root.querySelector('.load-place');
  // Keep the landing artwork for transfers without retaining the movie.
  country = root.querySelector('.menu-splash');
  country?.remove();
  country?.querySelector('.load-scene')?.remove();
  root.querySelector('.loading-footer').hidden = false;
}

function paint(n) {
  visible = n;
  loading.onProgress?.(n);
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
  // A saved position may be far from its nearest named starting city.
  const near = sp?.place && Math.hypot(sp.x - sp.place.x, sp.z - sp.place.z) < 8000;
  placeName.textContent = sp?.devPlace || (near ? sp.place.name : '');
}

// Reuse the landing map without starting the gameplay artwork or its music.
// The original panel keeps ownership of Escape, backdrop and cancellation.
function characters(panel) {
  if (!root && document.getElementById('enter-overlay')) {
    if (panel) hide();
    else mount();
  }
  const host=panel?.root ?? root;
  const map=country?.cloneNode(true);
  if (!map || !host) return {progress(){},close(){}};
  map.querySelector('.menu-retry')?.remove();
  const status=map.querySelector('.menu-status');
  const progress=(count,total)=>{
    const n=total>0 ? Math.min(100,Math.floor(count/total*100)) : 0;
    status.textContent='Načítám postavy · '+n+' %';
  };
  progress(0,1);
  host.classList.add('fp-loading');
  host.prepend(map);
  return {progress,close() {
    map.remove();
    host.classList.remove('fp-loading');
  }};
}

function begin(text, choice) {
  mobileStart?.begin(text, choice);
  setLoadingAudio(true, !!mobileStart && (choice?.freeOpening === 'start' || mobileStart.savedView));
  mount();
  work = bootProgress();
  destination(null);
  label.textContent = text;
  cancelAnimationFrame(animation);
  animation = 0;
  paint(0);
  root.style.visibility = 'visible';
  if (!document.documentElement.classList.contains('db-returning'))
    stopArt ??= startArtwork(root.querySelector('.loading-art'));
}

function enter(choice) {
  begin(choice.mode === 'server' ? 'Připojuji se' : 'Načítám hru', choice);
  if (catalogueReady) {
    paint(work.step('people'));
    mobileStart?.progress(visible);
  }
  const place = START_PLACES.find(p => p.id === choice.start);
  if (place) destination({ ...place, place });
}

function step(name, done, total) {
  const target = work.step(name, done, total);
  mobileStart?.progress(target);
  if (target <= visible || animation) return;
  if (reduce() || document.hidden) return paint(target);
  // Interpolate only up to confirmed work. One value drives the bar and
  // the label, even when a long frame interrupts the transition.
  const from = visible, start = performance.now();
  const advance = now => {
    const fraction = Math.min(1, Math.max(0, now - start) / 180);
    paint(Math.round(from + (work.value() - from) * fraction));
    animation = fraction < 1 ? requestAnimationFrame(advance) : 0;
  };
  animation = requestAnimationFrame(advance);
}

function complete(onPresented) {
  cancelAnimationFrame(animation);
  mobileStart?.entered();
  paint(work.complete());
  label.textContent = 'Hotovo';
  root.classList.add('fade');
  const music = document.getElementById('loading-music');
  function remove() {
    music.pause();
    stopArt?.();
    root.remove();
    document.documentElement.classList.remove('db-returning');
    if (onPresented) onPresented(() => setLoadingAudio(false));
    else setLoadingAudio(false);
    root = chart = label = percent = placeName = work = stopArt = null;
  }
  // On touch devices the film has already supplied its first picture.
  // Release the artwork and music together, before the next busy frame.
  if (mobileStart) return remove();
  const level = music.volume;
  const fadeStart = performance.now();
  function fadeMusic(now) {
    if (music.paused) return;
    const remaining = Math.max(0, 1 - Math.max(0, now - fadeStart) / 500);
    music.volume = level * remaining;
    if (remaining > 0) requestAnimationFrame(fadeMusic);
  }
  requestAnimationFrame(fadeMusic);
  setTimeout(remove, 700);
}

function hide() {
  mount();
  mobileStart?.stop();
  cancelAnimationFrame(animation);
  root.style.visibility = 'hidden';
  setLoadingAudio(false);
  stopArt?.();
  root.querySelector('.loading-art').replaceChildren();
  stopArt = null;
}

function fail(error) {
  document.documentElement.classList.remove('db-returning');
  cancelAnimationFrame(animation);
  if (!work) begin('Spouštím hru');
  stopArt?.();
  root.style.visibility = 'visible';
  root.classList.add('load-error');
  mobileStart?.fail(error);
  label.textContent = 'Chyba při načítání města: ' + (error?.message || String(error));
  percent.hidden = true;
}

export const loading = {
  begin, enter, phase, step, destination, fail, characters,
  country: () => country?.cloneNode(true),
  progress: () => work?.value() ?? 0,
  catalogueLoaded() { catalogueReady = true; },
  hide, complete,
};
