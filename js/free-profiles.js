import { freeIds, soloKey, soloStore } from './account-saves.js';
import { regionKey, regionId, REGIONS } from './regions.js';
import { blank, welcomeState } from './savegame.js';
import { characterName, characterNameKey, freeSlot, validFreeId } from './free-slots.js';
import { bagSnapshot } from './free-bag.js';
import { FREE_BAG_KEY } from './playrules.js';
import { FREE_LOOK_KEY, LOOK_KEY, creatorLook, loadMyLook, saveMyLook, validLook } from './characters/appearance.js';
import { welcomeStore } from './welcome/return.js';
import { freeStart, replayChoice } from './welcome/free-menu.js';
import { placeOf } from './startplace.js';
import { hasPremium } from './premium/access.js';
import { allowedChoice } from './premium/creator/model.js';

const storeFor = (local, id) => local ? welcomeStore() : soloStore(regionKey(freeSlot(id)));
const lookKeyFor = p => p.local || p.freeId ? p.key + ':' + FREE_LOOK_KEY : soloKey(FREE_LOOK_KEY);
const bagKeyFor = p => p.local || p.freeId ? p.key + '-bag' : regionKey(soloKey(FREE_BAG_KEY));
function bagStamp(profile) {
  try { return localStorage.getItem(bagKeyFor(profile)); } catch { return undefined; }
}

// Read both old addresses in place, including a look saved before the first
// checkpoint. No migration, slot reservation or recovery write on menu open.
function inspect(local, freeId) {
  const store = storeFor(local, freeId);
  const { state, ok, reason } = store.peek();
  if (reason !== 'empty' && (!ok || (local && !state.welcome))) return { blocked:true };
  const key = local ? store.key : soloKey(store.key);
  const address = {local,freeId,key};
  const look = loadMyLook(lookKeyFor(address));
  if (!ok && (!look || freeId || store.deleted?.())) return null;
  const legacy = !local && !freeId && loadMyLook(soloKey(LOOK_KEY));
  const code = (local || freeId || soloKey('') ? state.look : look) || state.look || look ||
    (legacy && legacy.startsWith('1-') ? legacy : '');
  const { pos, freeCharacter } = state;
  const rg = pos?.rg ?? 'cz';
  const resume = !!pos && (rg === regionId() || (!local && Object.hasOwn(REGIONS, rg) &&
    regionKey(freeSlot(freeId), REGIONS[rg]) === store.key));
  const place = !resume ? 'Pardubice' : rg === 'cz' ? placeOf(pos.x,pos.z).name : REGIONS[rg].name;
  return { ...address, id:freeId ?? (local ? 'welcome' : 'ordinary'), state, code, saved:ok,
    name:freeCharacter?.name ?? '', realistic:local || freeCharacter?.realistic !== false, resume, place,
    stamp:JSON.stringify([key,ok,state,code,look]),
    bagStamp:bagStamp(address) };
}

export function freeProfiles() {
  const rows = [regionId() === 'cz' && inspect(true), inspect(false), ...freeIds().map(id => inspect(false,id))];
  const profiles = rows.filter(p => p && !p.blocked);
  profiles.sort((a,b) => Number(b.resume) - Number(a.resume) || b.state.savedAt - a.state.savedAt);
  return { profiles, blocked:rows.some(p => p?.blocked) };
}

export function freeNameConflict(value, onlineName) {
  const key=characterNameKey(value);
  if (!key) return null;
  if (key===characterNameKey(onlineName)) return 'multiplayer';
  return freeProfiles().profiles.some(row=>characterNameKey(row.name)===key) ? 'solo' : null;
}

export const freeNameTaken = (value, onlineName) => !!freeNameConflict(value,onlineName);
export const freeNameError = p => !p.local && storeFor(false,p.freeId).nameError?.();

function recheck(p) {
  if (!p?.stamp || (p.local && (regionId() !== 'cz' || p.freeId !== undefined)) ||
      (p.freeId !== undefined && !validFreeId(p.freeId))) return null;
  const now = inspect(p.local,p.freeId);
  return now?.stamp === p.stamp ? now : null;
}

