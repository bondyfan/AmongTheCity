import { STATION_DROPOFF } from '../../station-meet.js';
import { phoneBusy } from '../../activity.js';
import { isPursued } from '../../police-rule.js';
import { trainPending } from '../../organizer-bet.js';
import { mount as train } from './train/index.js';
import { DESTINATION } from './train/station.js';
import { companion } from './train/kuba.js';
import { besidePlayer } from './walk.js';
import { guide } from './train/guide.js';
import { towardsCars } from './forecourt.js';
import { start as forecourt, mount as drive } from './drive/index.js';
import { prepareCars } from './drive/parked.js';
import { offset } from './drive/site.js';
import { passenger } from '../../kuba/passenger.js';
import { waitingFriend } from '../waiting.js';
import { lines } from './lines.js';

export const start = { ...STATION_DROPOFF, h:0, label:'Pardubice · před hlavním nádražím' };
export const returning = next => next.transfer === 'drive' || next.trainReturn === true;
export function stage(ctx) {
  if (!returning(ctx.state.next)) {
    // The station walk still owns the passenger getting out after M1.
    if (trainPending(ctx.state)) return { get at() { return ctx.stationBody?.()?.pos; } };
    return waitingFriend(ctx,passenger(ctx,{x:130,z:-72.2}));
  }
  let cars = prepareCars(ctx), friend;
  return {
    get at() { return friend?.at; },
    update(dt) {
      if (!friend && cars.step())
        friend = waitingFriend(ctx,passenger(ctx,offset(cars.playerCar,1.95,0)));
      friend?.update(dt);
    },
    takeKuba: () => friend?.takeKuba(),
    takeCars() { const pair = cars; cars = null; return pair; },
    dispose() { friend?.dispose(); cars?.dispose(); },
  };
}

export function entry(ctx) {
  if (!returning(ctx.state.next)) return start;
  const p = ctx.player.pos;
  return towardsCars(p) === forecourt ? forecourt : {x:p.x,z:p.z,label:'Přelouč · nástupiště'};
}

// The controller loads these two legs as a single mission. A player already
// in Přelouč can resume at the cars without a second ticket.
export function mount(ctx, mission, legs = { train, drive }) {
  let phase = returning(ctx.state.next) ? 'walk' : 'train';
  let scene, voice, foot, parked, advance = false, disposed = false;
  // Legs borrow Kuba. Only the mission owns the passenger and releases him.
  const kuba = ctx.scene && companion(ctx,phase==='walk' ? besidePlayer(ctx,towardsCars(ctx.player.pos)) : null);
  function prepare() {
    if (ctx.storyCars) (parked ??= prepareCars(ctx)).step();
  }
  function clear() {
    foot?.dispose();
    foot = null;
    voice?.stop();
    voice = null;
    const previous = scene;
    scene = null;
    previous?.dispose();
  }
  function walk(dt) {
    const turn = towardsCars(ctx.player.pos);
    const cars = turn === forecourt;
    // An occupied bay can shift the waiting Mazda beyond the nominal pin.
    const goal = cars ? parked?.playerCar ?? forecourt : turn;
    const hint = cars ? 'Dojdi s Kubou k autům před nádražím' : 'Obejdi s Kubou nádražní budovu po chodníku';
    const label = cars ? 'Auta před nádražím' : goal.label;
    if (typeof document !== 'undefined') foot ??= guide(ctx,mission,()=>{});
    if (foot) foot.show(hint,goal,label);
    else {
      mission.target(goal,label);
      mission.hint(hint);
    }
    if (!dt || ctx.player.inCar || ctx.game.car || ctx.player.bike || ctx.trains?.riding) return false;
    if (kuba && !kuba.toCars(dt)) return false;
    return cars && Math.hypot(ctx.player.pos.x-goal.x,ctx.player.pos.z-goal.z) <= 12;
  }
  function launch(key) {
    phase = key;
    const valid = () => !disposed && phase === key && !advance;
    scene = legs[key](ctx, {
      deferCar: mission.deferCar,
      hint: text => { if (valid()) mission.hint(text); },
      target: (p, label) => { if (valid()) mission.target(p, label); },
      say(id, done) {
        if (!valid()) return {stop() {}};
        if (!lines[id]) throw new Error('Chybí replika ' + id);
        voice = mission.say(id, ...lines[id], () => { if (valid()) done?.(); });
        return voice;
      },
      complete() {
        if (!valid()) return;
        advance = true;
        if (key === 'drive') mission.complete();
      },
      fail(reason) {
        if (!valid()) return;
        advance = true;
        phase = 'failed';
        mission.fail(reason);
      },
    },kuba,parked);
    if (!scene) throw new Error('Chybí část mise ' + key);
  }
  function update(dt) {
    if (disposed) return;
    if (phase === 'walk') {
      prepare();
      if (!ctx.active || phoneBusy(ctx) || !walk(dt) || isPursued(ctx.wanted)) return;
      clear();
      mission.target(null);
      mission.hint('');
      launch('drive');
      return;
    }
    if (!advance) scene?.update(dt);
    if (phase !== 'train') return;
    if (!advance) {
      // Start on departure, before the conversation can unlock a fast ride.
      const t = ctx.trains?.riding;
      if (t && t === ctx.express?.train && (!t.halted || t.stopName === DESTINATION)) prepare();
      return;
    }
    phase = 'walk';
    clear();
    if (isPursued(ctx.wanted)) return;
    advance = false;
    if (trainPending(ctx.state)) ctx.state.next.transfer = 'drive';
    else ctx.state.next.trainReturn = true;
    if (!ctx.save()) ctx.hint('Postup v Přelouči se nepodařilo uložit.');
    prepare();
    walk();
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    try { clear(); }
    finally { parked?.dispose(); kuba?.dispose(); }
  }
  try {
    if (phase === 'train') launch(phase);
    else {
      parked = mission.waiting?.takeCars?.();
      prepare();
    }
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    kubaPosition: kuba?.passenger.position,
    update,
    use: () => !disposed && !advance && scene?.use?.() === true,
    afterCamera(dt) {
      if (disposed || advance) return;
      foot?.frame();
      scene?.afterCamera?.(dt);
    },
    dispose,
  };
}
