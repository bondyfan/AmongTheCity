import { KINDS } from './schema.js';

// Vite expands only existing files (also in the module worker). In a plain
// ESM host load by URL. An unfinished model must not disable the other seven.
const files = import.meta.env?.MODE ? import.meta.glob([
  './locker.js','./stand.js','./guidepost.js','./charger.js',
  './atm.js','./vending.js','./billboard.js','./cabinet.js',
]) : null;
export const mapDraw = Object.create(null);
let pending;

export function prepareMapProps() {
  return pending ??= Promise.all(KINDS.map(async k => {
    const path = './'+k+'.js';
    if (files && !files[path]) return;
    try {
      const mod = files ? await files[path]() : await import(/* @vite-ignore */ path);
      if (typeof mod.draw === 'function') mapDraw[k] = mod.draw;
    } catch (error) {
      if (files || error.code !== 'ERR_MODULE_NOT_FOUND') console.warn('OSM model', k, error);
    }
  }));
}
