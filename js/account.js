import { FREE_SAVE_KEY, nameConflict } from './free-slots.js';
import { SERVER_URL } from '../server-config.js';
import { setAccountDevMode } from './devaccess.js';
import { fetchAccount } from './account-profile.js';
import { accountSaves, useSaves } from './account-saves.js';
import { bindProfilePremium, bindPremiumAccount, invalidatePremiumAccount, refreshPremium } from './premium/access.js';

const listeners = new Set();
const marker = 'atc-account-change';
const characterMarker = 'atc-character-change';
let profile, saves, generation = 0, profileRequest = 0, refreshTimer, lastCheck = 0;
let message = '', restoring;
export const account = () => profile;
export const accountNotice = () => message;
export const onAccountChange = fn => { listeners.add(fn); return () => listeners.delete(fn); };
function notify(reason = '') {
  message = reason;
  for (const fn of listeners) fn();
}

function apply(data) {
  const user = data?.uid ? data : null;
  if (user?.uid !== profile?.uid) {
    generation++;
    saves = user ? accountSaves(user, request, notify) : null;
    useSaves(saves);
  } else if (user?.saves) {
    user.saves = saves.refresh(user.saves);
  }
  profile = user;
  void bindProfilePremium(user);
  lastCheck = Date.now();
  setAccountDevMode(user?.devModeMs);
  clearTimeout(refreshTimer);
  if (user) refreshTimer = setTimeout(() => {
    if (!document.hidden) restoreAccount();
  }, 6 * 3600000);
  notify();
}

function announce(key = marker) {
  try { localStorage.setItem(key, crypto.randomUUID()); } catch {}
}

export async function request(action, body = {}, credential) {
  const switching = action === 'login' || action === 'logout' || action === 'delete';
  if (!switching) return send(action, body, credential);
  const previous = profile;
  invalidatePremiumAccount();
  try { return await send(action, body, credential); }
  catch (error) {
    // A failed switch still needs a fresh cookie check before restoring access.
    if (profile === previous) {
      if (previous?.devModeMs) await restoreAccount();
      else void bindPremiumAccount(previous?.uid, previous?.premiumBilling === 'test');
    }
    throw error;
  }
}

async function send(action, body, credential) {
  const start = generation;
  const sequence = action === 'profile' ? ++profileRequest : null;
  const headers = { 'Content-Type': 'application/json' };
  if (credential) headers.Authorization = 'Bearer ' + credential;
  const encoded = JSON.stringify({ ...(profile && {uid:profile.uid}), ...body });
  const {response:res, data} = await fetchAccount(action, {
    method:'POST', cache:'no-store', credentials:'same-origin', headers,
    signal:AbortSignal.timeout(action === 'profile' ? 8000 : 15000),
    keepalive:action === 'save' && encoded.length < 16000, body:encoded,
  });
  if (start !== generation) throw Error('Účet se změnil. Zkus to znovu.');
  // A slow profile read must not undo a newer read or a confirmed deletion.
  if (sequence !== null && sequence !== profileRequest) return profile ?? {};
  if (!res.ok) {
    if (res.status === 401 && action !== 'login') apply(null);
    if (res.status===403 && data?.error==='premium_required')
      throw Object.assign(Error(action === 'join' ? 'Volný server vyžaduje Premium.' : 'Tento vzhled vyžaduje Premium.'),
        {status:403, code:'premium_required'});
    if (res.status===409 && data?.error==='name_taken')
      throw Object.assign(Error(nameConflict(data.mode)),{status:409,code:'name_taken',mode:data.mode});
    const errors = {
      401: 'Přihlášení vypršelo. Přihlas se prosím znovu.',
      403: 'Použij ověřený účet Gmail.',
      409: 'Účet nebo postava se změnily v jiné kartě. Otevři nabídku znovu.',
      422: 'Zkontroluj přezdívku a vzhled postavy.',
      429: 'Příliš mnoho pokusů. Zkus to za minutu.',
    };
    throw Object.assign(Error(errors[res.status] || 'Server teď neodpovídá.'), { status:res.status });
  }
  if (action === 'login') {
    // A login response alone does not mean the browser accepted the cookie.
    const verified = await request('profile');
    if (!verified.uid || verified.uid !== data.uid) throw Error('Pro přihlášení povol cookies pro tuto hru.');
    announce();
    return verified;
  }
  if (action === 'profile') apply(data);
  else if (action === 'join') setAccountDevMode(data.devModeMs);
  else if (action === 'delete' || action === 'logout') {
    apply(null);
    announce();
  } else if (action === 'character' && profile) {
    profileRequest++;
    profile.character = data.character;
    if (data.character === null) profile.positions = {};
    announce(characterMarker);
    notify();
  } else if (action === 'save' && body.slot?.startsWith(FREE_SAVE_KEY)) {
    profileRequest++;
    if (body.state === null || (body.base === null && body.state?.freeCharacter)) announce(characterMarker);
  }
  return data;
}

export function restoreAccount(force = false) {
  if (!SERVER_URL) { apply(null); return Promise.resolve(); }
  if (restoring && !force) return restoring;
  const start = generation;
  let previous;
  try { previous = sessionStorage.getItem('atc-multiplayer'); } catch {}
  const attempt = request('profile', {}, previous).then(() => {
    if (restoring !== attempt) return;
    try { sessionStorage.removeItem('atc-multiplayer'); } catch {}
    saves?.retry();
  }).catch(e => {
    if (restoring !== attempt || (start !== generation && profile)) return;
    if (e.status === 401) {
      try { sessionStorage.removeItem('atc-multiplayer'); } catch {}
    }
    if (!profile) apply(null);
    if (e.status !== 401) invalidatePremiumAccount();
    notify(e.status === 401 ? e.message : 'Účet se nepodařilo načíst. Zkus to znovu.');
  }).finally(() => { if (restoring === attempt) restoring = null; });
  return restoring = attempt;
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', e => {
    if (e.key === characterMarker) {
      if (profile) void restoreAccount(true);
      return;
    }
    if (e.key !== marker && e.key !== null) return;
    apply(null);
    restoreAccount(true);
  });
  window.addEventListener('online', () => { if (profile || message) restoreAccount(); });
  window.addEventListener('pageshow', e => {
    if (e.persisted) {
      invalidatePremiumAccount();
      restoreAccount();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && profile && Date.now()-lastCheck > 6 * 3600000) restoreAccount();
    else if (!document.hidden && profile) void refreshPremium();
  });
}
