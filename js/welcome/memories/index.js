// A page boundary keeps the father's world (including the clocks, the cars,
// the inventory and the wallet) disposable. The ticket only addresses the
// free character's checkpoint. Never copy a story save into a free slot.
import { soloKey, soloStore } from '../../account-saves.js';
import { freeSlot, validFreeId } from '../../free-slots.js';
import { levelOf } from '../../fuel.js';
import { regionId } from '../../regions.js';
import { parse, SAVE_KEY } from '../../savegame.js';
import { welcomeKey, welcomeStore } from '../return.js';
import { memories, progress } from '../story/chapters.js';
import { cleanStart } from '../police-rule.js';
import { savedStars } from '../../wanted.js';

const KEY = 'atc-kuba-memory';
const validPart = part => part === 1 || part === 2;
const past = w => memories(w).completed;
const available = w => w?.phase === 'life' && progress(w).through >= 7;

// Constructing an account store would flush pending writes or move a
// conflict. Inspect only the verified profile and its matching local row.
function original(profile) {
  if (!profile?.uid) return soloKey('') ? {} : soloStore().peek();
  if (soloKey('') !== profile.uid + ':') return {};
  const saved = profile.saves?.[SAVE_KEY], base = saved?.revision ?? null;
  let state = saved?.state;
  try {
    const pending = JSON.parse(localStorage.getItem(soloKey(SAVE_KEY) + ':pending'));
    if (pending && pending.revision !== base && (pending.base === base || pending.previous === base))
      state = pending.state;
  } catch { /* the profile remains readable */ }
  return parse(JSON.stringify(state));
}

function known(profile) {
  const { ok, state } = original(profile);
  return !ok ? 0 : state.heist === 'done' ? 2 : state.prologue === 'done' ? 1 : 0;
}

function checkpoint(row) {
  if (!row || !validPart(row.part) || regionId() !== 'cz' || typeof row.realistic !== 'boolean') return null;
  if (row.welcome && (row.welcome !== true || !row.realistic)) return null;
  if (row.freeId !== undefined && (!validFreeId(row.freeId) || row.welcome)) return null;
  if (row.owner !== (row.welcome ? welcomeKey() : soloKey(freeSlot(row.freeId)))) return null;
  const store = row.welcome ? welcomeStore() : soloStore(freeSlot(row.freeId));
  const { ok, state } = store.peek();
  const revision = row.welcome ? state.welcome?.revision : state.savedAt;
  if (!ok || !revision || revision !== row.revision || !state.pos || state.pos.rg || savedStars(state.wanted) ||
      !available(state.welcome) || row.part > past(state.welcome) + 1) return null;
  return { store, state };
}

function writeTicket(row) {
  try {
    const raw = JSON.stringify(row);
    sessionStorage.setItem(KEY, raw);
    return sessionStorage.getItem(KEY) === raw;
  } catch { return false; }
}

function readTicket() {
  try {
    const row = JSON.parse(sessionStorage.getItem(KEY));
    if (row?.id && row.id === history.state?.kubaMemory && !history.state.welcomeRace &&
        !location.hash) return row;
  } catch { /* a blocked or torn session cannot identify a character */ }
  return null;
}

function clearTicket() {
  try { sessionStorage.removeItem(KEY); } catch {}
  try {
    const { kubaMemory, kubaMemoryDone, ...rest } = history.state ?? {};
    if (kubaMemory) history.replaceState(rest, '');
  } catch {}
}

// Owned cars already travel in the garage save. A loan normally respawns
// beside the player on boot, which would move it away from the workshop.
function parkedLoan(car) {
  if (!car) return undefined;
  if (car.owned || car.fleetStored) return null;
  const { x, y, z, heading, look, damage, flatTyres, brokenLamps } = car;
  return { x, y, z, heading, look, damage, flatTyres, brokenLamps, fuel:levelOf(car) };
}

