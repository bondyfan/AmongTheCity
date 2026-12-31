import { fill } from '../../../../fuel.js';
import { kindOf } from '../../../../vehicles.js';
import { releaseCar } from '../../car-release.js';
import { pickup } from './site.js';
import { keyring } from './keys.js';

// The same parked cars stay in the fleet through the train and the walk.
// Vehicles.update settles their wheels when the forecourt terrain arrives.
export function prepareCars(ctx) {
  let pair={}, spots, release, retryAt=0;

  function park(name,kind,spot,color) {
    const car=pair[name]=ctx.storyCars.addCar(kind,spot.x,spot.z,spot.h,color);
    // Both cars have collision hulls before the player reaches the forecourt.
    // Even in relaxed play, only the scripted key pickup opens the Mazda.
    car.story=car.storyWaiting=true;
    car._lockDraw=1;
    car.ignition='off';
    fill(car,25);
    return car;
  }
  function dispose() {
    if (!pair) return;
    const {car,lead,keys,second}=pair;
    pair=null;
    release?.();
    keys?.dispose();
    second?.dispose();
    releaseCar(ctx,{},lead);
    releaseCar(ctx,{},car);
  }
  function step() {
    if (!pair) return false;
    if (pair.lead) return true;
    try {
      if (!pair.car) {
        if (retryAt && performance.now()<retryAt) return false;
        spots=pickup(ctx);
        if (!spots) {
          retryAt=performance.now()+1000;
          return false;
        }
        // A later parking sweep must not fill the same spaces on approach.
        if (ctx.parkingLots?.reserveBays && !ctx.parkingLots.reservedBays)
          release=ctx.parkingLots.reserveBays(p=>Math.hypot(p.x-spots.player.x,p.z-spots.player.z)<5 ||
            Math.hypot(p.x-spots.kuba.x,p.z-spots.kuba.z)<5);
        const car=park('car','rx7',spots.player,0x1269d8);
        pair.keys=keyring(car,'032',kindOf(car.kind).axle);
        return false;
      }
      const lead=park('lead','silvia',spots.kuba,0xe34921);
      pair.second=keyring(lead,'033',kindOf(lead.kind).axle);
      return true;
    } catch (error) {
      dispose();
      throw error;
    }
  }
  // A direct restart at the cars can skip either preparation frame.
  function take() {
    if (!pair) return null;
    retryAt=0;
    if (!pair.car) step();
    if (!pair.car || !step()) return null;
    release?.();
    const ready=pair;
    pair=null;
    return ready;
  }
  return {step,take,dispose,get playerCar(){ return pair?.car; }};
}
