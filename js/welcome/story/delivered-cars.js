import { setHeadlights } from '../../car-lights.js';

// Keep the physical car and its parking hull, never the mission, its actors
// or its callbacks. One slot per vehicle in the story, including on replays.
const deliveries = new WeakMap();
const slot = (n, kind) => (n === 6 ? 5 : n) + '/' + kind;
const registered = (ctx, car) => ctx.vehicles?.cars?.has(car) ?? !!car.mesh?.parent;

function retire(ctx, car) {
  if (!car.delivered || car.owned || car === ctx.loanCar) return;
  if (ctx.player.boarding?.veh === car) ctx.player.cancelBoarding();
  if (!car.sinking && registered(ctx, car)) ctx.storyCars.removeCar(car);
  else {
    // WaterPlay or the world may already have released the mesh.
    const index = ctx.parked?.indexOf(car);
    if (index >= 0) ctx.parked.splice(index, 1);
  }
}

export function parkDelivery(ctx, n, car) {
  let cars = deliveries.get(ctx);
  if (!cars) deliveries.set(ctx, cars = new Map());
  const key = slot(n, car.kind);
  const previous = cars.get(key);
  if (previous && previous !== car) retire(ctx, previous);
  car.seats?.fill(null);
  car.ctl = car.ai = car.dryStart = null;
  car.blink = car._litT = 0;
  car.ignition = 'off';
  car.story = true;
  car.delivered = n;
  car.unlocked = false;
  car._lockDraw = 1;
  car._lockTried = true;
  setHeadlights(car, false);
  if (!ctx.parked?.includes(car)) ctx.storyCars.offer?.(car);
  cars.set(key, car);
}

// A waiting scene can point at the locked car without owning it. Changing
// the navigation before starting the next mission must not destroy it.
export function peekDeliveredCar(ctx, n, kind, start) {
  const cars = deliveries.get(ctx), key = slot(n, kind);
  const car = cars?.get(key);
  if (!car || car.delivered !== n) return null;
  if (!registered(ctx, car) || !car.mesh?.parent || car.gone || car.sinking ||
      car.owned || car === ctx.loanCar || car.damage >= 1 ||
      Math.hypot(car.x - start.x, car.z - start.z) > 55) {
    cars.delete(key);
    retire(ctx, car);
    return null;
  }
  return car;
}

// A following scene takes sole responsibility, including on a failed start.
export function takeDeliveredCar(ctx, n, kind, start) {
  const car = peekDeliveredCar(ctx, n, kind, start);
  if (!car) return null;
  deliveries.get(ctx).delete(slot(n, kind));
  if (ctx.player.boarding?.veh === car) ctx.player.cancelBoarding();
  delete car.delivered;
  setHeadlights(car, undefined);
  return car;
}

// A replay brings its own cars. Do not leave an earlier attempt's truck
// blocking the ramp or a second copy of the same car at the destination.
export function clearDeliveries(ctx, replay) {
  const cars = deliveries.get(ctx);
  if (!cars) return;
  for (const [key, car] of cars) {
    if (replay != null && car.delivered !== replay && !(replay === 5 && car.delivered === 6)) continue;
    cars.delete(key);
    retire(ctx, car);
  }
  if (!cars.size) deliveries.delete(ctx);
}
