// The race has its own disposable career. Only a ticket held both by this
// history entry and by this tab can reopen the exact station checkpoint.
import { soloKey, soloStore } from '../account-saves.js';
import { browserStore, FREE_SAVE_KEY, SAVE_KEY } from '../savegame.js';
import { regionId } from '../regions.js';
import { FINISH } from '../../server-city/races/course.js';

const TICKET = 'atc-welcome-race';
const MAX_AGE = 2 * 60 * 60 * 1000;

// Account storage accepts only the existing campaign and ordinary free slots.
// Never borrow either of those, even when it happens to be empty.
export const welcomeKey = () => soloKey(FREE_SAVE_KEY + '-welcome');
const uniqueId = () => globalThis.crypto?.randomUUID?.() ?? Date.now() + '-' + Math.random();

export function welcomeStore() {
  const key = welcomeKey();
  const disk = browserStore(key);
  return {
    ...disk,
    save(state) {
      if (key !== welcomeKey() || regionId() !== 'cz' || typeof state.welcome?.revision !== 'string') return false;
      const current = disk.load();
      const expected = current.reason === 'empty' ? '' : current.state.welcome?.revision;
      if (expected !== state.welcome.revision) return false;
      const revision = uniqueId();
      if (!disk.save({ ...state, welcome: { ...state.welcome, revision } })) return false;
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

function ticket() {
  try {
    const row = JSON.parse(sessionStorage.getItem(TICKET));
    if (!row?.id || row.id !== history.state?.welcomeRace ||
        !(row.time <= Date.now() && Date.now() - row.time < MAX_AGE)) return null;
    if (row.visit) {
      const saved=visitSave(row.visit);
      return saved && row.revision===saved.savedAt ? row : null;
    }
    const saved = checkpoint();
    if (saved?.store.key === row.key && saved.revision === row.revision) return row;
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
  // An invited driver may have left an active fare far from Pardubice.
  if (choice?.live?.role==='guest') row.guest=true;
  return choice ? route(row, '', () => launch(choice)) : route(row, 'dubina');
}

// The station also accepts an offline driver from ordinary free play.
// Only an explicit null uid denotes that guest, never a missing account.
function visitSave({uid,mode,world,freeroam}) {
  if (regionId()!=='cz') return null;
  if (uid === null) {
    if (soloKey('') || mode!=='single' || freeroam!==true) return null;
  } else if (!uid || soloKey('')!==uid+':') return null;
  const store=mode==='server' && ['relaxed','realistic'].includes(world)
    ? browserStore('atc-mp-'+uid+'-'+world)
    : mode==='single' ? soloStore(freeroam ? FREE_SAVE_KEY : SAVE_KEY) : null;
  const saved=store?.load();
  return saved?.ok && saved.state.savedAt && saved.state.pos ? saved.state : null;
}

let openingVisit=false;
export function startVisit({uid,mode,world,version,freeroam,realistic},launch) {
  const visit={uid,mode,world,version,freeroam,realistic};
  const saved=visitSave(visit);
  if (!saved || ticket()) return false;
  // During career.choose this is a visitor, never a welcome character.
  openingVisit=true;
  try {
    return route({id:uniqueId(),time:Date.now(),visit,revision:saved.savedAt,stage:'race'},'',launch);
  } finally { openingVisit=false; }
}

export function resumeVisit() {
  const row=ticket();
  if (!row?.visit || location.hash) return null;
  clearWelcomeRace();
  if (row.stage!=='station') return null;
  const {uid,mode,world,version,freeroam,realistic}=row.visit;
  return mode==='server' ? {uid,mode,world,version,resume:true}
    : {mode,start:null,freeroam,realistic};
}

export function hasWelcomeRace() {
  return !openingVisit && !globalThis.location?.hash && ticket()?.stage === 'race';
}

export function returnToWelcome(finished) {
  const row = ticket();
  if (!row || row.stage !== 'race' || location.hash) return false;
  const atFinish = finished === true && !row.visit && !row.guest;
  return route({ ...row, stage: atFinish ? 'life' : 'station' }, '');
}

// Called only after restoring the account. A reload during a drive means
// leaving early. Direct links and copied challenge URLs have no ticket.
export function welcomeRoute() {
  const row = ticket();
  if (row?.visit) { clearWelcomeRace(); return null; }
  if (row?.stage === 'race' && location.hash === '#dubina') return 'race';
  clearWelcomeRace();
  if (!row || location.hash || !['race', 'station', 'life'].includes(row.stage)) return null;
  if (row.stage === 'life') {
    const saved = checkpoint();
    if (!saved || saved.revision !== row.revision) return null;
    const { store, state } = saved;
    // On foot in the finish gate on the Lidl car park. Restore the owned
    // vehicle where it was parked, never the temporary competition car.
    state.pos = { x: FINISH.x, z: FINISH.z, h: -0.83 };
    // A race does not resolve a pending phone call or an active fare.
    if (state.welcome.phase === 'station') state.welcome.phase = 'life';
    if (!store.save(state)) return null;
  }
  return 'resume';
}
