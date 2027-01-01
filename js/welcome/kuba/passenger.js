import { Player, localSeatAnchor } from '../../player.js';
import { entryDoor } from '../../carentry.js';
import { WALK } from '../../config.js';
import { hullContains, makeRoute, planRound } from '../../carhull.js';
import { setDoor, setPassenger } from '../../cardoor.js';
import { sfx } from '../../audio.js';
import { distance } from './route.js';
import { STATION_HOST as host } from '../station-meet.js';
import { walkAway } from './walk-away.js';
import { parkMotion } from '../../carcontrol.js';

const shut = () => sfx('door_close',.57);

// Check where Player needs to stand before claiming or releasing the seat.
// The handle approach and the step down from the seat are different spots.
function clearDoor(world,car,entering) {
  const door = entryDoor(car,1);
  const stand = entering && door?.stand;
  const x = stand ? stand.x : car.wid/2 + (door ? .78 : .9);
  const z = stand ? stand.z : localSeatAnchor(car,1).z;
  const c = Math.cos(car.heading), s = Math.sin(car.heading);
  const feet = {x:car.x+x*c+z*s,z:car.z-x*s+z*c};
  return (entering || (distance(feet,host)>1.1 && !hullContains(car,host.x,host.z,.8))) &&
    Math.abs(world.walkY(feet.x,feet.z)-car.y)<.5 &&
    !world.collide(feet,WALK.radius,{yLo:car.y,aboveY:car.y+.3});
}

export function passenger(ctx, spot) {
  // A local second body, with its own inputs and the same door and seat
  // controller as the driver. This uid casts m06 from the game's catalogue.
  const body = new Player(ctx.scene,spot.x,spot.z,Math.PI,'welcome-kuba');
  body.mesh.name = 'Kuba';
  body.mesh.position.y = body.y = ctx.world.walkY(spot.x,spot.z);
  const input = { keys:new Set(), moveX:0, moveZ:0 };
  const walk = { world:ctx.world, input, camYaw:0 };
  const around = makeRoute();
  let greeting = 0, lastCar = null;
  function approach(dt) {
    let dx = host.x-body.pos.x, dz = host.z-body.pos.z;
    const left = Math.hypot(dx,dz);
    if (left<=1.35 || greeting) {
      input.moveZ = 0;
      greeting += dt;
      return;
    }
    // The driver's own hull is omitted from world.collide. Go round
    // the nearest end if the passenger door opens away from the organizer.
    const car = lastCar;
    if (car && distance(body.pos,car)<6 && !hullContains(car,host.x,host.z,.5)) {
      const c = Math.cos(car.heading), s = Math.sin(car.heading);
      const x = body.pos.x-car.x, z = body.pos.z-car.z;
      const u = x*c-z*s, v = x*s+z*c;
      planRound(car.wid/2,car.len/2,.56,u,v,u+dx*c-dz*s,v+dx*s+dz*c,around);
      dx = (around.x[0]-u)*c+(around.z[0]-v)*s;
      dz = (around.z[0]-v)*c-(around.x[0]-u)*s;
    }
    input.moveZ = -Math.min(.88,left-1);
    walk.camYaw = Math.atan2(-dx,-dz);
  }
  let released = false;
  function dispose() {
    const car = body.inCar ?? body.boarding?.veh ?? body.exiting?.veh;
    if (body.inCar && car.seats?.[1]===body) setPassenger(car,null);
    if (car?._door?.seat===1) setDoor(car,1,0);
    body.dispose();
  }
  function departure() {
    let age = 0, heading;
    return {
      start() {
        const car = body.inCar ?? body.exiting?.veh ?? body.boarding?.veh;
        if (!car || car.sinking || car.gone || body.ragdoll) return false;
        if (body.boarding) body.cancelBoarding();
        if (body.inCar) {
          if (car === ctx.game.car) parkMotion(car);
          if (!body.beginExit({onShut:shut})) return false;
        }
        heading = car.heading-Math.PI/2;
        body.mesh.name = 'Kuba · odchod';
        return true;
      },
      step(dt) {
        if (!age && body.exiting) sfx('door_open',.48);
        age += dt;
        if (!body.exiting) {
          walk.camYaw = heading;
          input.moveZ = -.76;
          const x = body.pos.x, z = body.pos.z;
          body.update(dt,walk);
          if (dt>.01 && Math.hypot(body.pos.x-x,body.pos.z-z)<dt*.15) heading += dt*2;
        } else body.update(dt,walk);
        return age>7 || distance(body.pos,ctx.player.pos)>45;
      },
      dispose,
    };
  }
  return {
    body,
    // The convoy advances the car after Player.update. Walking, boarding
    // and the train aisle already update body.pos in world coordinates.
    position: () => body.mesh.parent && !body.inCar?.gone ? body.inCar ?? body.pos : null,
    board(car,requireDoor = false) {
      if (!car || car.seats?.[1] || (requireDoor && !entryDoor(car,1)) || !clearDoor(ctx.world,car,true)) return false;
      return body.boardVehicle(car,1,{ onDoor:()=>sfx('door_open',.55), onShut:shut });
    },
    leave() {
      lastCar = body.inCar;
      if (!clearDoor(ctx.world,lastCar,false)) return false;
      if (!body.beginExit({onShut:shut})) return false;
      sfx('door_open',.55);
      return true;
    },
    update(dt,walking) {
      if (walking) approach(dt);
      body.update(dt,walk);
      return greeting>=5;
    },
    dispose() {
      if (released) return;
      released = true;
      if (!walkAway(ctx,departure())) dispose();
    },
  };
}
