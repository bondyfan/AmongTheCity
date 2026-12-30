import * as access from '../access.js';
import * as fleet from '../fleet/model.js';
import { currentRoom } from '../rooms/api.js';

let active;

// For a garage exit with an explicit request to bring the selected car.
export async function requestCar(id) {
  const session = active;
  if (!session || !id) return false;
  const app = await session.load();
  if (!app || session !== active) return false;
  const result = app.service.request('car',id);
  app.report(session.ctx,result);
  return result.ok;
}

export function install(ctx) {
  const profile = ctx.profileKey(), placement = ctx.placement;
  if (!profile || !placement?.ctx || ctx.graphicsApi !== 'webgpu') return;
  let app, pending, disposed = false;
  const valid = () => !disposed && !ctx.signal.aborted && ctx.profileKey() === profile &&
    ctx.placement === placement && ctx.graphicsApi === 'webgpu';
  async function load() {
    if (!valid()) return;
    if (app) return app;
    return pending ??= Promise.all([import('./service.js'),import('./screen.js')])
      .then(([{ createDelivery },{ deliveryScreen, report }]) => {
        if (!valid()) return;
        const service = createDelivery(ctx, { access, fleet, currentRoom });
        return app = { service, screen:deliveryScreen(ctx,service), report };
      })
      .catch(() => {
        pending = null;
        if (valid()) ctx.hint('Přistavení se nepodařilo načíst.');
      });
  }
  const session = active = { ctx, load };
  const unregister = ctx.phoneHome.registerApp({
    id:'delivery', title:'Přistavení',
    async open() {
      const next = await load();
      if (next && valid() && ctx.phone.isOpen && ctx.phone.screen === ctx.phoneHome)
        ctx.showPhone(next.screen);
    },
  });
  return {
    step(dt) { app?.service.step(dt); },
    dispose() {
      disposed = true;
      if (session === active) active = null;
      unregister?.();
      if (app && ctx.phone.isOpen && ctx.phone.screen === app.screen) ctx.phone.close();
      app?.service.dispose();
      app = null;
    },
  };
}
