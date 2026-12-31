import { tilesReady } from '../../../startplace.js';
import { filmSet } from './set.js';
import { run } from './mission.js';
export { start } from './road.js';

export function stage(ctx) {
  const set = filmSet(ctx);
  let owned = true;
  try {
    const bait = set.meet();
    if (!bait) { set.dispose(); return; }
    bait.storyWaiting = true;
    ctx.storyCars.offer(bait);
    return {
      at:set.guideSpot,
      update() { set.brief(0,null); },
      take() {
        owned = false;
        delete bait.storyWaiting;
        const index = ctx.parked.indexOf(bait);
        if (index!==-1) ctx.parked.splice(index,1);
        return set;
      },
      dispose() { if (owned) set.dispose(); },
    };
  } catch (error) {
    set.dispose();
    throw error;
  }
}

export function mount(ctx,mission) {
  const set = mission.waiting?.take() ?? filmSet(ctx);
  return run(ctx,mission,set,tilesReady);
}