export async function deleteFreeProfile(profile) {
  const p = recheck(profile);
  if (!p || p.bagStamp === undefined || p.bagStamp !== profile.bagStamp) return false;
  const bag = bagKeyFor(p), look = lookKeyFor(p);
  const store = storeFor(p.local,p.freeId);
  const remote = !p.local && !!soloKey('');
  const unchanged = () => {
    const now = recheck(p);
    return !!now && now.bagStamp === p.bagStamp;
  };
  try {
    const oldLook = localStorage.getItem(look);
    if (remote && p.saved && !await store.deleteFree(unchanged)) return false;
    // Account data may have changed while waiting for the server. Never
    // clean up a different player's keys or a newer local inventory.
    if (!p.local && soloKey(store.key) !== p.key) return false;
    if (localStorage.getItem(bag) !== p.bagStamp || localStorage.getItem(look) !== oldLook) return false;
    if (!remote && p.saved) {
      localStorage.removeItem(p.key);
      if (localStorage.getItem(p.key) !== null) return false;
    }
    if (p.bagStamp !== null) localStorage.removeItem(bag);
    saveMyLook('',look);
    return localStorage.getItem(bag) === null && localStorage.getItem(look) === null &&
      !inspect(p.local,p.freeId);
  } catch { return false; }
}

// Naming is an explicit, independent action. It never uses the preview (which
// could be a temporary replacement for a missing model) or a multiplayer name.
export function nameFreeProfile(profile, value) {
  const name = characterName(value);
  const p = recheck(profile);
  if (!name || !p || p.name || freeNameTaken(name)) return null;
  const bag = bagSnapshot(bagKeyFor(p));
  const state = { ...p.state, freeCharacter:{ name, realistic:p.realistic, initial:!p.saved, bag } };
  if (!state.look) state.look = p.code;
  if (p.local && !p.saved) state.welcome = welcomeState();
  if (!storeFor(p.local,p.freeId).save(state,Math.max(Date.now(),state.savedAt+1))) return null;
  return inspect(p.local,p.freeId);
}

export function createFreeCharacter(value, code, realistic, owner) {
  const name = characterName(value);
  const look = creatorLook(code);
  if (!name || freeNameTaken(name) || !allowedChoice(look,null,hasPremium()) || regionId() !== 'cz' || owner !== soloKey('')) return null;
  const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2,'0')).join('');
  const store = storeFor(false,id);
  // A committed identity can be reopened even if the player leaves during
  // loading. The first handover checkpoint removes the initial flag.
  if (store.peek().reason !== 'empty' || !store.save({ ...blank(), look,
    freeCharacter:{ name, realistic, initial:true } })) return null;
  return freeChoice(inspect(false,id),look,'start',realistic);
}

export function freeChoice(profile, code, action, realistic = profile.realistic) {
  const current = recheck(profile);
  if (!current?.name || !validLook(code)) return null;
  const { local, key, resume, saved, state, freeId, name } = current;
  const replay = action === 'replay', restart = action === 'restart';
  if (action === 'resume' ? !resume : !['start','restart','replay'].includes(action)) return null;
  if (resume && action === 'start') return null;
  const choice = { mode:'single', campaign:false, freeroam:true, realistic, start:null, freeName:name,
    freeLook:validLook(current.code) || code,
    ...(!replay && {freeCheckpoint:local ? state.welcome.revision : state.savedAt}) };
  if (restart) choice.restartFree = true;
  if (local && !replay) return { ...choice, realistic:true, welcome:true, welcomeOwner:key };
  const id = action === 'resume' ? null : 'pardubice';
  const initial = !saved || restart || state.freeCharacter?.initial;
  const pick = freeStart(replay ? replayChoice : {id, realistic},initial,regionId() === 'cz');
  return { ...choice, start:pick.id, realistic:pick.realistic, freeOwner:soloKey(freeSlot(freeId)),
    ...(freeId && {freeId}), ...(pick.freeOpening && {freeOpening:pick.freeOpening}),
    ...(action === 'resume' && { resumeRegion:state.pos.rg ?? 'cz', resumePos:state.pos }) };
}
