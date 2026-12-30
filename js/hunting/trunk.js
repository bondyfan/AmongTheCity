import { isLocked } from '../carlocks.js';
import { sfxOr } from '../audio.js';
import { sameLevel } from '../levelsep.js';
import { carShape } from '../vehicles.js';
import { openTrunkView } from './trunk-view.js';
import { shoulderPose, stow, unload } from './trunk-cargo.js';

function parked(car, stops) {
  if (car.ai || car.proxy || car.securityCopy || car.seats?.[0] || car._driverIn || car.armourModel || car.sinking ||
      car.rescue || car.police || car.damage >= 1 || car._parkKick || !car.mesh?.visible ||
      !car.mesh.userData.carState?.body?.parent) return false;
  if (Math.abs(car.speed ?? 0) <= .15 && Math.abs(car._lat ?? 0) <= .15) return true;
  // Exiting can freeze the final drive step, including its nonzero speed.
  // Accept that snapshot only while the empty vehicle is still where we left it.
  const stop = stops.get(car);
  return car.ctl === null && stop && stop.x === car.x && stop.z === car.z &&
    stop.heading === car.heading && stop.speed === car.speed && stop.lat === car._lat;
}

function behind(ctx, stops) {
  const { player, game } = ctx;
  if (!player?.pos || game?.car || game?.jet || game?.heli || player.inCar || player.boarding || player.exiting ||
      player.bike || player.ragdoll || player.vault || player.held != null || player.grounded === false) return null;
  let best = null, nearest = 1.65 ** 2;
  for (const car of ctx.cars) {
    const dx = player.pos.x - car.x, dz = player.pos.z - car.z;
    if (dx * dx + dz * dz > 20 || !parked(car,stops) || !sameLevel(player.y, car.y)) continue;
    const c = Math.cos(car.heading), s = Math.sin(car.heading);
    const across = dx * c - dz * s, back = dx * s + dz * c;
    if (Math.abs(across) > car.wid * .55 || back < car.len * .5 - .3) continue;
    const shape = carShape(car.kind);
    if (!shape?.S.green || shape.K.green.capEnd || car.kind === 'roadster') continue;
    const gap = back - shape.S.z1;
    const d2 = across * across + gap * gap;
    if (gap >= -.12 && d2 < nearest) {
      nearest = d2;
      best = car;
    }
  }
  return best;
}

export function createHuntTrunk() {
  // A parked car keeps its identity when it leaves and rejoins the parked list.
  // The shared hunting context alone owns cargo. Keep only the moving parts here.
  const active = new Map();
  const stops = new WeakMap();
  let disposed = false;

  function finish(car,state) {
    state.view.dispose();
    active.delete(car);
  }

  function update(ctx) {
    const exit = ctx.player.exiting?.veh;
    if (ctx.game?.car) stops.delete(ctx.game.car);
    if (exit?.ctl === null && !stops.has(exit)) {
      const {x,z,heading,speed,_lat:lat} = exit;
      stops.set(exit,{x,z,heading,speed,lat});
    }
    for (const [car, state] of active) {
      if (!ctx.cars.includes(car) || car.mesh !== state.mesh) {
        finish(car,state);
        continue;
      }
      const {x,z} = ctx.player.pos;
      if (!parked(car,stops) || ctx.game?.car === car || ctx.player?.boarding?.veh === car ||
          (x-car.x)**2 + (z-car.z)**2 > 24**2 || isLocked(car))
        state.open = false;
      const cargo = ctx.cargo(car);
      const motion=state.motion;
      if (motion && motion.animal===cargo) {
        // The handoff happens only once the animal is within reach. Closing
        // early or stepping away reverses the lift with the same cargo owner.
        if (motion.out && (!state.open || ctx.held || behind(ctx,stops)!==car)) motion.out=false;
        motion.t=Math.min(1,Math.max(0,motion.t + ctx.dt*(motion.out ? -1/.64 : 1/.72)));
        motion.move(motion.t,motion.out ? ctx.player : null);
        if (motion.out && motion.t===0) {
          if (!unload(ctx,car,cargo)) motion.move(1);
        } else if (motion.t<1 || motion.out) continue;
      }
      state.motion=null;
      state.k = state.open ? Math.min(1, state.k + ctx.dt / .82) : Math.max(0, state.k - ctx.dt / .64);
      state.view.move(state.k);
      if (!state.k && !state.open) {
        if (cargo) cargo.root.visible=false;
        if ((x-car.x)**2 + (z-car.z)**2 < 36) sfxOr('car_door_slam','door_close',.64,.86);
        finish(car,state);
      }
    }
  }

  function offer(ctx) {
    if (disposed) return null;
    const car = behind(ctx,stops);
    if (!car) return null;
    const state = active.get(car);
    const here = () => !disposed && behind(ctx,stops) === car && active.get(car) === state;
    if (!state) return {
      label: car._lockTried && isLocked(car) ? 'Kufr je zamčený' : 'Otevřít kufr',
      run() {
        if (!here()) return false;
        if (isLocked(car)) {
          car._lockTried = true;
          sfxOr('car_door_locked','door_open',.55);
          ctx.notify('Kufr je zamčený.');
          return true;
        }
        const view = openTrunkView(car), cargo = ctx.cargo(car);
        sfxOr('car_door_open','door_open',.57,.89);
        active.set(car, { open:true, k:0, view, mesh:car.mesh });
        if (cargo) stow(car,cargo,view.spec);
        return true;
      },
    };
    if (!state.open || state.k < 1) return {
      label: state.open ? 'Otevírání kufru' : 'Zavírání kufru',
      run: here,
    };
    const close = {
      label: 'Zavřít kufr',
      run() {
        if (!here() || !state.open) return false;
        state.open = false;
        return true;
      },
    };
    const held = ctx.held, cargo = ctx.cargo(car);
    if (!!held === !!cargo || isLocked(car)) return close;
    if (state.motion) return {label:state.motion.out?'Vykládání úlovku':'Ukládání úlovku',run:here,alt:close};
    return {
      label: held ? 'Naložit úlovek' : 'Vyložit úlovek',
      alt: close,
      run() {
        if (!here() || !state.open || state.motion || isLocked(car) ||
            ctx.held !== held || ctx.cargo(car) !== cargo) return false;
        if (cargo) {
          state.motion={animal:cargo,out:true,t:1,move:stow(car,cargo,state.view.spec)};
          return true;
        }
        const shoulder = shoulderPose(held.root);
        if (!ctx.transfer(car,held,cargo)) return false;
        state.motion={animal:held,out:false,t:0,move:stow(car,held,state.view.spec,true,shoulder)};
        return true;
      },
    };
  }

  function dispose() {
    disposed = true;
    for (const [car,state] of active) finish(car,state);
  }
  return { update, offer, dispose };
}
