import { boardingNow, doorOffer } from './service.js';

// The street action and the phone use the same rider, even when the
// pedestrian budget is zero. Load the phone UI only on demand.
function nearby(ctx) {
  const pos = ctx.player.pos;
  for (const car of ctx.cityLife.buses.traffic?.cars ?? []) {
    if (car.ai?.fixed?.tag && Math.hypot(pos.x-car.x,pos.z-car.z)<20) return true;
  }
  for (const tr of ctx.cityLife.trams?.list ?? []) {
    if (tr.stop && Math.hypot(pos.x-tr.x,pos.z-tr.z)<40) return true;
  }
  return false;
}

export function install(ctx) {
  let app, opening = false, disposed = false, rides, loading, shown, wait=0, pending=false;
  function loadRides() {
    return loading ??= import('./ride.js').then(({makeRides})=>{
      if (!disposed && !ctx.signal.aborted) rides=makeRides(ctx);
    }).catch(error=>{ loading=null; throw error; });
  }
  const action={
    offer:()=>doorOffer(ctx),
    use() {
      const service=doorOffer(ctx);
      if (!service) return false;
      const enter=()=>{
        if (disposed || ctx.signal.aborted || ctx.phone.isOpen || ctx.worldMap?.open) return;
        const error=rides.board(service.key,undefined,true);
        if (error) ctx.hint(error);
      };
      // A bus may be streamed in already at the stop. Consume the first E
      // now, then recheck the same trip and door before taking a step.
      if (rides) enter();
      else if (!pending) {
        pending=true;
        loadRides().then(enter,()=>{
          if (!disposed) ctx.hint('MHD se nepodařilo načíst.');
        }).finally(()=>{pending=false;});
      }
      return true;
    }
  };
  if (ctx.cityLife) ctx.cityLife.busDoor=action;
  function prompt(dt) {
    if ((wait-=dt)>0) return;
    wait=.5;
    if (!ctx.cityLife?.buses || !ctx.player || ctx.player.transitRide || ctx.phone.isOpen ||
        ctx.game.car || ctx.player.inCar || ctx.worldMap?.open || globalThis.document?.body?.dataset?.panelOpen ||
        !nearby(ctx) || ctx.isBusy()) return;
    if (!loading) loadRides().catch(()=>{});
    const service=boardingNow(ctx)[0];
    if (!service || shown===service.key) return;
    shown=service.key;
    if (!action.offer()) ctx.hint('Linka '+service.line.ref+' · Nástup zdarma přes Mobil → MHD');
  }
  async function open() {
    if (opening || disposed || ctx.signal.aborted) return;
    if (!app) {
      opening = true;
      const previous = ctx.phone.screen;
      try {
        const [{ makeTransit }] = await Promise.all([
          import('./screen.js'), import.meta.env?.MODE && import('./transit.css'), loadRides(),
        ]);
        if (disposed || ctx.signal.aborted || !ctx.phone.isOpen || previous !== ctx.phone.screen) return;
        app = makeTransit(ctx,rides);
      } catch {
        if (!disposed && !ctx.signal.aborted) ctx.hint('MHD se nepodařilo načíst.');
        return;
      } finally { opening = false; }
    }
    ctx.showPhone(app.screen);
  }
  const off = ctx.phoneHome.registerApp({ id:'transit', title:'MHD', open });
  return {
    step(dt) { rides?.step(dt); prompt(dt); },
    dispose() {
      disposed = true;
      if (ctx.cityLife?.busDoor===action) delete ctx.cityLife.busDoor;
      off?.();
      app?.dispose();
      rides?.dispose();
      app = null;
    },
  };
}
