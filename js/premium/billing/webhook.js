import { isAccountUid } from './entitlement.js';
import { isCustomer, requireValid } from './stripe.js';

const encoder = new TextEncoder();
const events = new Set([
  'checkout.session.completed', 'checkout.session.expired', 'checkout.session.async_payment_succeeded',
  'checkout.session.async_payment_failed', 'customer.subscription.created', 'customer.subscription.updated',
  'customer.subscription.deleted', 'customer.subscription.paused', 'customer.subscription.resumed',
  'invoice.paid', 'invoice.payment_failed', 'invoice.payment_action_required', 'invoice.voided',
]);

// Preserve the exact request bytes, including whitespace and Unicode. Stripe
// can send multiple v1 signatures during endpoint secret rotation.
export async function verifiedEvent(raw, header, secret) {
  if (!header || header.length > 4096) return null;
  const parts = header.split(',').map(part => part.trim());
  const stamps = parts.filter(p => /^t=\d+$/.test(p));
  const signatures = parts.filter(p => /^v1=[a-f0-9]{64}$/.test(p));
  if (stamps.length !== 1 || !signatures.length) return null;
  const timestamp = stamps[0].slice(2);
  if (Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) > 300) return null;
  const prefix = encoder.encode(timestamp + '.');
  const message = new Uint8Array(prefix.length + raw.length);
  message.set(prefix);
  message.set(raw, prefix.length);
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  for (const part of signatures) {
    const bytes = Uint8Array.from(part.slice(3).match(/../g), hex => parseInt(hex, 16));
    if (!await crypto.subtle.verify('HMAC', key, bytes, message)) continue;
    try {
      const evt = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
      return evt?.object === 'event' && evt.livemode === false && !evt.account &&
        /^evt_[a-zA-Z0-9]+$/.test(evt.id) && typeof evt.type === 'string' ? evt : null;
    } catch { return null; }
  }
  return null;
}

export async function reconcileEvent(env, api, event) {
  if (!events.has(event.type)) return;
  const customer = event.data?.object?.customer;
  if (!isCustomer(customer)) return;
  // Invoice metadata need not match subscription metadata. Resolve the
  // customer independently and require the account's stored binding too.
  const owner = await api.call('customers/' + customer);
  requireValid(owner.object === 'customer' && owner.id === customer);
  const uid = owner.metadata?.atc_uid;
  if (!isAccountUid(uid)) return;
  await env.PREMIUM_ACCOUNTS.getByName(uid).reconcile(uid, customer, event.id);
}
