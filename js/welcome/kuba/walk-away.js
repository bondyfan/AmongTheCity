// The scene releases all ownership immediately. A departing passenger
// may finish his door animation on foot under the free-roam clock.
const walking = new WeakMap();
const releasing = new WeakSet();

export function releaseFailed(ctx, release) {
  clearWalk(ctx);
  releasing.add(ctx);
  try { release(); }
  finally { releasing.delete(ctx); }
}

export function walkAway(ctx, actor) {
  if (!releasing.has(ctx) || walking.has(ctx) || !actor.start()) return false;
  walking.set(ctx,actor);
  return true;
}

export function clearWalk(ctx) {
  const actor = walking.get(ctx);
  walking.delete(ctx);
  actor?.dispose();
}

export function stepWalk(ctx,dt) {
  const actor = walking.get(ctx);
  if (actor && actor.step(dt)) clearWalk(ctx);
}
