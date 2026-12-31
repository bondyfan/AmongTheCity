import { setDriver, setPassenger, shutDoors } from '../../cardoor.js';
import { parkMotion } from '../../carcontrol.js';
import { detachCabin } from '../../vehicles.js';
import { parkDelivery } from './delivered-cars.js';
export { peekDeliveredCar, takeDeliveredCar } from './delivered-cars.js';

function vacate({ player, game, storyCars }, car) {
  // WaterPlay owns the escape animation and the submerged mesh. Don't
  // respawn a temporary mission car at its old pickup when it sinks.
  if (car.sinking) car.dryStart = null;
  if (player.boarding?.veh === car) player.cancelBoarding();
  if (player.doorAnim?.veh === car) player.doorAnim = null;
  if (game?.car === car || player.inCar === car || player.exiting?.veh === car) storyCars.exitCar?.();
  if (car.sinking) return;
  shutDoors(car);
  setDriver(car, null);
  setPassenger(car, null);
  detachCabin(car);
}

function remove(ctx, car) {
  vacate(ctx, car);
  ctx.storyCars.removeCar(car);
}

function handOver(ctx, n, car) {
  if (!car.story || car.damage >= 1) return false;
  vacate(ctx, car);
  parkMotion(car);
  parkDelivery(ctx, n, car);
  return true;
}

// The controller decides after the final police check. Until then a scene
// unloading a prop, an interrupted load or a failure always removes the car.
export function releaseCar(ctx, mission, car) {
  if (!car || car.owned || car === ctx.loanCar) return;
  if (!car.sinking && !car.gone && car.mesh?.parent && mission.deferCar?.(car, remove, handOver)) {
    if (ctx.player.inCar === car && ctx.player.seat === 1) {
      // Tereza's scripted drive stops with the chase. E now exits normally.
      parkMotion(car);
      car.seats[0] = null;
      setDriver(car, null);
    }
    return;
  }
  remove(ctx, car);
}
