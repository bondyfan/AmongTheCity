import { registerChallenges } from '../routes/model.js';
import * as rooms from '../rooms/api.js';
import { invites } from './inbox.js';

export function install(ctx) {
  let app, disposed = false, loading, opening = 0;
  const valid = () => !disposed && !ctx.signal.aborted && !!ctx.profileKey();
  const inbox = invites(rooms, window, fresh => {
    if (!valid()) return;
    app?.inboxChanged();
    if (fresh && !ctx.isBusy()) ctx.hint('Nová výzva v mobilu · Trasy → Otevřít výzvy');
  });
  const offRoom = rooms.onRoomChange(room => app?.roomChanged(room));
  const placeholder = {
    title: 'Výzvy',
    build(root) { root.textContent = 'Načítám výzvy…'; },
    leave() { opening++; },
  };
  const offEditor = registerChallenges(route => {
    if (!valid()) return false;
    if (app) return app.open(route);
    ctx.showPhone(placeholder);
    if (!ctx.phone.isOpen || ctx.phone.screen !== placeholder) return false;
    const request = ++opening;
    loading ??= Promise.all([import('./app.js'), import('./style.css')]);
    loading.then(([mod]) => {
      if (request !== opening || !ctx.phone.isOpen || ctx.phone.screen !== placeholder) return;
      if (!valid()) return ctx.phone.close();
      app ??= mod.createApp(ctx, inbox);
      if (!app.open(route) && ctx.phone.screen === placeholder) {
        ctx.phone.close();
        ctx.hint('Trasa už není dostupná v tomto profilu.');
      }
    }).catch(() => {
      loading = null;
      if (request === opening && valid() && ctx.phone.isOpen && ctx.phone.screen === placeholder) {
        ctx.phone.close();
        ctx.hint('Výzvy se nepodařilo načíst.');
      }
    });
    return true;
  });
  function visibility() {
    if (document.hidden) app?.stop('Výzva přerušena při skrytí hry.');
  }
  document.addEventListener('visibilitychange', visibility);
  return {
    step(dt) { app?.step(dt); },
    dispose() {
      disposed = true;
      offEditor();
      offRoom();
      inbox.dispose();
      document.removeEventListener('visibilitychange', visibility);
      app?.dispose();
      if (ctx.phone.isOpen && ctx.phone.screen === placeholder) ctx.phone.close();
    },
  };
}
