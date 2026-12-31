// Server imports only. uid must come from the authenticated profile or the
// redeemed multiplayer ticket, never from a socket message or request body.
export const isAccountUid = uid => typeof uid === 'string' && /^p[a-f0-9]{32}$/.test(uid);

export async function verifiedPremium(env, uid) {
  return (await verifiedPremiumUntil(env, uid)) > 0;
}

export async function verifiedPremiumUntil(env, uid) {
  if (!isAccountUid(uid) || !env?.PREMIUM_ACCOUNTS) return 0;
  try {
    const status = await env.PREMIUM_ACCOUNTS.getByName(uid).status(uid);
    if (status?.uid !== uid || status.mode !== 'test' || status.active !== true || status.plan !== 'monthly') return 0;
    return Number.isSafeInteger(status.expiresAt) && status.expiresAt > Date.now() ? status.expiresAt : 0;
  } catch {
    return 0;
  }
}
