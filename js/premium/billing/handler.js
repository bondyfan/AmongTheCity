import { accountProxy } from '../../../server-city/account-proxy.js';
import { localOrigin, sameGame, verifiedAccountUid } from './auth.js';
import { configuration, isPlan, stripeApi } from './stripe.js';
import { reconcileEvent, verifiedEvent } from './webhook.js';

const reply = (status, data = {}) => Response.json(data, {
  status, headers: { 'cache-control': 'private, no-store' },
});
const account = /^\/account\/(login|profile|save|character|logout|join|delete|desktop|feedback)$/;
const premium = /^\/account\/premium\/(status|checkout|portal)$/;

async function read(request, limit) {
  if (!request.body || Number(request.headers.get('content-length')) > limit) return null;
  const reader = request.body.getReader(), chunks = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > limit) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

async function gameAccount(request, action, env) {
  if (!env.GAME_ACCOUNTS) return reply(503);
  const response = await accountProxy(request, action, env.ACCOUNT_ORIGIN || 'https://accounts.internal', env.GAME_ACCOUNTS);
  if (!response.ok || action !== 'profile' || !env.PREMIUM_ACCOUNTS) return response;
  try { configuration(env); } catch { return response; }
  const data = await response.json();
  if (data.uid) data.premiumBilling = 'test';
  return Response.json(data, { headers: response.headers });
}

export async function handleBilling(request, env, send = fetch) {
  try {
    const url = new URL(request.url);
    if (!localOrigin(env.GAME_ORIGIN) || url.origin !== env.GAME_ORIGIN || url.search) return reply(404);
    if (request.method !== 'POST') return reply(405);
    if (url.pathname === '/stripe/webhook') {
      const api = stripeApi(env, send);
      const raw = await read(request, 512 * 1024);
      if (!raw) return reply(413);
      const event = await verifiedEvent(raw, request.headers.get('stripe-signature'), env.STRIPE_WEBHOOK_SECRET);
      if (!event) return reply(400);
      await reconcileEvent(env, api, event);
      return reply(200);
    }

    if (!sameGame(request, env) || request.headers.get('content-type') !== 'application/json') return reply(403);
    const action = url.pathname.match(account)?.[1];
    if (action) return await gameAccount(request, action, env);
    const route = url.pathname.match(premium)?.[1];
    if (!route) return reply(404);
    configuration(env);
    const bytes = await read(request, 1024);
    if (!bytes) return reply(413);
    let input;
    try { input = JSON.parse(new TextDecoder().decode(bytes)); } catch { return reply(400); }
    if (!input || typeof input.uid !== 'string' ||
        Object.keys(input).length !== (route === 'checkout' ? 2 : 1) ||
        (route === 'checkout' && !isPlan(input.plan))) return reply(400);
    const uid = await verifiedAccountUid(request, env);
    if (!uid) return reply(401);
    if (input.uid !== uid) return reply(409);
    const ledger = env.PREMIUM_ACCOUNTS.getByName(uid);
    if (route === 'status') return reply(200, await ledger.status(uid));
    const redirect = route === 'checkout' ? await ledger.checkout(uid, input.plan) : await ledger.portal(uid);
    return redirect ? reply(200, { uid, mode: 'test', url: redirect }) : reply(409);
  } catch {
    // Stripe retries webhook failures. Do not reflect raw API errors or links.
    return reply(503);
  }
}
