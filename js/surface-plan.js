// Plan data is available before the first mesh (and in either worker order).
// A plan is evaluated once per model. Keep only the tiny ground footprints,
// never the loaded chunks, buildings or scene objects.
import { CHUNK } from './config.js';
import { slabRing } from './stop-shelters/platforms.js';

const plans = new Map();
const courts = new Map();
const empty = [];
export function indexPaving(models, match) {
  for (const model of models) {
    if (model.courtPaving) courts.set(model.id, { model, match });
    if (!model.paving?.length) continue;
    const owner = model.at.map(v => Math.floor(v / CHUNK)).join(',');
    const entry = { model, owner, match };
    for (const surface of model.paving) {
      if (surface.layer !== 'ground') continue;
      const xs = surface.ring.map(q => q[0]), zs = surface.ring.map(q => q[1]);
      // Include the guard strip in both neighbours, also for negative z.
      for (let i = Math.floor((Math.min(...xs)-1)/CHUNK); i <= Math.floor((Math.max(...xs)+1)/CHUNK); i++) {
        for (let j = Math.floor((Math.min(...zs)-1)/CHUNK); j <= Math.floor((Math.max(...zs)+1)/CHUNK); j++) {
          const key = i + ',' + j;
          if (!plans.has(key)) plans.set(key, new Map());
          const chunk = plans.get(key);
          if (!chunk.has(entry)) chunk.set(entry, []);
          chunk.get(entry).push(surface);
        }
      }
    }
  }
}

export function eachGroundRing(city, key, visit) {
  const local = city.chunkIndex.get(key);
  for (const [{ owner, match, model }, shapes] of plans.get(key) ?? empty) {
    const source = city.chunkIndex.get(owner);
    if (!source?.buildings?.some(b => match(b) === model)) continue;
    for (const shape of shapes) visit(shape.ring);
  }
  for (const b of local?.buildings ?? empty) {
    if (b._stopShelter) visit(slabRing(b._stopShelter));
    if (!b.i?.length) continue;
    for (const {model, match} of courts.values()) {
      if (match(b) !== model) continue;
      for (const h of b.i) if (h.length >= 3) visit(h);
    }
  }
}
