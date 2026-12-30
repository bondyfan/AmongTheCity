import { onPremiumChange, premiumStatus } from '../access.js';
import { stationAt } from '../travel/destinations.js';
import { canTravelByRail, freeRail, railMode } from './policy.js';

// Bound to one world. The regular ticket app can open before this is loaded
// and stays usable after disposal. The travel module owns the actual move.
export function connectRail(ctx, travel) {
  const { tickets, trains, express } = ctx;
  if (!tickets || !trains || ctx.net || !ctx.career.isFreePlay()) return {};

  let pending = false;
  function actions() {
    if (tickets.rail !== rail || !freeRail(ctx) || ctx.isBusy() || ctx.wanted?.searching?.()) return [];
    const train = trains.riding;
    if (train) {
      if (train.halted || train.hold || !express?.skip || express.skipping) return [];
      return [{ id: 'skip/' + train.id, name: 'Do další stanice', key: 3 }];
    }

    const p = ctx.player, g = ctx.game;
    if (ctx.regionId() !== 'cz' || !p?.pos || p.inCar || p.boarding || p.exiting || p.bike ||
        p.transitRide || p.ragdoll || p.vault || p.held != null || g.car || g.jet || g.heli || ctx.waterPlay?.active) return [];
    if (!canTravelByRail()) {
      return premiumStatus().ready && !ctx.vitals?.hungry?.()
        ? [{ id: 'offer', name: 'Bez čekání s Premium', key: 3 }] : [];
    }
    const station = stationAt(ctx);
    return travel.railDestinations()
      .filter(d => d.id !== station?.id && d.region === ctx.regionId())
      .map((destination, i) => ({ id: 'trip/' + destination.id, name: destination.name, destination, key: i + 3 }));
  }

  async function choose(id, anchor) {
    if (pending) return false;
    // The phone refreshes only every 400 ms. Never reuse a previous
    // destination, entitlement or train after a change of state.
    const action = actions().find(a => a.id === id);
    if (!action) return false;
    pending = true;
    try {
      if (id === 'offer') {
        await travel.offerPremium('rail', { source: 'rail/instant', anchor });
        return false;
      }
      if (action.destination) return await travel.requestTrip(action.destination);
      ctx.phone.close();
      return await express.skip(express.fade);
    } catch {
      if (tickets.rail === rail && !ctx.signal?.aborted) ctx.hint('Volba teď není dostupná.');
      return false;
    } finally {
      pending = false;
    }
  }

  const rail = { mode: () => railMode(ctx), actions, choose };
  tickets.rail = rail;
  const prev = trains.opts.canBoard;
  const gate = t => prev?.(t) !== false && tickets.canBoard(t);
  trains.opts.canBoard = gate;
  tickets.coverRide();
  const off = onPremiumChange(() => {
    if (tickets.rail === rail) tickets.coverRide();
  });
  return {
    dispose() {
      off();
      if (trains.opts.canBoard === gate) trains.opts.canBoard = prev;
      if (tickets.rail === rail) tickets.rail = null;
    },
  };
}
