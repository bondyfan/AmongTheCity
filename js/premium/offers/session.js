import { onPremiumChange, premiumStatus } from '../access.js';

// One explanation at a time. Never queue another offer behind a dismissal.
// Keys are fixed catalogue entries, not a growing history of player actions.
const quietUntil = new Map();
let host = null, current = null;

export function bindWorld(ctx) {
  function dispose() {
    ctx.signal?.removeEventListener('abort', dispose);
    if (host !== ctx) return;
    current?.abort();
    host = null;
    quietUntil.clear();
  }
  if (!ctx.signal?.aborted) {
    current?.abort();
    host = ctx;
    quietUntil.clear();
    ctx.signal?.addEventListener('abort', dispose, { once: true });
  }
  return { dispose };
}

function allowed(feature) {
  const { active, ready } = premiumStatus();
  if (!ready || active || document.hidden) return false;
  // The account and character editor also run before the first world.
  if (!host) return feature === 'creator' && !!document.querySelector('#atc-menu:not(.atc-menu-out)');
  return !host.signal?.aborted && !host.isBusy() && !host.vitals?.hungry?.()
    && !host.vitals?.down?.() && !host.wanted?.stars?.() && !host.wanted?.searching?.();
}

export function beginOffer(feature, copy) {
  if (current || performance.now() < (quietUntil.get(copy) ?? 0) || !allowed(feature)) return null;
  const controller = new AbortController();
  current = controller;
  const { signal } = controller;
  const check = () => {
    if (!signal.aborted && !allowed(feature)) controller.abort();
    return !signal.aborted;
  };
  const unsubscribe = onPremiumChange(check);
  // Only watch while visible. The phone doesn't pause traffic or pursuits.
  const timer = setInterval(check, 250);
  signal.addEventListener('abort', () => {
    clearInterval(timer);
    unsubscribe();
    current = null;
  }, { once: true });
  return {
    signal, check,
    finish(shown) {
      if (shown && !signal.aborted) quietUntil.set(copy, performance.now() + 5000);
      controller.abort();
    },
  };
}
