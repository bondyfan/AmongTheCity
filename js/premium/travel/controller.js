import { destination, distance } from './destinations.js';
import { prepareArrival, landing, arrive } from './landing.js';

const FAILED = 'Cíl se nepodařilo bezpečně načíst. Zůstáváš na místě.';
const CHANGED = 'Cíl se změnil. Vyber ho prosím znovu.';
const TIMEOUT = 60000;

export function blocked(ctx) {
  const { player: p, game, career } = ctx;
  if (ctx.net || career.multiplayerKey()) return 'Rychlá cesta je zatím jen pro jednoho hráče.';
  if (ctx.wanted.stars() || ctx.wanted.searching?.()) return 'Nejdřív setřes policii.';
  if (ctx.signal.aborted || ctx.graphicsApi !== 'webgpu' || !ctx.profileKey() ||
      game.mode !== 'play' || !career.isFreePlay() || career.replayOf?.() ||
      ctx.storyTrain?.() || ctx.missionActive?.() || ctx.vitals.down() ||
      ctx.isBusy({ except: 'travel' })) return 'Cestovat můžeš ve volné hře mimo mise a závody.';
  if (game.car || game.heli || game.jet || p.inCar || p.boarding || p.exiting || p.bike ||
      p.doorAnim || p.ragdoll || p.vault || p.held != null || p.swimming || !p.grounded ||
      p.cover || p.huntLoad || p.transitRide || ctx.waterPlay?.active || ctx.trains?.riding ||
      ctx.express?.skipping || ctx.hunting?.handsBusy || ctx.world.clubs?.ride ||
      ctx.world.clubs?.dancing || ctx.inInterior?.() || ctx.placement?.view)
    return 'Nejdřív se postav pěšky na bezpečné místo.';
  return '';
}

// The only position write happens in step(), on a live WebGPU frame. A late
// load, closed panel or expired world cannot complete the trip on its own.
export function createController(ctx, { allowed, activeHome, showFilm, offer }) {
  let trip = null, disposed = false;

  function finish(ok, message) {
    const current = trip;
    if (!current) return;
    trip = null;
    clearTimeout(current.timer);
    try {
      current.arrival?.release();
      current.film?.close();
      if (message && !disposed && !ctx.signal.aborted) ctx.hint(message);
    } finally { current.resolve(ok); }
  }

  async function request(selection) {
    if (disposed || trip || ctx.signal.aborted) return false;
    const reason = blocked(ctx);
    if (reason) { ctx.hint(reason); return false; }
    const target = destination(ctx, selection, activeHome);
    if (!target) { ctx.hint(CHANGED); return false; }
    if (distance(ctx.player.pos, target) < 3) { ctx.hint('Už jsi u cíle.'); return false; }
    if (!allowed(target.kind)) {
      await offer(target.kind);
      return false;
    }
    if (ctx.world._streamHold) { ctx.hint('Teď se připravuje jiná scéna.'); return false; }

    return new Promise(resolve => {
      const current = trip = {
        resolve, target, key: ctx.profileKey(), world: ctx.world, player: ctx.player,
        from: { ...ctx.player.pos },
      };
      try {
        current.timer = setTimeout(() => finish(false, FAILED), TIMEOUT);
        current.film = showFilm(ctx, target, () => {
          if (current === trip) finish(false, 'Cesta zrušena.');
        });
        current.arrival = prepareArrival(ctx.world, target);
      } catch { finish(false, FAILED); }
    });
  }

  function step() {
    if (!trip) return;
    try {
      const { world, player, target, from, key, film, arrival } = trip;
      if (world !== ctx.world || player !== ctx.player || ctx.profileKey() !== key)
        return finish(false);
      const reason = blocked(ctx);
      if (reason || distance(player.pos, from) > 2) return finish(false, reason || 'Cesta přerušena.');
      if (!arrival.ready() || !film.finished()) return;
      if (!allowed(target.kind) || !destination(ctx, target, activeHome)) return finish(false, CHANGED);
      const spot = landing(ctx, target);
      if (!spot) return finish(false, 'U cíle není bezpečné místo. Zůstáváš tu.');
      arrive(ctx, spot);
      finish(true, target.name);
    } catch { finish(false, FAILED); }
  }

  return {
    request, step,
    get active() { return !!trip; },
    dispose() { disposed = true; finish(false); },
  };
}
