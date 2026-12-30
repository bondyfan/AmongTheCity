import { bindHomes } from './model.js';
import { realtyScreen } from './phone.js';

export function install(ctx) {
  if (ctx.signal?.aborted || ctx.regionId() !== 'cz' || ctx.graphicsApi !== 'webgpu' || !ctx.profileKey()) return;
  const session = bindHomes(ctx);
  const screen = realtyScreen(ctx, session);
  let unregister, disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    ctx.signal?.removeEventListener('abort', dispose);
    unregister?.();
    if (ctx.phone.screen === screen && ctx.phone.isOpen) ctx.phone.close();
    session.dispose();
  }
  ctx.signal?.addEventListener('abort', dispose, { once: true });
  unregister = ctx.phoneHome.registerApp({
    id: 'homes', title: 'Reality',
    open() {
      if (!session.valid()) return;
      if (import.meta.env?.MODE) void import('./homes.css');
      ctx.showPhone(screen);
    },
  });
  return { step: session.step, dispose };
}
