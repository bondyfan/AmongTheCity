import { canTravelByRail, freeRail, railMode } from './policy.js';

// Bound to one world. The regular ticket app can open before this is loaded
// and stays usable after disposal.
export function connectRail(ctx) {
  const { tickets, trains, express } = ctx;
  if (!tickets || !trains || ctx.net || !ctx.career.isFreePlay()) return {};

  let pending = false;
  function actions() {
    if (tickets.rail !== rail || !freeRail(ctx) || ctx.isBusy() || ctx.wanted?.searching?.()) return [];
    const train = trains.riding;
    if (!train || !canTravelByRail() || !express?.canSkip?.()) return [];
    return [{ id: 'skip/' + train.id, name: 'Zrychlit do další stanice', key: 3 }];
  }

  async function choose(id) {
    // The phone refreshes only every 400 ms. Recheck the live ride on tap.
    if (pending || !actions().some(action => action.id === id)) return false;
    pending = true;
    try {
      ctx.phone.close();
      return await express.skip(express.fade);
    } catch {
      if (tickets.rail === rail && !ctx.signal?.aborted) ctx.hint('Volba teď není dostupná.');
      return false;
    } finally {
      pending = false;
    }
  }

  const rail = { mode: train => railMode(ctx, train), actions, choose };
  tickets.rail = rail;
  const prev = trains.opts.canBoard;
  const gate = t => prev?.(t) !== false && tickets.canBoard(t);
  // The world already checks tickets at boot. Do not mask the mission's
  // exit gate if this optional phone module loads during the ride.
  if (!prev || !tickets.baseRailMode) trains.opts.canBoard = gate;
  return {
    dispose() {
      if (trains.opts.canBoard === gate) trains.opts.canBoard = prev;
      if (tickets.rail === rail) tickets.rail = null;
    },
  };
}
