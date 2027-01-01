import { motorwaySave } from '../savespot.js';
import { parkMotion } from '../carcontrol.js';

// Scene objects never go into the JSON checkpoint. Existing parked vehicles
// can move back, but we must not mint another car, title, tank or payout.
const street = new WeakMap();
const eligible = car => !car.story && !car.storyWaiting && !car.ai && !car.service &&
  !car.proxy && !car.pursuit && !car.sinking && !car.gone && !car.fleetStored && !car.testDrive;

function snapshot(car) {
  const {kind,x,y,z,heading,damage=0,ignition,_fuel,_fuelGen,fleetId} = car;
  return {kind,x,y,z,heading,damage,ignition,_fuel,_fuelGen,fleetId,owned:!!car.owned};
}

export function missionStart({player, game, world, trains, parked, loanCar, vitals}) {
  const car = game?.car, p = car ?? player?.pos;
  if (!Number.isFinite(p?.x) || !Number.isFinite(p.z) || player.transitRide ||
      trains?.riding || game?.heli || game?.jet || car?.airborne) return null;
  const h = car?.heading ?? player.heading ?? 0;
  let {x,z} = p;
  let y = player.y;
  if (car) {
    // Safe fallback if the original driver vehicle is no longer available.
    const verge = {};
    if (motorwaySave(world,x,z,h,car.y,verge)) {
      ({px:x,pz:z,py:y} = verge);
    } else {
      const off = (car.wid ?? 1.8) / 2 + 1.1;
      for (const side of [-1,1]) {
        x = car.x + side * off * Math.cos(h);
        z = car.z - side * off * Math.sin(h);
        if (!world?.collide?.({x,z},.42,{interior:true,yLo:car.y,aboveY:car.y+.3})) break;
      }
      y = world?.supportY?.(x,z,car.y+.3) ?? car.y;
    }
  }
  const at = {x,z,y,h};
  if (vitals?.hp) at.body = {hp:vitals.hp(),armour:vitals.armour?.(),energy:vitals.energy?.()};
  if (car && eligible(car)) at.driver = {...snapshot(car),loan:car === loanCar};
  const nearby = new Map();
  for (const other of parked ?? []) {
    if (other !== car && eligible(other) && Math.hypot(other.x-x,other.z-z)<45)
      nearby.set(other,snapshot(other));
  }
  street.set(at,{car,nearby});
  return at;
}

function restoreCar(ctx,car,saved) {
  if (!car || !eligible(car) || car.kind !== saved.kind || car.seats?.some(Boolean) ||
      saved.owned !== !!car.owned || (saved.fleetId != null && car.fleetId !== saved.fleetId) ||
      (ctx.vehicles?.cars && !ctx.vehicles.cars.has(car)) ||
      ![saved.x,saved.y,saved.z,saved.heading].every(Number.isFinite)) return false;
  if ((car.damage ?? 0)>saved.damage) ctx.storyCars?.mend?.(car);
  parkMotion(car);
  const {x,y,z,heading,damage,ignition} = saved;
  Object.assign(car,{x,y,z,heading,damage,ignition,air:false,airborne:false,
    _rammedT:0,_pv:0,_acc:0,_pitch:0,_roll:0,impactV:0,impactWith:null,impactVx:0,impactVz:0,impactCos:0});
  if (saved._fuelGen === car._fuelGen && Number.isFinite(saved._fuel)) car._fuel = saved._fuel;
  car.mesh?.position.set(x,y,z);
  if (car.mesh) car.mesh.rotation.y = heading;
  return true;
}

export function resetPursuit(ctx) {
  ctx.clearMissionCrime?.();
  ctx.wanted?.clear?.();
  ctx.police?.reset?.();
}

// Down handlers can already have started a hospital transfer. Reviving
// here cancels that timer without taking a hospital fee under the panel.
export function stopMissionDeath(ctx) {
  if (!ctx.vitals?.down?.()) return;
  if (ctx.game?.car || ctx.player.inCar) ctx.storyCars?.exitCar();
  ctx.resetMissionPlayer?.();
}

// Restore the physical checkpoint without rolling back the career or wallet.
export function returnToStart(ctx, at) {
  const {player,game,world,trains} = ctx;
  if (player.boarding) player.cancelBoarding();
  if (player.bike) ctx.bikes.leave();
  if (trains?.riding) trains.eject();
  if (game?.car || player.inCar || player.exiting) ctx.storyCars?.exitCar();
  if (player.ragdoll) player.endRagdoll?.();
  ctx.resetMissionPlayer?.();
  resetPursuit(ctx);
  player.vault = player.held = player.exiting = player.doorAnim = null;
  if (!Number.isFinite(at?.x) || !Number.isFinite(at.z)) return false;
  if (at.body) ctx.vitals?.restore?.(at.body);
  const refs = street.get(at);
  for (const [car,saved] of refs?.nearby ?? []) restoreCar(ctx,car,saved);
  let {x,z,y,h} = at;
  const saved = at.driver;
  if (saved && ctx.resumeMissionCar) {
    const car = refs?.car ?? (saved.loan ? ctx.loanCar :
      saved.fleetId && ctx.parked?.find(c => c.owned && c.fleetId === saved.fleetId));
    if (restoreCar(ctx,car,saved)) {
      ctx.resumeMissionCar(car);
      ({x,z,y,heading:h} = car);
    }
  }
  world?.terrain?.ensure?.(x,z);
  world?.city?.ensureTiles?.(x,z)?.catch?.(() => {});
  if (!Number.isFinite(y)) y = world?.walkY?.(x,z) ?? player.y;
  Object.assign(player.pos,{x,z});
  player.y = y;
  player.heading = Number.isFinite(h) ? h : 0;
  player.speed = player.vy = 0;
  player.grounded = true;
  player.jumped = false;
  player.landT = -1;
  if (!player.inCar) player.mesh?.position.set(x,y,z);
  ctx.career?.transferred?.({x,z,y});
  ctx.camReset?.();
  return true;
}
