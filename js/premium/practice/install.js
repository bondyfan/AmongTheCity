import { registerGarageAction } from '../garages/api.js';

// Keep the panel, audio and both instruments off the game's initial load path.
export function install(ctx) {
  const profile = ctx.profileKey();
  if (!profile || ctx.signal.aborted) return {};
  let workshop, pending, disposed = false;
  const available = () => {
    const { game, player: p } = ctx;
    return !disposed && !ctx.signal.aborted && profile === ctx.profileKey() &&
      ctx.graphicsApi === 'webgpu' && !ctx.isBusy() && !ctx.theftActivity?.busy &&
      !game.car && !game.heli && !game.jet && !ctx.trains?.riding && !p.transitRide &&
      p.grounded !== false && !p.inCar && !p.bike && !p.boarding && !p.exiting && !p.doorAnim && !p.ragdoll &&
      !p.vault && !p.held && !ctx.waterPlay?.active && !ctx.hunting?.handsBusy;
  };
  async function open(source, { anchor, canUse } = {}) {
    if (disposed || pending || workshop?.active) return false;
    const phone = source === 'phone';
    const screen = ctx.phone?.screen;
    const valid = () => available() && (phone ? !ctx.inInterior() : canUse?.() === true);
    if (!valid()) {
      ctx.hint('Trénink spustíš pěšky, mimo mise a honičky.');
      return false;
    }
    const request = pending = { source };
    try {
      const { createWorkshop } = await import('./workshop.js');
      if (request !== pending || !valid() || ctx.worldMap?.open) return false;
      if (phone ? !ctx.phone.isOpen || ctx.phone.screen !== screen : document.body.dataset.panelOpen) return false;
      workshop ??= createWorkshop(ctx.input);
      workshop.show({ source, anchor, valid });
      return true;
    } catch (error) {
      workshop?.close();
      if (!disposed) {
        console.warn('[practice]', error);
        ctx.hint('Trénink se nepodařilo otevřít.');
      }
      return false;
    } finally {
      if (pending === request) pending = null;
    }
  }
  const offPhone = ctx.phoneHome.registerApp({ id: 'practice', title: 'Zámky', open: () => open('phone') });
  const offGarage = registerGarageAction({
    id: 'practice', title: 'Trénink zámků', open: options => open('garage', options),
  });
  const offActivity = ctx.registerActivity?.('practice', () => !!workshop?.playing);
  function leave() {
    if (pending?.source === 'garage') pending = null;
    if (workshop?.active === 'garage') workshop.close();
  }
  // makePanel closes the selector during window capture. The garage also
  // listens there and would otherwise see an unblocked Escape on this event.
  function dismissed(event) {
    if (event.key === 'Escape' && event.cancelBubble && ctx.inInterior() &&
        event.target?.closest?.('.atc-practice, .atc-lock, .atc-start')) event.stopImmediatePropagation();
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    pending = null;
    ctx.signal.removeEventListener('abort', dispose);
    window.removeEventListener('keydown', dismissed, true);
    window.removeEventListener('atc:garage-leave', leave);
    offGarage();
    offPhone?.();
    offActivity?.();
    workshop?.close();
    workshop = null;
  }
  window.addEventListener('keydown', dismissed, true);
  window.addEventListener('atc:garage-leave', leave);
  ctx.signal.addEventListener('abort', dispose, { once: true });
  return {
    step() {
      if (workshop?.active && !available()) workshop.close();
    },
    dispose,
  };
}
