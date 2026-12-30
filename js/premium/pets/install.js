import * as access from '../access.js';
import * as homes from '../homes/model.js';
import { companion } from './companion.js';

export function install(ctx) {
  if (!ctx.profileKey() || ctx.signal.aborted || ctx.graphicsApi !== 'webgpu' || ctx.regionId() !== 'cz') return {};
  const dog = companion(ctx, { access, homes, events: window });
  let screen, disposed = false;
  async function open() {
    const from = ctx.phone.screen;
    try {
      const { petScreen } = await import('./screen.js');
      if (!dog.current() || !ctx.phone.isOpen || ctx.phone.screen !== from) return;
      screen ??= petScreen(dog);
      ctx.phone.show(screen);
    } catch (error) {
      if (!dog.current()) return;
      console.warn('[pets]', error);
      ctx.hint('Aplikaci Můj pes se nepodařilo načíst.');
    }
  }
  const remove = ctx.phoneHome.registerApp({ id: 'pets', title: 'Můj pes', open });
  function dispose() {
    if (disposed) return;
    disposed = true;
    ctx.signal.removeEventListener('abort', dispose);
    dog.dispose();
    if (screen && ctx.phone.screen === screen && ctx.phone.isOpen) ctx.phone.close();
    remove?.();
  }
  ctx.signal.addEventListener('abort', dispose, { once: true });
  return { step: dog.step, dispose };
}
