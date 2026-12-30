import { FINISH } from '../../../../server-city/races/course.js';
import { MOBILE } from '../../../mobile.js';
import { fill } from '../../../fuel.js';
import { detachCabin } from '../../../vehicles.js';
import { shutDoors } from '../../../cardoor.js';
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

export function mount(ctx,mission) {
  const spot=serviceSpot(ctx);
  if (!spot) {
    mission.fail('Uvolni prostor pro dodávku u cíle závodu.');
    return { update(){}, use(){return false;}, dispose(){} };
  }
  const {player,storyCars}=ctx;
  let van,kuba,view,trip,disposed=false;
  function dispose() {
    if (disposed) return;
    disposed=true;
    trip?.dispose();
    view?.dispose();
    kuba?.dispose();
    if (!van) return;
    if (player.boarding?.veh===van) player.cancelBoarding();
    if (player.doorAnim?.veh===van) player.doorAnim=null;
    // Player's exit step finishes the move to the pavement when the mesh
    // disappears. Cancelling it here would strand the character mid-pose.
    if (ctx.game.car===van || player.inCar===van) storyCars.exitCar();
    shutDoors(van);
    detachCabin(van);
    storyCars.removeCar(van);
  }
  try {
    van=storyCars.addCar('van',spot.x,spot.z,start.h,0xeaeae4);
    Object.assign(van,{story:true,unlocked:true,ignition:'running'});
    fill(van,15);
    kuba=passenger(ctx,{
      x:van.x+Math.cos(start.h)*1.95,
      z:van.z-Math.sin(start.h)*1.95,
    });
    view=scenery(ctx,van);
    trip=drive(ctx,mission,van,kuba,view,MOBILE);
    trip.begin();
  } catch (error) {
    dispose();
    throw error;
  }
  // The host handles both E and mobile Akce, including the normal door
  // animation and taking the driver's seat. No key listeners to detach.
  return {update:trip.update, use(){return false;}, afterCamera:trip.afterCamera, dispose};
}
