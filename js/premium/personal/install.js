import { personalSettings } from './model.js';
import { ringtone } from './ring.js';
import { onPremiumChange } from '../access.js';

export function install(ctx) {
  const { phone, phoneHome } = ctx;
  const prefs = personalSettings(ctx);
  if (!prefs.current()) return;
  const { dataset } = phone.panel.card;
  let screen, opening = false, disposed = false, incoming;
  function apply() {
    if (disposed || !prefs.current()) return;
    dataset.theme = prefs.value.theme;
    dataset.wall = prefs.value.wall;
  }
  function ring() {
    if (disposed || !prefs.current()) return;
    screen?.stopPreview();
    incoming?.stop();
    return incoming = ringtone(prefs.value.ring, true);
  }
  async function open() {
    if (disposed || opening || !prefs.current()) return;
    opening = true;
    try {
      const { profileScreen } = await import('./screen.js');
      if (disposed || !prefs.current() || !phone.isOpen || phone.screen !== phoneHome) return;
      screen ??= profileScreen(ctx, prefs, apply);
      phone.show(screen);
    } catch (error) {
      if (!disposed) ctx.hint?.('Profil se nepodařilo otevřít.');
      console.warn('[personal]', error);
    } finally { opening = false; }
  }
  function storage(event) {
    if (event.key !== prefs.key && event.key !== null) return;
    prefs.load();
    apply();
    if (screen && phone.isOpen && phone.screen === screen) screen.refresh();
  }
  apply();
  phone.ring = ring;
  const unregister = phoneHome.registerApp({ id: 'personal', title: 'Můj profil', open });
  const unsubscribe = onPremiumChange(() => {
    if (screen && phone.isOpen && phone.screen === screen) screen.refresh();
  });
  window.addEventListener('storage', storage);
  return { dispose() {
    if (disposed) return;
    disposed = true;
    unregister?.();
    unsubscribe();
    window.removeEventListener('storage', storage);
    incoming?.stop();
    screen?.stopPreview();
    if (screen && phone.screen === screen) phone.close();
    if (phone.ring === ring) {
      delete phone.ring;
      delete dataset.theme;
      delete dataset.wall;
    }
  } };
}
