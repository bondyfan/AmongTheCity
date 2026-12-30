// The career owns all data. Only the current game world can expose a garage.
let session;
function current() {
  if (!session) return null;
  const { ctx, garage, profile } = session;
  return !ctx.signal?.aborted && ctx.profileKey() === profile &&
    ctx.career.debug.garage === garage ? garage : null;
}

export const activeCar = () => current()?.car ?? null;
export const activeCarId = () => activeCar()?.fleetId ?? null;
export const listCars = () => current()?.listCars() ?? [];
export const selectCar = id => current()?.selectCar(id) ?? false;
export const fleetProfile = garage => garage && current() === garage ? session.profile : null;

export function notifyFleet(garage) {
  if (current() !== garage || typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('atc:fleet-change', {
    detail: { activeId:activeCarId(), cars:listCars() },
  }));
}

export function bindFleet(ctx) {
  const profile = ctx.profileKey(), garage = ctx.career.debug.garage;
  if (!profile || !garage) return;
  const binding = { ctx, garage, profile };
  session = binding;
  garage.available = () => current() === garage && !ctx.isBusy() && !ctx.hunting?.handsBusy &&
    !ctx.waterPlay?.active && !ctx.player?.transitRide;
  return () => {
    if (session !== binding) return;
    session = null;
    garage.available = () => false;
  };
}
