import { onLookChange } from '../../characters/appearance.js';

// The existing Y / settings / home paths open the same wardrobe. Keep only
// the active world identity here so a stale panel cannot grant a new item.
const sessions = new WeakMap();
export function install(ctx) {
  sessions.set(ctx.player, ctx);
  // The creator commits its own slot first. Mirror a confirmed local edit
  // into the same save as the wardrobe so a scoped reload or flight keeps it.
  const unsubscribe = onLookChange((uid, code) => {
    if (uid === ctx.player.baseUid && !ctx.net && styleSession(ctx.player) === ctx)
      ctx.career.checkpointWardrobeLook(code);
  });
  return { dispose() {
    unsubscribe();
    if (sessions.get(ctx.player) === ctx) sessions.delete(ctx.player);
  } };
}

export function styleSession(player) {
  const ctx = sessions.get(player);
  return ctx?.profileKey() && !ctx.signal?.aborted ? ctx : null;
}
