import { savedStars } from '../wanted.js';

// The station is accessible before the fare, too. Only a delivered passenger
// waiting for the last mission makes the organizer's challenge compulsory
// for campaign progress.
export function trainPending(welcome) {
  return welcome?.phase === 'station' && ['train','drive'].includes(welcome.next?.transfer);
}

export function organizerMission(welcome) {
  return welcome?.phase === 'station' && welcome.kuba?.outcome === 'delivered' && !trainPending(welcome);
}

export function validStake(stake, mission, balance) {
  if (!Number.isSafeInteger(stake) || !Number.isSafeInteger(balance) ||
      !Number.isSafeInteger(balance + stake)) return false;
  return mission ? stake === Math.max(0, balance) : stake >= 1 && stake <= balance;
}

export function acceptBet(row, state, choice) {
  // An invitation from a friend is independent of the station organizer.
  if (trainPending(state.welcome) && !choice?.live) return false;
  const bet = choice?.organizerBet;
  if (!choice?.live && (bet || !choice) && savedStars(state.wanted)) return false;
  if (bet == null) return true;
  if (choice.live || choice.rival || choice.personal || !state.pos ||
      (row.visit && (row.visit.mode !== 'single' || row.visit.freeroam !== true))) return false;
  const { stake, mission } = bet;
  if (mission !== organizerMission(state.welcome) || !validStake(stake, mission, state.money)) return false;
  row.bet = { stake, mission, balance:state.money };
  return true;
}

export function betResult(bet, outcome) {
  const { stake, mission, balance } = bet;
  const delta = outcome === 'win' ? stake
    : stake && (outcome === 'loss' || outcome === 'forfeit') ? -stake : 0;
  return { outcome, stake, mission, delta, balance:balance + delta };
}
