import { takeOwnerAccess } from '../account-profile.js';

// Only the private, cookie-verified profile can carry the owner's lease.
// Dev mode, local preferences and the login response do not grant access.
export const PRICES = Object.freeze({ monthly: 99 });
const empty = ready => ({ active: false, ready, checkoutAvailable: false, plan: null, expiresAt: null });
let state = Object.freeze(empty(false)), uid = null, version = 0, pending, action;
let timer, deadline = 0, admin = null;
const listeners = new Set();

function publish(next, force = false) {
  const previous = state;
  if (!force && next.portalAvailable === previous.portalAvailable &&
      Object.keys(next).every(key => next[key] === previous[key])) return;
  state = Object.freeze(next);
  for (const fn of [...listeners]) {
    try { fn(state, previous); } catch (error) { console.error(error); }
  }
}

export function premiumStatus() {
  // Background tabs can suspend timers past the end of a paid period.
  if ((admin || state.active) && (Date.now() >= (admin ?? state).expiresAt || performance.now() >= deadline)) {
    admin = null;
    publish(empty(false));
    void refreshPremium();
  }
  return state;
}
export function hasPremium() { return premiumStatus().active; }
export function onPremiumChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

async function post(route, data = {}, signal) {
  const timeout = AbortSignal.timeout(15000);
  const response = await fetch('/account/premium/' + route, {
    method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    signal: signal && AbortSignal.any ? AbortSignal.any([signal, timeout]) : timeout,
    body: JSON.stringify({ uid, ...data }),
  });
  if (!response.ok) throw Error('Předplatné teď nelze ověřit.');
  const result = await response.json();
  if (result?.uid !== uid || result.mode !== 'test') throw Error('Účet se změnil.');
  return result;
}

function schedule(ms) {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (globalThis.document?.hidden) {
      if (!state.active) return;
      const left = Math.min(deadline - performance.now(), state.expiresAt - Date.now());
      if (left > 0) schedule(Math.ceil(left));
      else publish(empty(false));
      return;
    }
    premiumStatus();
    void refreshPremium();
  }, ms);
  timer.unref?.();
}

export function refreshPremium() {
  if (!uid) return Promise.resolve(premiumStatus());
  if (pending) return pending;
  const start = version, time = performance.now();
  pending = post('status').then(data => {
    if (start !== version) return;
    if (typeof data.active !== 'boolean') throw Error();
    let next = empty(true);
    if (data.active) {
      if (typeof data.plan !== 'string' || !Object.hasOwn(PRICES, data.plan) || !Number.isSafeInteger(data.expiresAt) ||
          !Number.isSafeInteger(data.serverTime) || data.expiresAt <= Date.now()) throw Error();
      const remaining = data.expiresAt - data.serverTime - (performance.now() - time);
      if (remaining <= 0) throw Error();
      deadline = time + Math.min(300000, data.expiresAt - data.serverTime);
      next = { ...next, active: true, plan: data.plan, expiresAt: data.expiresAt };
      schedule(Math.min(240000, Math.ceil(remaining)));
    } else {
      next.checkoutAvailable = data.checkoutAvailable === true;
      if (!next.checkoutAvailable && data.portalAvailable === true) next.portalAvailable = true;
      schedule(240000);
    }
    publish(next);
  }).catch(() => {
    if (start !== version) return;
    schedule(60000);
    publish(empty(false));
  }).finally(() => { if (start === version) pending = null; }).then(() => state);
  return pending;
}

function reset(next, ready) {
  version++;
  clearTimeout(timer);
  uid = next;
  pending = action = null;
  const wasAdmin = !!admin;
  admin = null;
  publish(empty(ready),wasAdmin);
}

// An unverified account must not look like a confirmed free membership.
export function invalidatePremiumAccount() { reset(null, false); }

// This tab can opt out of an existing grant, never create or renew one.
const freeKey = id => 'atc-admin-free-' + id;
export function adminPremiumEnabled(id) {
  const status = premiumStatus();
  return admin && admin.uid === id ? status.active : null;
}

function displayAdmin(enabled, force = false) {
  publish(enabled ? { ...empty(true), active:true, plan:'admin', expiresAt:admin.expiresAt } : empty(true), force);
}

export function setAdminPremium(id, enabled) {
  if (typeof enabled !== 'boolean' || adminPremiumEnabled(id) === null) return false;
  try {
    if (enabled) sessionStorage.removeItem(freeKey(id));
    else sessionStorage.setItem(freeKey(id),'1');
  } catch { /* The switch still works without storage until reload. */ }
  displayAdmin(enabled);
  return true;
}

// /account/profile sets devModeMs only for the server's verified owner email.
// Keep this independent of Stripe and the user-toggleable developer UI.
export function bindProfilePremium(profile) {
  const ms = takeOwnerAccess(profile);
  if (!ms) {
    return bindPremiumAccount(profile?.uid, profile?.premiumBilling === 'test');
  }
  // Invalidate any outstanding checkout or status from a previous identity
  // without publishing a transient downgrade during a normal profile refresh.
  version++;
  clearTimeout(timer);
  uid = pending = action = null;
  const same = admin?.uid === profile.uid;
  let enabled = same ? state.active : true;
  if (!same) {
    try { enabled = sessionStorage.getItem(freeKey(profile.uid)) !== '1'; } catch {}
  }
  admin = { uid:profile.uid, expiresAt:Date.now()+ms };
  deadline = performance.now() + ms;
  timer = setTimeout(premiumStatus, ms);
  timer.unref?.();
  displayAdmin(enabled,!same);
  return Promise.resolve(state);
}

// Called only after checking the profile cookie. Servers without the
// optional billing route cause no requests or polling.
export function bindPremiumAccount(accountUid, enabled) {
  const next = enabled === true && accountUid ? accountUid : null;
  if (!next || next !== uid) reset(next, !next);
  return refreshPremium();
}

async function open(route, data, signal) {
  if (!uid || action || signal?.aborted) return false;
  const start = version;
  action = route;
  try {
    const result = await post(route, data, signal);
    if (start !== version || signal?.aborted) return false;
    const url = new URL(result.url);
    const host = route === 'checkout' ? 'checkout.stripe.com' : 'billing.stripe.com';
    if (url.origin !== 'https://' + host || url.username || url.password) return false;
    window.location.assign(url.href);
    return true;
  } catch {
    if (start === version && !signal?.aborted) await refreshPremium();
    return false;
  } finally { if (start === version) action = null; }
}

export async function startCheckout(plan, signal) {
  if (typeof plan !== 'string' || !Object.hasOwn(PRICES, plan) || !premiumStatus().checkoutAvailable) return false;
  return open('checkout', { plan }, signal);
}

export async function openBillingPortal(signal) {
  const current = premiumStatus();
  if (!current.active && !current.portalAvailable) return false;
  return open('portal', {}, signal);
}
