// Server imports only. uid must come from the authenticated profile or the
// redeemed multiplayer ticket, never from a socket message or request body.
export const isAccountUid = uid => typeof uid === 'string' && /^p[a-f0-9]{32}$/.test(uid);

export async function verifiedPremium(env, uid) {
  if (!isAccountUid(uid)) return false;
  try {
    const status = await env.PREMIUM_ACCOUNTS.getByName(uid).status(uid);
    return status?.uid === uid && status.mode === 'test' && status.active === true &&
      status.plan === 'monthly' &&
      Number.isSafeInteger(status.expiresAt) && status.expiresAt > Date.now();
  } catch {
    return false;
  }
}
