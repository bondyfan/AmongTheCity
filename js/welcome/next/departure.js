import { trainPending } from '../organizer-bet.js';
import { STATION_DROPOFF } from '../station-meet.js';
import { distance } from '../kuba/route.js';

// Only the walking actor can pass from the trip to the meet, never the fare.
const walking = new WeakMap();

export function handOff(ctx, actor) {
  walking.set(ctx,actor);
  queueMicrotask(()=>{
    // The game may have closed, or the next scene failed to load.
    if (walking.get(ctx)===actor) {
      walking.delete(ctx);
      actor.dispose();
    }
  });
}

export function departure(ctx, spawn) {
  let actor = walking.get(ctx), elapsed = 0;
  let arrived = false;
  walking.delete(ctx);
  function dispose() {
    actor?.dispose();
    actor = null;
  }
  return {
    get body() { return actor?.body; },
    take() {
      const passenger = actor;
      actor = null;
      return passenger;
    },
    update(dt) {
      if (!actor && walking.has(ctx)) {
        actor = walking.get(ctx);
        walking.delete(ctx);
        elapsed = 0;
        arrived = false;
      }
      if (!ctx.active) return;
      const train = trainPending(ctx.state) && ctx.state.next.transfer==='train';
      if (train && ctx.player) {
        const metres = distance(ctx.player.pos, STATION_DROPOFF);
        if (metres>65) return dispose();
        if (!actor && spawn && !ctx.finishingRide && metres<40) {
          actor = spawn(ctx,{x:134.6,z:-72.2});
          arrived = true;
        }
      }
      if (!actor) return;
      elapsed += dt;
      const done = actor.update(dt,!arrived);
      if (train) arrived ||= done;
      else if (done || elapsed>=15) dispose();
    },
    dispose,
  };
}
