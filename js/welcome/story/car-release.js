import { setDriver, shutDoors } from '../../cardoor.js';
import { parkMotion } from '../../carcontrol.js';
import { detachCabin } from '../../vehicles.js';

function remove({ player, game, storyCars }, car) {
  // WaterPlay owns the escape animation and the submerged mesh. Don't
  // respawn a temporary mission car at its old pickup when it sinks.
  if (car.sinking) car.dryStart = null;
  if (player.boarding?.veh === car) player.cancelBoarding();
  if (player.doorAnim?.veh === car) player.doorAnim = null;
  if (game?.car === car || player.inCar === car || player.exiting?.veh === car) storyCars.exitCar?.();
  if (car.sinking) return;
  shutDoors(car);
  setDriver(car, null);
  detachCabin(car);
  storyCars.removeCar(car);
}

// Only a manual cancellation can defer disposal. A failure ends the ride now.
export function releaseCar(ctx, mission, car) {
  if (!car) return;
  if (!car.sinking && !car.gone && car.mesh?.parent && mission.deferCar?.(car, remove)) {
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
