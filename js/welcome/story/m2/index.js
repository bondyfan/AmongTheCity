import { STATION_DROPOFF } from '../../station-meet.js';
import { phoneBusy } from '../../activity.js';
import { trainPending } from '../../organizer-bet.js';
import { mount as train } from './train/index.js';
import { companion } from './train/kuba.js';
import { besidePlayer } from './walk.js';
import { guide } from './train/guide.js';
import { towardsCars } from './forecourt.js';
import { start as forecourt, mount as drive } from './drive/index.js';
import { lines } from './lines.js';

export const start = { ...STATION_DROPOFF, h:0, label:'Pardubice · před hlavním nádražím' };
export const returning = next => next.transfer === 'drive' || next.trainReturn === true;
export function entry(ctx) {
  if (!returning(ctx.state.next)) return start;
  const p = ctx.player.pos;
  return towardsCars(p) === forecourt ? forecourt : {x:p.x,z:p.z,label:'Přelouč · nástupiště'};
}

// The controller loads these two legs as a single mission. A player already
// in Přelouč can resume at the cars without a second ticket.
export function mount(ctx, mission, legs = { train, drive }) {
  let phase = returning(ctx.state.next) ? 'walk' : 'train';
  let scene, voice, foot, advance = false, disposed = false;
  // Legs borrow Kuba. Only the mission owns the passenger and releases him.
  const kuba = ctx.scene && companion(ctx,phase==='walk' ? besidePlayer(ctx,towardsCars(ctx.player.pos)) : null);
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
    const goal = towardsCars(ctx.player.pos);
    const cars = goal === forecourt;
    const hint = cars ? 'Dojdi s Kubou k autům před nádražím' : 'Obejdi s Kubou nádražní budovu po chodníku';
    const label = cars ? 'Auta před nádražím' : goal.label;
    if (typeof document !== 'undefined') foot ??= guide(ctx,mission,()=>{});
    if (foot) foot.show(hint,goal,label);
    else {
      mission.target(goal,label);
      mission.hint(hint);
    }
    if (!dt || ctx.player.inCar || ctx.game.car || ctx.player.bike || ctx.trains?.riding) return false;
    if (kuba && !kuba.follow(dt,goal)) return false;
    return cars;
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
    },kuba);
    if (!scene) throw new Error('Chybí část mise ' + key);
  }
  function update(dt) {
    if (disposed) return;
    if (phase === 'walk') {
      const {player} = ctx;
      if (!ctx.active || phoneBusy(ctx) || !walk(dt) ||
          Math.hypot(player.pos.x-forecourt.x,player.pos.z-forecourt.z) > 12) return;
      clear();
      mission.target(null);
      mission.hint('');
      launch('drive');
      return;
    }
    if (!advance) scene?.update(dt);
    if (!advance || phase !== 'train') return;
    phase = 'walk';
    clear();
    advance = false;
    if (trainPending(ctx.state)) ctx.state.next.transfer = 'drive';
    else ctx.state.next.trainReturn = true;
    if (!ctx.save()) ctx.hint('Postup v Přelouči se nepodařilo uložit.');
    walk();
  }
  if (phase === 'train') {
    try { launch(phase); }
    catch (error) { kuba?.dispose(); throw error; }
  }
  return {
    update,
    use: () => !disposed && !advance && scene?.use?.() === true,
    afterCamera(dt) {
      if (disposed || advance) return;
      foot?.frame();
      scene?.afterCamera?.(dt);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      try { clear(); }
      finally { kuba?.dispose(); }
    },
  };
}
