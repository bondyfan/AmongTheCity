import * as access from '../access.js';
import * as homes from '../homes/model.js';
import * as rooms from '../rooms/api.js';
import * as visits from '../visits/api.js';
import { offerPremium } from '../offers.js';
import { createJobs } from './game.js';

export function install(ctx) {
  if (!ctx.profileKey() || ctx.signal.aborted || ctx.regionId() !== 'cz' || ctx.graphicsApi !== 'webgpu') return;
  const game = createJobs(ctx, { access, homes, rooms, visits, offerPremium });
  const off = ctx.registerActivity('jobs', game.active);
  let screen, closed = false;
  async function open() {
    const source = ctx.phone.screen;
    try {
      if (!screen) {
        const [ui] = await Promise.all([
          import('./screen.js'),
          import.meta.env?.MODE && import('./jobs.css'),
        ]);
        if (closed || !ctx.phone.isOpen || ctx.phone.screen !== source) return;
        screen ??= ui.jobsScreen(game);
      }
      if (!closed && !ctx.signal.aborted) ctx.showPhone(screen);
    } catch (error) {
      if (!closed) ctx.hint('Zakázky se nepodařilo otevřít. Zkus to znovu.');
      console.warn('[jobs]', error);
    }
  }
  const remove = ctx.phoneHome.registerApp({ id: 'jobs', title: 'Zakázky', open, badge: game.badge });
  function dispose() {
    if (closed) return;
    closed = true;
    ctx.signal.removeEventListener('abort', dispose);
    off();
    remove?.();
    if (screen && ctx.phone.screen === screen && ctx.phone.isOpen) ctx.phone.close();
    game.dispose();
  }
  ctx.signal.addEventListener('abort', dispose, { once: true });
  return { step: game.step, dispose };
}
