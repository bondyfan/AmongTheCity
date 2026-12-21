import { nowMs } from './worldclock.js';
import { Helicopter } from './helicopter.js';
import { Fighter } from './aircraft.js';
import { unlock } from './carlocks.js';
import { aircraft } from './spawn-space.js';
import { expired } from './world-repairs.js';

export { expired };

export const spawnId = id => typeof id === 'string' && /^s:\d{1,10}-\d{1,10}-\d{1,10}$/.test(id);
export const newLife = () => ({born:Math.floor(nowMs()), used:false, away:null});
export const validLife = v => v && typeof v.used==='boolean' && Number.isSafeInteger(v.born) &&
  v.born>=0 && v.born<=nowMs()+10000 &&
  (v.away===null || (Number.isSafeInteger(v.away) && v.away>=v.born && v.away<=nowMs()+10000));

export function addAircraft(ctx, kind, x, z, h) {
  const heli=kind==='heli';
  const v=new (heli ? Helicopter : Fighter)(ctx.scene,x,z,h,ctx.world);
  v.spawnKind=kind;
  (heli ? ctx.helis : ctx.fighters).push(v);
  return v;
}

export function removeSpawn(ctx, v) {
  const list=v.spawnKind==='heli' ? ctx.helis : v.spawnKind==='gripen' ? ctx.fighters : ctx.parked;
  const i=list.indexOf(v);
  if (i>=0) list.splice(i,1);
  if (v.spawnKind==='heli') {
    v.mesh.removeFromParent();
    v.model.release();
  } else if (v.spawnKind==='gripen') v.dispose();
  else ctx.vehicles.remove(v);
}

export function placeVehicle(ctx, pos) {
  const {kind,x,z,heading:h}=pos;
  let v;
  if (aircraft(kind)) v=addAircraft(ctx,kind,x,z,h);
  else {
    v=ctx.vehicles.add(kind,x,z,h);
    unlock(v);
    ctx.parked.push(v);
  }
  if (ctx.roomCars) ctx.roomCars.spawn(v);
  else {
    v.spawnLife=newLife();
    ctx.solo.add(v);
  }
  return v;
}

export function tickSolo(ctx, now=nowMs()) {
  const {player,game,solo}=ctx;
  for (const v of solo) {
    if (v.owned || !v.mesh.parent) {
      solo.delete(v);
      delete v.spawnLife;
      continue;
    }
    const life=v.spawnLife;
    if (v===player.inCar || v===game.car || v===game.jet || v===game.heli) {
      life.used=true;
      life.away=null;
      continue;
    }
    if (v===player.boarding?.veh || v===player.exiting?.veh || v.seats?.some(Boolean)) continue;
    if (expired(life,v,player,null,now)) {
      solo.delete(v);
      removeSpawn(ctx,v);
    }
  }
}
