import { MOBILE } from '../../mobile.js';
import { direct } from './director.js';
import { titles } from './overlay.js';
import { soundtrack } from './sound.js';
import { locations } from './locations.js';
import './film.css';

// prepareWelcome loads this module while the city streams. Only code is
// prefetched. Actor construction and audio belong to a live film instance.
const files = import.meta.glob([
  './arrival/index.js', './kitchen/index.js', './pernerka/index.js',
  './mason/index.js', './palac/index.js', './miru/index.js',
  './street/index.js', './terminal/index.js',
]);
const factories = {};
for (const [file, load] of Object.entries(files)) {
  const name = file.split('/')[1];
  factories[name] = null;
  load().then(module => { factories[name] = module.createShot; }, error => {
    console.warn('[welcome film]', name, error);
    delete factories[name];
  });
}

export function mount(ctx) {
  const reduced = !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const overlay = titles(() => film.skip(), () => film.pause(), reduced);
  const film = direct(ctx, factories, {
    mobile: MOBILE, reduced, overlay, sound: soundtrack(), sites: locations(ctx),
    now: () => performance.now() / 1000,
  });
  return film;
}