export function memoryHost(host, ready, account) {
  const owner = soloKey('');
  const refuse = text => { host.hint(text); return false; };
  const unsaved = () => refuse('Vzpomínku nelze spustit. Zkontroluj profil a volné místo v prohlížeči.');
  return {
    known: () => owner === soloKey('') ? known(account?.()) : 0,
    start(part) {
      if (!cleanStart(host)) return false;
      const state = host.career.kubaCampaign();
      if (!validPart(part) || !available(state) || owner !== soloKey('') ||
          history.state?.welcomeRace || history.state?.kubaMemory || location.hash)
        return refuse('Vzpomínka teď není dostupná.');
      if (!host.active || !ready() || host.player.bike || !host.player.grounded ||
          !host.career.welcomeReady() || host.vitals.down())
        return refuse('Zastav, vystup a spusť vzpomínku pěšky.');
      if (part > past(state) + 1) return refuse('Nejdřív si zahraj Poslední vlak z Kolína.');
      const seen = Math.max(past(state), known(account?.()));
      const id = globalThis.crypto?.randomUUID?.() ?? Date.now() + '-' + Math.random();
      if (!writeTicket({ id })) return unsaved();
      try {
        const address = host.career.saveForMemory();
        const row = { ...address, id, part, replay:seen >= part, stage:'enter', loan:parkedLoan(host.loanCar) };
        if (address && checkpoint(row) && cleanStart(host) && writeTicket(row)) {
          const url = new URL(location.href);
          url.searchParams.delete('tp');
          history.replaceState({ ...history.state, kubaMemory:id }, '', url);
          if (readTicket()?.id === id) {
            location.reload();
            return true;
          }
        }
      } catch { /* stay in the present if the browser refused the handover */ }
      clearTicket();
      return unsaved();
    },
  };
}

// Recheck after importing the world, and once more before accepting its end.
export function currentMemory(memory) {
  const row = readTicket();
  return row?.stage === 'playing' && row.id === memory?.id && row.part === memory.part &&
    !!checkpoint(row);
}

export function leaveMemory(memory, completed) {
  const row = readTicket();
  if (!currentMemory(memory)) clearTicket();
  else if (completed && !writeTicket({ ...row, stage:'done' })) {
    // A tab may have filled its storage during the mission. Keep the end
    // receipt on this history entry, still tied to the same playing ticket.
    try { history.replaceState({ ...history.state, kubaMemoryDone:row.id }, ''); } catch {}
  }
  location.reload();
}

// Called only after account restoration. Reloading during the original game
// is cancellation. Only its explicit end callback can advance next.past.
export function resumeMemory() {
  const row = readTicket();
  const saved = checkpoint(row);
  if (saved && row.stage === 'enter' && writeTicket({ ...row, stage:'playing' })) {
    return { mode:'single', campaign:true, name:'Táta', start:null,
      memory:{ id:row.id, part:row.part, replay:row.replay, presentLook:saved.state.look } };
  }
  const completed = row?.stage === 'done' ||
    (row?.stage === 'playing' && history.state?.kubaMemoryDone === row.id);
  clearTicket();
  if (!saved || !['enter','playing','done'].includes(row.stage)) return null;
  const { state, store } = saved;
  const w = state.welcome;
  let revision = row.revision;
  let result = completed ? row.part : 0;
  if (result && past(w) < result) {
    w.next.past = Math.max(past(w), result);
    const now = Math.max(Date.now(), state.savedAt + 1);
    if (checkpoint(row) && store.save(state, now)) {
      revision = row.welcome ? w.revision : now;
      if (checkpoint({ ...row, revision })?.state.welcome.next.past !== result) return null;
    } else result = -1;
  }
  return { mode:'single', start:null, freeroam:true, realistic:row.realistic,
    freeCheckpoint:revision, freeName:state.freeCharacter?.name, freeLook:state.look,
    ...(row.welcome ? { welcome:true, welcomeOwner:row.owner } : { freeOwner:row.owner, freeId:row.freeId }),
    memoryResult:result, memoryLoan:row.loan };
}
