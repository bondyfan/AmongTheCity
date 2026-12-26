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

export function departure(ctx) {
  let actor = walking.get(ctx), elapsed = 0;
  walking.delete(ctx);
  function dispose() {
    actor?.dispose();
    actor = null;
  }
  return {
    update(dt) {
      if (!actor && walking.has(ctx)) {
        actor = walking.get(ctx);
        walking.delete(ctx);
        elapsed = 0;
      }
      if (!actor || !ctx.active) return;
      elapsed += dt;
      if (actor.update(dt,true) || elapsed>=15) dispose();
    },
    dispose,
  };
}
