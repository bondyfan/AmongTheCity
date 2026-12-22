// Pick once, before the renderer and the mesher pool start. Resizing a desktop
// window or rotating the phone must never switch settings mid-session.
export function isTouchDevice(nav, media) {
  if (!nav?.maxTouchPoints) return false;
  return !!(nav.userAgentData?.mobile || /iPhone|iPad|iPod|Android/i.test(nav.userAgent)
    || nav.platform === 'MacIntel' && nav.maxTouchPoints > 1
    || media?.('(pointer: coarse) and (hover: none)').matches === true);
}

export const MOBILE = isTouchDevice(globalThis.navigator, globalThis.matchMedia?.bind(globalThis));

// A process killed during startup cannot run a catch block. Keep only a
// short-lived marker for this tab, never the player's location or account.
// Normal navigation (including an intentional reload) clears it on pagehide.
const START_KEY = 'atc-mobile-entering';
export function interruptedStart(host) {
  try {
    const age = Date.now() - Number(host.sessionStorage.getItem(START_KEY));
    return age >= 0 && age < 10 * 60_000;
  } catch { return false; }
}
export const RECOVERY = MOBILE && interruptedStart(globalThis);

export function markStart(host) {
  const clear = () => {
    try { host.sessionStorage.removeItem(START_KEY); } catch { /* private browsing */ }
  };
  try { host.sessionStorage.setItem(START_KEY, String(Date.now())); } catch { return; }
  host.addEventListener('pagehide', clear, { once: true });
  return clear;
}
