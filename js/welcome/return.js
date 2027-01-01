// The race has its own disposable career. Only a ticket held both by this
// history entry and by this tab can reopen the exact station checkpoint.
import { soloKey, soloStore } from '../account-saves.js';
import { browserStore, FREE_SAVE_KEY, SAVE_KEY } from '../savegame.js';
import { freeSlot, validFreeId } from '../free-slots.js';
import { regionId } from '../regions.js';
import { FINISH } from '../../server-city/races/course.js';
import { acceptBet, betResult, organizerMission } from './organizer-bet.js';
import { raceCars, rememberRaceCars } from './story/race-cars.js';

const TICKET = 'atc-welcome-race';
const MAX_AGE = 2 * 60 * 60 * 1000;

// The original introduction keeps its local checkpoint and revision scheme.
export const welcomeKey = () => soloKey(FREE_SAVE_KEY + '-welcome');
const uniqueId = () => globalThis.crypto?.randomUUID?.() ?? Date.now() + '-' + Math.random();

export function welcomeStore() {
  const key = welcomeKey();
  const disk = browserStore(key);
  return {
    ...disk,
    save(state, now, revision = uniqueId()) {
      if (key !== welcomeKey() || regionId() !== 'cz' || typeof state.welcome?.revision !== 'string') return false;
      const current = disk.load();
      const expected = current.reason === 'empty' ? '' : current.state.welcome?.revision;
      if (expected !== state.welcome.revision) return false;
      if (!disk.save({ ...state, welcome: { ...state.welcome, revision } }, now)) return false;
      state.welcome.revision = revision;
      return true;
    },
  };
}

function checkpoint() {
  const store = welcomeStore();
  const { state } = store.load();
  const w = state.welcome;
  return regionId() === 'cz' && w?.revision && w.phase !== 'film'
    ? { store, state, revision: w.revision } : null;
}

function savedFor(row) {
  const saved = row.visit ? visitCheckpoint(row.visit) : checkpoint();
  if (!saved || saved.revision !== row.revision || (!row.visit && saved.store.key !== row.key)) return null;
  return saved;
}

function ticket() {
  try {
    const row = JSON.parse(sessionStorage.getItem(TICKET));
    if (!row?.id || row.id !== history.state?.welcomeRace ||
        !(row.time <= Date.now() && Date.now() - row.time < MAX_AGE)) return null;
    return savedFor(row) ? row : null;
  } catch { /* unavailable storage or a stale entry */ }
  return null;
}

export function clearWelcomeRace() {
  try { sessionStorage.removeItem(TICKET); } catch {}
  if (!globalThis.history?.state?.welcomeRace) return;
  const { welcomeRace, ...rest } = history.state;
  try { history.replaceState(rest, '', location.href); } catch {}
}

function route(row, hash, launch) {
  try {
    sessionStorage.setItem(TICKET, JSON.stringify(row));
    const url = new URL(location.href);
    url.searchParams.delete('tp');
    url.hash = hash;
    history.replaceState({ ...history.state, welcomeRace: row.id }, '', url);
    if (launch) {
      if (ticket()?.id === row.id && launch() === true) return true;
      clearWelcomeRace();
      return false;
    }
    location.reload();
    return true;
  } catch {
    clearWelcomeRace();
    return false;
  }
}

export function startWelcomeRace(revision, choice, launch) {
  const saved = checkpoint();
  if (!saved || saved.revision !== revision || ticket() || (choice && !launch)) return false;
  // Only the return address survives a reload. The unlocked audio context,
  // replay promises and chosen opponent stay in this document.
  const row = { id: uniqueId(), time: Date.now(), key: saved.store.key, revision, stage: 'race' };
  if (!acceptBet(row, saved.state, choice)) return false;
  // An invited driver may have left an active fare far from Pardubice.
  if (choice?.live) row.duel=true;
  if (choice?.live?.role==='guest') row.guest=true;
  return choice ? route(row, '', () => launch(choice, saved.state.tod)) : route(row, 'dubina');
}

