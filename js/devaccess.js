// The URL is still an explicit opt-in. Automatic activation only comes
// from a private, authenticated account response and expires with it.
let until = 0, timer;
const listeners = new Set();
const explicit = () => new URLSearchParams(globalThis.location?.search ?? '').has('devmode');
export const isDevMode = () => explicit() || Date.now() < until;

export function onDevModeChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function setAccountDevMode(ms) {
  const active = until !== 0;
  clearTimeout(timer);
  const valid = Number.isFinite(ms) && ms > 0 && ms <= 12 * 3600000;
  until = valid ? Date.now() + ms : 0;
  if (valid) timer = setTimeout(() => setAccountDevMode(0), ms);
  if (!explicit() && active !== valid) for (const fn of listeners) fn(valid);
}
