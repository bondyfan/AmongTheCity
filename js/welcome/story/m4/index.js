import { FINISH } from '../../../../server-city/races/course.js';
import { MOBILE } from '../../../mobile.js';
import { fill } from '../../../fuel.js';
import { releaseCar } from '../car-release.js';
import { waitingCar } from '../waiting.js';
import { passenger } from '../../kuba/passenger.js';
import { distance } from './route.js';
import { drive } from './drive.js';
import { scenery } from './scene.js';

export const start = { x:FINISH.x, z:FINISH.z, h:2.31, label:'Lidl · Dubina' };

// Leave the finish and the painted parking bays free. The first stretch of
// the lane is about 27 m long and the second another 67 m behind the finish.
function serviceSpot(ctx) {
  const others=[...ctx.parked,ctx.game.car].filter(Boolean);
  for (const metres of [10,6,-9,-16,-23,-30,-38,-46,-54]) {
    const x=start.x-Math.sin(start.h)*metres, z=start.z-Math.cos(start.h)*metres;
    const spot={x,z};
    if (distance(spot,ctx.player.pos)<3.6) continue;
    if (others.some(c=>distance(c,spot)<(c.len??5)*.5+3.1)) continue;
    return spot;
  }
}

function arrival(ctx) {
  const spot=serviceSpot(ctx);
  if (!spot) return;
  const car=ctx.storyCars.addCar('van',spot.x,spot.z,start.h,0xeaeae4);
  try {
    const kuba=passenger(ctx,{
      x:car.x+Math.cos(start.h)*1.95,
      z:car.z-Math.sin(start.h)*1.95,
    });
    return { car, kuba };
  } catch (error) {
    ctx.storyCars.removeCar(car);
    throw error;
  }
}

export function stage(ctx) {
  const cast=arrival(ctx);
  if (cast) return waitingCar(ctx,cast,()=>cast.kuba.dispose());
}

export function mount(ctx,mission) {
  const cast=mission.waiting?.take() ?? arrival(ctx);
  if (!cast) {
    mission.fail('Uvolni prostor pro dodávku u cíle závodu.');
    return { update(){}, use(){return false;}, dispose(){} };
  }
  const {car:van,kuba}=cast;
  let view,trip,disposed=false;
  function dispose() {
    if (disposed) return;
    disposed=true;
    trip?.dispose();
    view?.dispose();
    kuba?.dispose();
    releaseCar(ctx,mission,van);
  }
  try {
    Object.assign(van,{story:true,unlocked:true,ignition:'running'});
    fill(van,15);
    view=scenery(ctx,van);
    trip=drive(ctx,mission,van,kuba,view,MOBILE);
    trip.begin();
  } catch (error) {
    dispose();
    throw error;
  }
  // The host handles both E and mobile Akce, including the normal door
  // animation and taking the driver's seat. No key listeners to detach.
  return {kubaPosition:kuba.position, update:trip.update, use(){return false;}, afterCamera:trip.afterCamera, dispose};
}
