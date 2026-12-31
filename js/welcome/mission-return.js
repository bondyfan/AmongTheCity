import { motorwaySave } from '../savespot.js';

// Take a value snapshot. The route and the player's position both change
// throughout a mission. A driver needs a place to stand beside the car.
export function missionStart({player, game, world, trains}) {
  const car = game?.car, p = car ?? player?.pos;
  if (!Number.isFinite(p?.x) || !Number.isFinite(p.z) || player.transitRide ||
      trains?.riding || game?.heli || game?.jet || car?.airborne) return null;
  const h = car?.heading ?? player.heading ?? 0;
  let {x,z} = p;
  if (car) {
    const verge = {};
    if (motorwaySave(world,x,z,h,car.y,verge))
      return {x:verge.px,z:verge.pz,y:verge.py,h};
    const off = (car.wid ?? 1.8) / 2 + 1.1;
    for (const side of [-1,1]) {
      x = car.x + side * off * Math.cos(h);
      z = car.z - side * off * Math.sin(h);
      if (!world?.collide?.({x,z},.42,{interior:true,yLo:car.y,aboveY:car.y+.3})) break;
    }
  }
  const y = car ? world?.supportY?.(x,z,car.y+.3) ?? car.y : player.y;
  return {x,z,y,h};
}

// Called after the scene has released its actors and all its temporary
// vehicles. A borrowed or personal vehicle is parked, never deleted here.
export function returnToStart(ctx, at) {
  if (!Number.isFinite(at?.x) || !Number.isFinite(at.z)) return false;
  const {player,game,world,trains} = ctx;
  if (player.boarding) player.cancelBoarding();
  if (player.bike) ctx.bikes.leave();
  if (trains?.riding) trains.eject();
  if (game?.car || player.inCar || player.exiting) ctx.storyCars?.exitCar();
  if (player.ragdoll) player.endRagdoll?.();
  ctx.resetMissionPlayer?.();
  player.vault = player.held = player.exiting = player.doorAnim = null;
  world?.terrain?.ensure?.(at.x,at.z);
  world?.city?.ensureTiles?.(at.x,at.z)?.catch?.(() => {});
  // The original floor is valid even while the starting tiles reload.
  const y = Number.isFinite(at.y) ? at.y : world?.walkY?.(at.x,at.z) ?? player.y;
  player.pos.x = at.x;
  player.pos.z = at.z;
  player.y = y;
  player.heading = Number.isFinite(at.h) ? at.h : 0;
  player.speed = player.vy = 0;
  player.grounded = true;
  player.jumped = false;
  player.landT = -1;
  player.mesh?.position.set(at.x,y,at.z);
  ctx.career?.transferred?.({x:at.x,z:at.z,y});
  ctx.camReset?.();
  return true;
}