// The station also accepts an offline driver from ordinary free play.
// Only an explicit null uid denotes that guest, never a missing account.
function visitCheckpoint({uid,mode,world,freeroam,freeId,freeOwner}) {
  if (regionId()!=='cz') return null;
  if (uid === null) {
    if (soloKey('') || mode!=='single' || freeroam!==true) return null;
  } else if (!uid || soloKey('')!==uid+':') return null;
  if (freeId !== undefined && (!validFreeId(freeId) || mode!=='single' || !freeroam || !freeOwner)) return null;
  if (freeOwner !== undefined && freeOwner !== soloKey(freeSlot(freeId))) return null;
  const store=mode==='server' && ['relaxed','realistic'].includes(world)
    ? browserStore('atc-mp-'+uid+'-'+world)
    : mode==='single' ? soloStore(freeroam ? freeSlot(freeId) : SAVE_KEY) : null;
  const saved=store?.load();
  return saved?.ok && saved.state.savedAt && saved.state.pos
    ? {store,state:saved.state,revision:saved.state.savedAt} : null;
}

let openingVisit=false;
export function startVisit({uid,mode,world,version,freeroam,realistic,freeId,freeOwner},launch,choice) {
  const visit={uid,mode,world,version,freeroam,realistic,freeId,freeOwner};
  const saved=visitCheckpoint(visit);
  if (!saved || ticket()) return false;
  const row={id:uniqueId(),time:Date.now(),visit,revision:saved.revision,stage:'race'};
  if (!acceptBet(row, saved.state, choice) || (row.bet && !launch)) return false;
  // During career.choose this is a visitor, never a welcome character.
  openingVisit=true;
  try {
    return route(row,'',launch && (() => launch(choice, saved.state.tod)));
  } finally { openingVisit=false; }
}

// A verified station return can present a loss once. Never leave a live
// wager or a second persistent flag behind after consuming the ticket.
let stationFailure;
function rememberFailure(row) {
  const result = row.result;
  if (row.stage === 'station' && row.bet?.mission && result?.mission &&
      ['loss','forfeit'].includes(result.outcome)) {
    stationFailure = row.pursuit ? {...result,pursuit:row.pursuit} : result;
  }
}

export function takeRaceFailure() {
  const result = stationFailure;
  stationFailure = null;
  return result;
}

export function resumeVisit() {
  const row=ticket();
  if (!row?.visit || location.hash) return null;
  clearWelcomeRace();
  if (row.stage === 'life' && row.completed) {
    if (!arriveAtFinish(row)) return null;
  } else if (row.stage !== 'station') return null;
  rememberFailure(row);
  const {uid,mode,world,version,freeroam,realistic,freeId,freeOwner}=row.visit;
  return mode==='server' ? {uid,mode,world,version,resume:true}
    : {mode,start:null,freeroam,realistic,...(freeId && {freeId}),...(freeOwner && {freeOwner})};
}

export function hasWelcomeRace() {
  return !openingVisit && !globalThis.location?.hash && ticket()?.stage === 'race';
}

function betCheckpoint(row) {
  if (!row?.bet || row.stage !== 'race' || row.duel || location.hash) return null;
  return savedFor(row);
}

function saveTicket(row) {
  try {
    const data = JSON.stringify(row);
    sessionStorage.setItem(TICKET, data);
    return sessionStorage.getItem(TICKET) === data;
  } catch { return false; }
}

// Keep the receipt on the ticket before committing the new save revision.
// If the tab cannot keep its receipt, no money changes hands. An old ticket
// cannot pay twice because it still addresses the previous revision.
export function settleOrganizerBet(outcome) {
  if (!['win','loss','draw','forfeit','cancel'].includes(outcome)) return null;
  const row = ticket();
  const saved = betCheckpoint(row);
  if (!saved) return null;
  const { store, state } = saved;
  if (row.result) return row.result.balance === state.money ? row.result : null;
  if (state.money !== row.bet.balance || !acceptBet(row, state, { organizerBet:row.bet })) return null;
  const result = betResult(row.bet, outcome);
  const completed = outcome === 'win' || outcome === 'loss' || outcome === 'draw';
  const receipt = { ...row, result, completed };
  const wonMission = result.mission && outcome === 'win';
  if (!result.delta && !wonMission) return saveTicket(receipt) ? result : null;
  state.money = result.balance;
  if (wonMission) {
    state.welcome.phase = 'life';
    delete state.welcome.next.passed;
    state.welcome.next.completed = true;
    state.welcome.next.won = true;
  }
  const now = Math.max(Date.now(), state.savedAt + 1);
  receipt.revision = row.visit ? now : uniqueId();
  if (!saveTicket(receipt)) return null;
  const written = betCheckpoint(row) && store.save(state, now, receipt.revision);
  const confirmed = written && savedFor(receipt);
  if (!confirmed || confirmed.state.money !== result.balance) {
    saveTicket(row);
    return null;
  }
  return result;
}

