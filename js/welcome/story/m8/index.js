import { tilesReady } from '../../../startplace.js';
import { filmSet } from './set.js';
import { run } from './mission.js';
export { start } from './road.js';

export function mount(ctx,mission) {
  const set = filmSet(ctx);
  return run(ctx,mission,set,tilesReady);
}
