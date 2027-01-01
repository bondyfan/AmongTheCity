import { STATION_HOST } from './station-meet.js';
import { progress } from './story/chapters.js';
import { trainPending } from './organizer-bet.js';
import { cleanStart } from './police-rule.js';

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
  if (state.phase === 'explore' && Number.isFinite(kuba.called) && !kuba.outcome &&
      !kuba.awaitClean && !kuba.enRoute) {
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
  return kuba.outcome && !trip?.expected ? 'missed' : 'offer';
}

// Called only by the interaction at the Palác, never by the phone.
export function replayKuba(ctx) {
  if (!ctx.active || !cleanStart(ctx)) return false;
  if (ctx.phase === 'explore') return ctx.startPickup();
  if (ctx.phase !== 'life') return false;
  ctx.state.kuba = { paid: true };
  // Keep the previous finish if the player leaves this replay early.
  ctx.state.next.completed = true;
  delete ctx.state.next.passed;
  ctx.setPhase('kuba');
  ctx.save();
  return true;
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
    if (ctx.phase !== 'kuba') return ctx.navigateToKuba();
    ctx.phone.close();
    trip?.route();
    return ctx.hint(kuba.picked && !reboard ? 'Trasa k nádraží' : 'Trasa ke Kubovi');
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