// Only the finale's explicit confirmation can reopen a settled ticket.
export function retryOrganizerBet(stake) {
  const row = ticket();
  const saved = betCheckpoint(row);
  if (!saved || !row.result || row.result.outcome === 'cancel' ||
      saved.state.money !== row.result.balance) return null;
  const organizerBet = { stake, mission:organizerMission(saved.state.welcome) };
  const next = { ...row, time:Date.now() };
  delete next.completed;
  delete next.result;
  return acceptBet(next, saved.state, { organizerBet }) && saveTicket(next) ? organizerBet : null;
}

export function returnToWelcome(finished, racers, wanted) {
  const row = ticket();
  if (!row || row.stage !== 'race' || location.hash) return false;
  const atFinish = finished === true && !row.guest && ((!row.bet && !row.visit) || row.completed);
  if (atFinish && row.result?.mission && row.result.outcome === 'win' && racers)
    row.racers = raceCars(racers);
  // The race world unloads before the player can choose. Keep only the
  // exit coordinates and police report on this single-use receipt.
  if (!atFinish && row.result?.mission && row.result.outcome === 'forfeit' && wanted?.heat > 0) {
    const {x,y,z,heading:h} = racers?.[0] ?? {};
    row.pursuit = {wanted,at:{x,y,z,h}};
  }
  return route({ ...row, stage: atFinish ? 'life' : 'station' }, '');
}

// The race has no garage. Consume the win only in the world that loads
// this exact checkpoint, never on a later ordinary load at the same spot.
let parkingReturn;
export function takeRaceParking(store, state) {
  const win = parkingReturn;
  parkingReturn = null;
  const valid = !!win && win.key === store.key && win.owner === soloKey('') &&
    win.savedAt === state.savedAt && win.revision === state.welcome?.revision;
  if (valid && win.racers) rememberRaceCars(state.welcome, win.racers);
  return valid;
}

function arriveAtFinish(row) {
  const saved = savedFor(row);
  if (!saved) return false;
  const {store,state} = saved;
  // On foot in the Lidl car park. Only the live world can check a free bay.
  state.pos = { x: FINISH.x, z: FINISH.z, h: -0.83 };
  // Preserve the old station return for saves from before the Kuba challenge.
  if (!row.bet && !row.duel && state.welcome?.phase === 'station' && !organizerMission(state.welcome))
    state.welcome.phase = 'life';
  const savedAt = Math.max(Date.now(), state.savedAt + 1);
  if (!store.save(state, savedAt)) return false;
  if (row.bet?.mission && row.result?.mission && row.result.outcome === 'win' && state.welcome?.next.won)
    parkingReturn = { key:store.key, owner:soloKey(''), savedAt, revision:state.welcome.revision, racers:row.racers };
  return true;
}

// Called only after restoring the account. A reload during a drive means
// leaving early. Direct links and copied challenge URLs have no ticket.
export function welcomeRoute() {
  const row = ticket();
  if (row?.visit) { clearWelcomeRace(); return null; }
  if (row?.stage === 'race' && location.hash === '#dubina') return 'race';
  clearWelcomeRace();
  if (!row || location.hash || !['race', 'station', 'life'].includes(row.stage)) return null;
  if (row.stage === 'life' && !arriveAtFinish(row)) return null;
  rememberFailure(row);
  return 'resume';
}
