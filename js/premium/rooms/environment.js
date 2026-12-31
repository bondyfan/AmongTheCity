// Temporary simulation inputs only. Never write these into a save, dev
// preferences, public day votes, or the user's solo clock.
export let roomRules = null;
const listeners = new Set();
export function onRoomRulesChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function applyRoomRules(settings, serverTime) {
  roomRules = settings && Object.freeze({ ...settings, season: settings.weather === 'snow' ? 'winter' : 'auto',
    weatherEpoch: (Number.isFinite(serverTime) ? serverTime : Date.now()) - performance.now() });
  for (const fn of listeners) fn(roomRules);
}
