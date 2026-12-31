import { hasPremium, premiumStatus } from '../access.js';
import { offerPremium } from '../offers.js';
import { activeHome } from '../homes/model.js';
import { bindJourney } from './journey.js';
import { createController } from './controller.js';
import { travelScreen } from './phone.js';
import { showFilm } from './film.js';

export function install(ctx) {
  if (import.meta.env?.MODE) import('./travel.css');
  const controller = createController(ctx, {
    activeHome, showFilm,
    allowed: hasPremium,
    offer(kind) {
      if (!premiumStatus().ready) return ctx.hint('Premium teď nelze ověřit.');
      return offerPremium('travel', { source: kind, anchor: document.activeElement });
    },
  });
  const unbind = bindJourney(controller);
  const unregister = ctx.registerActivity('travel', () => controller.active);
  const screen = travelScreen(ctx, activeHome, controller.request);
  const open = () => {
    if (!controller.active && !ctx.signal.aborted) ctx.showPhone(screen);
  };
  const removeApp = ctx.phoneHome.registerApp({ id: 'travel', title: screen.title, open });
  ctx.signal.addEventListener('abort', dispose, { once: true });
  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    ctx.signal.removeEventListener('abort', dispose);
    unbind();
    unregister();
    removeApp?.();
    if (ctx.phone.screen === screen) ctx.phone.close();
  }
  return {
    step: controller.step,
    dispose,
  };
}
