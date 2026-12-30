import { accountProxy } from '../../../server-city/account-proxy.js';
import { isAccountUid } from './entitlement.js';

export function localOrigin(value) {
  try {
    const url = new URL(value);
    return url.origin === value && ['http:', 'https:'].includes(url.protocol) &&
      ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  } catch { return false; }
}

export function sameGame(request, env) {
  return localOrigin(env?.GAME_ORIGIN) && new URL(request.url).origin === env.GAME_ORIGIN &&
    request.headers.get('origin') === env.GAME_ORIGIN;
}

// Reuse the game's host-only cookie and its normal profile check. Never
// forward a client Authorization header, a uid or a social-ticket request.
export async function verifiedAccountUid(request, env) {
  try {
    if (!sameGame(request, env) || !env.GAME_ACCOUNTS) return null;
    const profile = new Request(env.GAME_ORIGIN + '/account/profile', {
      method: 'POST', body: '{}', headers: {
        'Content-Type': 'application/json', Origin: env.GAME_ORIGIN,
        Cookie: request.headers.get('cookie') || '',
      },
    });
    const result = await accountProxy(profile, 'profile', env.ACCOUNT_ORIGIN || 'https://accounts.internal', env.GAME_ACCOUNTS);
    if (!result.ok) return null;
    const { uid } = await result.json();
    return isAccountUid(uid) ? uid : null;
  } catch { return null; }
}
