import { allowedChoice } from './premium/creator/model.js';
import { hasPremium } from './premium/access.js';
import { soloKey, soloStore } from './account-saves.js';
import { regionKey, regionId, REGIONS } from './regions.js';
import { FREE_SAVE_KEY } from './savegame.js';
import { FREE_LOOK_KEY, LOOK_KEY, creatorLook, loadMyLook, validLook } from './characters/appearance.js';
import { welcomeStore } from './welcome/return.js';
import { freeStart, replayChoice } from './welcome/free-menu.js';

// Both existing saves keep their original owners and storage. A saved
// character can predate the first checkpoint or the separate look key.
export function freeProfiles() {
  const ordinary = soloStore(regionKey(FREE_SAVE_KEY));
  const welcome = regionId() === 'cz' ? welcomeStore() : null;
  const profiles = [];
  let blocked = false;
  for (const store of [welcome, ordinary]) {
    if (!store) continue;
    const local = store === welcome;
    const { state, ok, reason } = store.peek();
    if (reason !== 'empty' && (!ok || (local && !state.welcome))) {
      blocked = true;
      continue;
    }
    const key = local ? store.key : soloKey(store.key);
    const look = loadMyLook(local ? key + ':' + FREE_LOOK_KEY : soloKey(FREE_LOOK_KEY));
    const legacy = !local && loadMyLook(soloKey(LOOK_KEY));
    const code = (local || soloKey('') ? state.look : look) || state.look || look ||
      (legacy && legacy.startsWith('1-') ? legacy : '');
    const { pos, savedAt } = state;
    const rg = pos?.rg ?? 'cz';
    const resume = !!pos && (rg === regionId() || (!local && Object.hasOwn(REGIONS, rg) &&
      regionKey(FREE_SAVE_KEY, REGIONS[rg]) === store.key));
    profiles.push({ local, key, state, code, saved:ok, existing:!!(ok || look), resume,
      stamp:JSON.stringify([key,ok,savedAt,state.welcome?.revision,pos,state.look,look]) });
  }
  profiles.sort((a,b) => Number(b.existing) - Number(a.existing) || Number(b.resume) - Number(a.resume));
  return { profiles, blocked };
}

export function freeChoice(profile, code, action, realistic = true) {
  const current = freeProfiles().profiles.find(p => p.stamp === profile.stamp);
  if (!current || !(current.existing ? validLook(code) : allowedChoice(code,null,hasPremium()))) return null;
  const { local, key, resume, saved, state } = current;
  const replay = action === 'replay', restart = action === 'restart';
  if (action === 'resume' ? !resume : !['start','restart','replay'].includes(action)) return null;
  if (resume && action === 'start') return null;
  const choice = { mode:'single', campaign:false, freeroam:true, realistic, start:null, freeLook:code };
  if (restart) choice.restartFree = true;
  if (local && !replay) return { ...choice, realistic:true, welcome:true, welcomeOwner:key };
  const id = action === 'resume' ? null : 'pardubice';
  const pick = freeStart(replay ? replayChoice : {id, realistic}, !saved || restart, regionId() === 'cz');
  return { ...choice, start:pick.id, realistic:pick.realistic, freeOwner:soloKey(FREE_SAVE_KEY),
    ...(pick.freeOpening && {freeOpening:pick.freeOpening}),
    ...(action === 'resume' && { resumeRegion:state.pos.rg ?? 'cz' }) };
}
