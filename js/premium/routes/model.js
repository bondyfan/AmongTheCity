import { hasPremium } from '../access.js';
import { validateRoute } from './validation.js';

export { DEFAULT_RULES, validateRoute } from './validation.js';

let current = null, challenges = null;

export function bindRoutes(ctx, open) {
  const profile = ctx.profileKey(), region = ctx.regionId();
  const uid = ctx.account?.()?.uid ?? null;
  const session = {
    region, open,
    key: 'atc:routes:v1:' + JSON.stringify([profile, region, uid]),
    valid: () => current === session && !ctx.signal?.aborted && !!profile &&
      profile === ctx.profileKey() && region === ctx.regionId() && uid === (ctx.account?.()?.uid ?? null),
    dispose() { if (current === session) current = null; },
  };
  current = session;
  return session;
}

export function openRoutes() {
  if (!current?.valid()) return false;
  return current.open();
}

export function registerChallenges(open) {
  challenges = open;
  return () => { if (challenges === open) challenges = null; };
}

function records(session) {
  const raw = localStorage.getItem(session.key);
  const rows = raw === null ? [] : JSON.parse(raw);
  if (!Array.isArray(rows)) throw Error('Nečitelný seznam tras.');
  return rows;
}

export function library(session) {
  if (!session?.valid()) return { routes: [], error: 'Otevři Trasy v aktivním profilu.' };
  try {
    const rows = records(session);
    const routes = rows.map(validateRoute).filter(r => r?.region === session.region);
    return { routes, error: routes.length === rows.length ? '' : 'Některé záznamy nelze přečíst. Zůstaly uložené.' };
  } catch { return { routes: [], error: 'K uloženým trasám teď není přístup.' }; }
}

export function listRoutes() {
  return library(current).routes;
}

// A revised course always gets a fresh ID. Existing invitations and ghosts
// continue to refer to the exact gates they were created for.
export function saveRoute(session, draft) {
  if (!session?.valid() || !hasPremium() || draft?.region !== session.region) return null;
  const route = validateRoute(draft);
  if (!route) return null;
  try {
    const rows = records(session);
    if (rows.some(r => r?.id === route.id)) return null;
    localStorage.setItem(session.key, JSON.stringify([route, ...rows]));
    return route;
  } catch { return null; }
}

export function removeRoute(session, route) {
  const expected = validateRoute(route);
  if (!session?.valid() || expected?.region !== session.region) return false;
  try {
    const rows = records(session);
    const index = rows.findIndex(r => r?.id === expected.id &&
      JSON.stringify(validateRoute(r)) === JSON.stringify(expected));
    if (index < 0) return false;
    rows.splice(index, 1);
    localStorage.setItem(session.key, JSON.stringify(rows));
    return true;
  } catch { return false; }
}

export function openChallenges(session, preview = null) {
  if (!session?.valid() || !challenges) return false;
  if (preview === null) return challenges(null) ?? true;
  if (!hasPremium()) return false;
  const expected = validateRoute(preview);
  if (!expected) return false;
  // Another tab can remove or change a stored entry while this panel is open.
  const saved = listRoutes().find(r => r.id === expected.id);
  if (!saved || JSON.stringify(saved) !== JSON.stringify(expected)) return false;
  return challenges(saved) ?? true;
}
