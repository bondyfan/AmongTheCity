import { onPremiumChange } from '../access.js';
import { bindFleet, fleetProfile } from './model.js';
import { fleetScreen } from './screen.js';

export function install(ctx) {
  const unbind = bindFleet(ctx);
  if (!unbind) return;
  const garage = ctx.career.debug.garage;
  const screen = fleetScreen(garage);
  const unregister = ctx.phoneHome?.registerApp({
    id:'fleet', title:screen.title, badge:() => garage.choosing,
    open:() => { if (fleetProfile(garage)) ctx.showPhone(screen); },
  });
  const unsubscribe = onPremiumChange(() => { if (fleetProfile(garage)) garage.accessChanged(); });
  garage.accessChanged();
  return { dispose() {
    unsubscribe();
    unregister?.();
    if (ctx.phone?.screen === screen && ctx.phone.isOpen) ctx.phone.close();
    unbind();
  } };
}
