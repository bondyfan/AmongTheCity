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
export function interruptedPhase(host) {
  try {
    const saved = JSON.parse(host.sessionStorage.getItem(START_KEY));
    const age = Date.now() - (saved?.at ?? saved); // Older markers were just timestamps.
    if (age >= 0 && age < 10 * 60_000)
      return typeof saved?.phase === 'string' && saved.phase.slice(0, 40) || 'Spouštění hry';
  } catch { /* private browsing */ }
  return '';
}
export const interruptedStart = host => !!interruptedPhase(host);
export const RECOVERY = MOBILE && interruptedPhase(globalThis);

export function markStart(host, phase) {
  const clear = () => {
    host.removeEventListener('pagehide', clear);
    try { host.sessionStorage.removeItem(START_KEY); } catch { /* private browsing */ }
  };
  try { host.sessionStorage.setItem(START_KEY, JSON.stringify({ at: Date.now(), phase })); } catch { return; }
  host.addEventListener('pagehide', clear, { once: true });
  return clear;
}
