import { sameLevel } from '../../levelsep.js';
import { tilesReady } from '../../startplace.js';
import { canInteract } from '../activity.js';
import { isPursued } from '../police-rule.js';
import { pickupHint } from '../kuba/pickup.js';
import { distance } from '../kuba/route.js';
import { chapter } from './chapters.js';

const names = { 1:'Hoď mě na nádraží', '7A':'Poslední vlak', '7B':'Pod Kunětickou horou' };
const who = { 1:'Kuba', 2:'Kuba', 4:'Kuba u dodávky', 5:'Kuba u haly', 6:'Terezino BMW',
  7:'Tereza a Kuba', '7A':'Vaškova garáž', '7B':'Vaškova garáž', garage:'Vaškova garáž',
  8:'Vašek u Fabie', 9:'Mercedes 017' };

// A staged vehicle stays in the simulation. Only the active mission can
// offer its doors, run its engine, change the clock or play the dialogue.
export function waitingCar(ctx,cast,clear) {
  const { car, kuba } = cast;
  car.story = car.storyWaiting = true;
  let owned = true;
  return {
    at:cast.at ?? kuba?.body.pos ?? car,
    update(dt) {
      if (kuba) idle(ctx,kuba,dt);
      cast.update?.(dt);
    },
    take() {
      if (!owned) return;
      owned = false;
      delete car.storyWaiting;
      return cast;
    },
    dispose() {
      if (!owned) return;
      owned = false;
      try { clear?.(); }
      finally { ctx.storyCars.removeCar(car); }
    },
  };
}

function idle(ctx,friend,dt) {
  const p = friend.body.pos, to = ctx.player.pos;
  friend.body.heading = Math.atan2(p.x-to.x,p.z-to.z);
  friend.update(dt,false);
}

export function waitingFriend(ctx,friend) {
  return {
    at:friend.body.pos,
    update(dt) { if (friend) idle(ctx,friend,dt); },
    takeKuba() { const actor = friend; friend = null; return actor; },
    dispose() { friend?.dispose(); friend = null; },
  };
}

function onFoot(ctx,at) {
  const { player:p, game:g } = ctx;
  return canInteract(ctx) && !ctx.finishingRide && !g.car && !p.inCar && !p.boarding &&
    !p.exiting && !p.doorAnim && !p.bike && !p.vault && !p.transitRide && !p.ragdoll &&
    !g.jet && !g.heli && !ctx.trains?.riding && p.held == null && !ctx.vitals?.down?.() &&
    p.grounded !== false && sameLevel(p.y,at.y ?? ctx.world?.walkY?.(at.x,at.z));
}

// A load may resolve after leaving the area, changing the selected chapter,
// closing the game or starting a retry. Only update() can build a scene.
export function meeting(ctx,n,start,load) {
  let module, scene, failed = false, retry = 0, later = false;
  const name = names[n] ?? chapter(n)[1];
  const radius = n === 5 ? 2 : n === 'garage' ? 1.2 : 3.35;
  function dispose() {
    const old = scene;
    scene = null;
    old?.dispose?.();
  }
  function error(err) {
    failed = true;
    console.warn('[welcome] příprava',n,err);
    dispose();
  }
  async function fetchScene() {
    try { module = await load(); }
    catch (err) { error(err); }
  }
  fetchScene();

  function update(dt) {
    if (failed || !module || !ctx.active || ctx.finishingRide) return;
    try {
      if (!scene) {
        if ((retry -= dt) > 0) return;
        const { world } = ctx;
        if ((world?.city?.manifestTiles && !tilesReady(world.city,start.x,start.z,24)) ||
            world?.terrain?.ready?.(start.x,start.z) === false) return;
        if (n === 1 && module.passenger) scene = waitingFriend(ctx,module.passenger(ctx,start));
        else scene = module.stage ? module.stage(ctx) : { at:start };
        if (!scene) { retry = 1; return; }
      }
      scene.update?.(dt);
    } catch (err) { error(err); }
  }

  function offer() {
    if (!canInteract(ctx) || ctx.finishingRide) return;
    const at = scene?.at ?? start;
    const driving = n === 1 && !!ctx.game.car;
    const gap = distance(driving ? ctx.game.car : ctx.player.pos,at);
    if (gap > 48) { later = false; return; }
    // At Pardubice the pedestrian waits on the kerb 4.3 m from the
    // drop-off pin. A player standing right on that pin has arrived.
    const near = gap < radius || (n === 2 && gap < 5 && distance(ctx.player.pos,start) < 1.5);
    const hunted = isPursued(ctx.wanted);
    const stop = driving && pickupHint(ctx,at);
    const ready = !hunted && (failed || !!scene?.at) && (driving ? !stop : near && onFoot(ctx,at));
    if (later && !ready) return;
    const action = failed ? 'Zkusit znovu' : 'Začít';
    const blocked = !scene && retry > 0;
    const hint = hunted ? 'Počkej, až tě policie přestane hledat' :
      failed ? 'Příprava se nezdařila' : blocked ? 'Uvolni místo u srazu' :
      !scene?.at ? 'Načítám místo setkání…' :
      driving ? stop : ctx.game.car || ctx.player.inCar ? 'Vystup a dojdi na místo' : 'Dojdi blíž';
    return { n, name, at, who:who[n], gap, hint, action, ready };
  }

  return {
    n, start, update, offer, dispose,
    dismiss() { later = true; },
    show() { later = false; },
    take() {
      const waiting = scene;
      scene = null;
      return waiting;
    },
  };
}
