import { MOBILE } from '../../mobile.js';
import { reduceMotion } from './cut.js';
import { direct } from './director.js';
import { titles } from './overlay.js';
import { soundtrack } from './sound.js';
import { locations } from './locations.js';
import './film.css';

// The city, shot modules and silent soundtrack preparation run together.
// Actors and playback belong to a live film instance.
const files = import.meta.glob([
  './arrival/index.js', './kitchen/index.js', './pernerka/index.js',
  './mason/index.js', './palac/index.js', './miru/index.js',
  './street/index.js', './terminal/index.js',
]);
const featureFiles = import.meta.glob([
  './cigarette/index.js', './pursuit/index.js',
]);
const factories = {};
function loadScenes(entries) {
  for (const [file, load] of Object.entries(entries)) {
    const name = file.split('/')[1];
    if (name in factories) continue;
    factories[name] = null;
    load().then(module => { factories[name] = module.createShot; }, error => {
      console.warn('[welcome film]', name, error);
      delete factories[name];
    });
  }
}
loadScenes(files);

// Both free profiles and the menu replay request these assets. Either
// import may fail independently, or finish after a skip during city loading.
export function prepareOpening(reduced = reduceMotion()) {
  let closed = false;
  const opening = {
    reduced,
    dispose() {
      if (closed) return;
      closed = true;
      opening.montage?.dispose();
    },
  };
  if (!reduced) {
    loadScenes(featureFiles);
    import('./montage.js').then(({ createMontage }) => {
      if (closed) return;
      opening.montage = createMontage({ mobile: MOBILE, reduced });
      opening.montage.prepare(0);
    }).catch(error => console.warn('[welcome film] montage', error));
    import('./flights.js').then(({ createFlights }) => {
      if (!closed) opening.createFlights = createFlights;
    }).catch(error => console.warn('[welcome film] flights', error));
  }
  return opening;
}

export function mount(ctx, sound = soundtrack(), opening) {
  const reduced = opening?.reduced ?? reduceMotion();
  const overlay = titles(() => film.skip(), () => film.pause(), reduced);
  const film = direct(ctx, factories, {
    mobile: MOBILE, reduced, overlay, sound, opening, sites: locations(ctx, !!opening && !reduced, MOBILE),
    now: () => performance.now() / 1000,
  });
  return film;
}
