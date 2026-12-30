import { SERVER_URL } from '../../../server-config.js';
import { onAccountChange } from '../../account.js';
import { relaxed } from '../../playrules.js';
import { hasPremium, onPremiumChange } from '../access.js';
import { rooms } from './bus.js';
import { connectLocal, createClient } from './client.js';

export function install(ctx) {
  let screen, street, loading, disposed = false;
  const local = !!import.meta.env?.DEV && /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(SERVER_URL);
  const changed = () => screen?.draw();
  const client = createClient(ctx, {
    local, relaxed, bus: rooms, premium: hasPremium, connect: connectLocal, open, changed,
    street: (...args) => street(...args),
  });
  async function open() {
    if (disposed || ctx.signal.aborted || ctx.graphicsApi !== 'webgpu') return false;
    const previous = ctx.phone.screen;
    const wasOpen = ctx.phone.isOpen;
    try {
      if (!screen) {
        const [ui, game] = await (loading ??= Promise.all([
          import('./screen.js'), local ? import('./street.js') : null,
        ]));
        if (disposed || ctx.signal.aborted || ctx.graphicsApi !== 'webgpu' ||
            previous !== ctx.phone.screen || wasOpen !== ctx.phone.isOpen) return false;
        street = game?.privateStreet;
        screen ??= ui.roomScreen(ctx, client);
      }
      if (ctx.phone.isOpen) ctx.phone.show(screen);
      else ctx.showPhone(screen);
      return ctx.phone.isOpen && ctx.phone.screen === screen;
    } catch {
      loading = null;
      ctx.hint('Svět se nepodařilo otevřít.');
      return false;
    }
  }
  const remove = ctx.phoneHome.registerApp({ id: 'rooms', title: 'Světy', open });
  const unbind = onAccountChange(client.accountChanged);
  const unwatch = onPremiumChange(changed);
  const hide = () => client.close();
  window.addEventListener('pagehide', hide);
  return {
    step: client.step,
    dispose() {
      disposed = true;
      if (screen && ctx.phone.isOpen && ctx.phone.screen === screen) ctx.phone.close();
      window.removeEventListener('pagehide', hide);
      remove();
      unbind();
      unwatch();
      client.dispose();
    },
  };
}
