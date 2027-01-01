import { fare } from '../../../../tickets.js';
import { ORIGIN, DESTINATION } from './station.js';
import { approach, arrive, reserve } from './arrival.js';
import { isPursued } from '../../../police-rule.js';

export const here = t => t?.express && t.halted && t.stopName === ORIGIN;
export const open = t => here(t) && t.closed < .2 && t.dwellLeft > 1.8;

// Kuba covers a missing fare only when the player cannot afford it.
export function entitlement(ctx,t) {
  const {tickets,wallet} = ctx;
  const mode = tickets.fareMode();
  if (mode === 'restricted') return null;
  if (mode === 'free' || tickets.marked(t) || tickets.has('r')) return 'valid';
  if (wallet.money() < fare('r')) return 'guest';
  return null;
}

export function connection(ctx,trip) {
  const {trains,express} = ctx;
  const {opts} = trains;
  const prior = express.connection;
  const {canBoard,onBoard} = opts;
  let waiting, savedTime, held, disposed = false;
  function missionFare(t) {
    if (disposed || express.connection !== link || isPursued(ctx.wanted)) return 'restricted';
    if (!t) return 'tickets'; // The phone, even before the express arrives.
    if (!trip.ready || t !== express.train || !open(t)) return 'restricted';
    const cover = entitlement(ctx,t);
    if (cover === 'guest') return 'guest';
    return cover ? 'tickets' : 'restricted';
  }
  function gate(t) {
    // The premium service can load after this scene and retain the old
    // callback. Its wrapper must not keep trains locked after cancellation.
    if (disposed) return canBoard?.call(opts,t) !== false;
    // Keep the exterior steps and their gap in the rail barrier usable
    // between leaving the coach and reaching the edge of the platform.
    if (trip.train === t && t.halted && t.stopName === DESTINATION) return true;
    return missionFare(t) !== 'restricted' && canBoard?.call(opts,t) !== false;
  }
  function board(t) {
    if (disposed) return onBoard?.call(opts,t);
    if (missionFare(t) === 'restricted' || onBoard?.call(opts,t) === false) return false;
    trip.boarded = t;
    return true;
  }
  const link = {
    fare: missionFare,
    pickup(t) {
      if (trains.riding) return false;
      if (!trip.ready) return;
      return !(here(t) || t?.nextStopName === ORIGIN && !t.departed);
    },
    deferSkip(t) {
      if (t !== trip.train || trip.talked) return false;
      trip.fast = true;
      return true;
    },
    platform(t) {
      return t === trip.train && arrive(trains,t);
    },
    reserve(t) {
      return t === trip.train ? reserve(trains,t) : null;
    },
  };
  opts.canBoard = gate;
  opts.onBoard = board;
  express.connection = link;

  function release() {
    if (held?.halted && held.stopName === ORIGIN && held.dwellT > savedTime) {
      held.dwellT = held.dwellLeft = Math.max(3,savedTime);
    }
    held = null;
  }
  function update(dt) {
    const t = trains.riding;
    if (held) savedTime -= dt;
    if (held && !here(held)) release();
    const at = express.train;
    if (!t && trip.ready && here(at) && waiting !== at && at.dwellT > 1.8) {
      // Enough time to walk the underpass, even for a late express.
      waiting = held = at;
      savedTime = at.dwellT;
      at.dwellT = at.dwellLeft = Math.max(42,at.dwellT);
    }
    if (!t || t !== trip.train) return;
    if (here(t)) {
      if (trip.sat && t.dwellT > 5) t.dwellT = t.dwellLeft = 5;
    } else if (t.halted && t.stopName === DESTINATION) {
      if (t._chose !== t.station) arrive(trains,t);
      // The phone and the world keep running separately. Give the player
      // time to stand, walk to an enabled door and actually step out.
      if (t.dwellT < 8) t.dwellT = t.dwellLeft = 8;
    } else approach(trains,t);
  }
  function dispose() {
    disposed = true;
    release();
    if (trip.train) delete trip.train.turnout;
    if (opts.canBoard === gate) opts.canBoard = canBoard;
    if (opts.onBoard === board) opts.onBoard = onBoard;
    if (express.connection === link) {
      express.connection = prior;
      if (trains.reservedR && (trains.reservedR === express._origin()?.R ||
          trains.reservedR === reserve(trains,trip.train))) trains.reservedR = null;
    }
  }
  return {update,dispose};
}
