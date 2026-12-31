// Only an actual, successful profile response can carry an owner grant.
// Consume it once, before the mutable profile is exposed to the game.
const grants = new WeakMap();

export async function fetchAccount(action, options) {
  const start = performance.now();
  const response = await fetch('/account/' + action, options);
  const data = await response.json();
  const ms = data?.devModeMs;
  if (action === 'profile' && response.ok && typeof data?.uid === 'string' && /^p[a-f0-9]{32}$/.test(data.uid)
      && Number.isSafeInteger(ms) && ms > 0 && ms <= 12 * 3600000) {
    grants.set(data, { uid:data.uid, until:start + ms });
  }
  return { response, data };
}

export function takeOwnerAccess(profile) {
  const grant = grants.get(profile);
  grants.delete(profile);
  return grant && grant.uid === profile.uid ? Math.max(0, Math.floor(grant.until - performance.now())) : 0;
}
