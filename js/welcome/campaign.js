import { confirmPanel } from '../panel.js';
import { STATION_HOST } from './station-meet.js';
import { PAVEMENT } from './kuba/route.js';
import { progress } from './story/chapters.js';
import { trainPending } from './organizer-bet.js';
import { tilesReady } from '../startplace.js';

// Older welcomes treated a missed call as the end of the ride and walking
// away from the organizer as the end of the race. Both are still playable.
export function restoreKuba(state) {
  const { kuba, next } = state;
  if (kuba.outcome === 'delivered') {
    kuba.paid = true;
    // A legacy "walked past the host" flag predates the saved win.
    // A later chapter is also proof the player got past the station.
    if (next.won || progress(state).through > 3) {
      next.completed = true;
      delete next.passed;
    }
    if (next.completed && trainPending(state)) delete next.transfer;
    if (state.phase !== 'life' || next.passed) state.phase = 'station';
  } else if (state.phase === 'station' || state.phase === 'life') {
    state.phase = 'explore';
    kuba.outcome = 'missed';
  }
  if (state.phase === 'explore' && Number.isFinite(kuba.called) && !kuba.outcome) {
    kuba.outcome = 'missed';
  }
}

function stageOf(state, trip) {
  const { phase, kuba } = state;
  if (trainPending(state)) return 'train';
  if (phase === 'life') return 'done';
  if (phase === 'station') return 'race';
  if (phase === 'kuba') return kuba.picked ? 'drive' : 'pickup';
  if (trip?.ringing) return 'ringing';
  return kuba.outcome ? 'missed' : 'offer';
}

async function replay(ctx) {
  const confirmed = await confirmPanel({
    title: 'Znovu s Kubou',
    text: 'Přesunout se k Paláci a vyzvednout Kubu? U Paláce na tebe čeká modrý Volkswagen Golf IV. Za odvoz už podruhé nedostaneš zaplaceno.',
    yes: 'Přesunout se k Paláci',
  });
  if (!confirmed || ctx.phase !== 'life' || !ctx.active) return;
  if (!await ctx.jumpToPalac()) return;
  ctx.state.kuba = { paid: true };
  // Keep the previous finish if the player leaves this replay early.
  ctx.state.next.completed = true;
  delete ctx.state.next.passed;
  ctx.setPhase('kuba');
  ctx.save();
}

export function campaignCard(ctx, trip) {
  const { kuba, next } = ctx.state;
  const stage = stageOf(ctx.state, trip);
  const reboard = !!trip?.waitingForReboard;
  const replaying = !!next.completed && (ctx.phase === 'kuba' || ctx.phase === 'station');
  function organizer() {
    ctx.phone.close();
    ctx.worldMap.setWaypoint(STATION_HOST.x, STATION_HOST.z);
    ctx.hint('Pořadatel · parkoviště vpravo u hlavního nádraží');
  }
  function action() {
    if (stage === 'race') return organizer();
    ctx.phone.close();
    if (stage === 'done') return replay(ctx);
    if (ctx.phase === 'kuba') {
      trip?.route();
      return ctx.hint(kuba.picked && !reboard ? 'Trasa k nádraží' : 'Trasa ke Kubovi');
    }
    if (!trip?.begin()) ctx.hint('Zavolej Kubovi na ulici nebo za volantem');
  }
  return {
    stage, action, organizer, reboard, waitingInCar:!!trip?.waitingInCar, replaying,
    won: next.won, paid: !!kuba.paid,
    cancel: ctx.phase === 'kuba' || replaying ? () => {
      ctx.phone.close();
      if (ctx.phase === 'kuba') trip?.cancel();
      else if (ctx.phase === 'station' && replaying) {
        ctx.setPhase('life');
        ctx.save();
      }
    } : undefined,
  };
}

// A replay starts just up the street from Kuba. Prepare the pavement before
// moving the player and leave owned vehicles at their original location.
export async function jumpToPalac(ctx, { canMove, exitCar, loan }) {
  const { world, player, game } = ctx;
  const ready = () => ctx.active && ctx.phase === 'life' && canMove() &&
    !player.bike && !game.heli && !game.jet && !ctx.trains?.riding &&
    (!player.inCar || player.inCar === game.car);
  if (!ready()) {
    ctx.hint('Pro opakování zastav na ulici nebo si stoupni na chodník');
    return false;
  }
  const x = PAVEMENT.x + 23, z = PAVEMENT.z - 8;
  world.terrain.ensure(x,z);
  world.city.ensureTiles(x,z).catch(() => {});
  if (!world.terrain.ready(x,z)) ctx.hint('Načítám okolí Paláce…');
  const deadline = performance.now() + 10000;
  while (!world.terrain.ready(x,z) || !tilesReady(world.city,x,z,52)) {
    if (!ready()) return false;
    if (performance.now() > deadline) {
      ctx.hint('Okolí Paláce se nepodařilo načíst. Zkus to znovu.');
      return false;
    }
    await new Promise(resolve => setTimeout(resolve,100));
  }
  if (!ready()) return false;
  exitCar();
  player.pos.x = x;
  player.pos.z = z;
  player.heading = 1.91;
  player.y = world.walkY(x,z);
  player.vy = 0;
  player.grounded = true;
  ctx.career.transferred();
  ctx.camReset();
  loan.request(player.pos, player.heading);
  return true;
}
