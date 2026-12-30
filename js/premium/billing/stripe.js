// Server-only. Deliberately independent of the client display prices.
const terms = {
  monthly: { amount: 9900, interval: 'month' },
};
export const isPlan = plan => typeof plan === 'string' && Object.hasOwn(terms, plan);
export const isCustomer = id => typeof id === 'string' && /^cus_[a-zA-Z0-9]+$/.test(id);
export function requireValid(value) {
  if (!value) throw Error('Invalid test billing configuration or Stripe response');
}

export function configuration(env) {
  const origin = new URL(env.GAME_ORIGIN);
  const prices = { monthly: env.STRIPE_PRICE_MONTHLY };
  requireValid(origin.origin === env.GAME_ORIGIN && ['http:', 'https:'].includes(origin.protocol) &&
    ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname) &&
    /^sk_test_[A-Za-z0-9]+$/.test(env.STRIPE_SECRET_KEY) &&
    /^whsec_[A-Za-z0-9]+$/.test(env.STRIPE_WEBHOOK_SECRET) &&
    /^bpc_[A-Za-z0-9]+$/.test(env.STRIPE_PORTAL_CONFIGURATION) &&
    /^price_[A-Za-z0-9]+$/.test(prices.monthly));
  return { prices, home: origin.href, portal: env.STRIPE_PORTAL_CONFIGURATION };
}

export function stripeApi(env, send = fetch) {
  const config = configuration(env);
  async function call(path, body, key) {
    const headers = {
      Authorization: 'Bearer ' + env.STRIPE_SECRET_KEY,
      'Stripe-Version': '2025-03-31.basil',
    };
    if (body) headers['Idempotency-Key'] = key;
    const response = await send('https://api.stripe.com/v1/' + path, {
      // Workers support manual redirects. Reject 3xx below without following them.
      method: body ? 'POST' : 'GET', headers, redirect: 'manual',
      body: body ? new URLSearchParams(body) : undefined, signal: AbortSignal.timeout(6000),
    });
    requireValid(response.ok);
    const object = await response.json();
    requireValid(object?.object === 'list' || object?.livemode === false);
    return object;
  }
  return { ...config, call };
}

export function validatePrice(price, plan, id) {
  if (!isPlan(plan)) return false;
  const { amount, interval } = terms[plan];
  return price?.object === 'price' && price.id === id && price.livemode === false &&
    price.currency === 'czk' && price.type === 'recurring' && price.billing_scheme === 'per_unit' &&
    !price.transform_quantity && !price.custom_unit_amount && price.unit_amount === amount &&
    Number(price.unit_amount_decimal) === amount && price.recurring?.interval === interval &&
    price.recurring.interval_count === 1 && price.recurring.usage_type === 'licensed';
}

// Reconcile against current Stripe data, never against a webhook snapshot.
// Restrict this sandbox to a single item paid in full, without trials or discounts.
function entitlement(sub, uid, customer, prices, now) {
  const plan = sub?.metadata?.atc_plan;
  if (!isPlan(plan) || sub.object !== 'subscription' || sub.livemode !== false ||
      sub.customer !== customer || sub.metadata.atc_uid !== uid || sub.status !== 'active' ||
      sub.pause_collection || sub.ended_at || sub.items?.has_more !== false ||
      sub.items.data?.length !== 1) return null;
  const item = sub.items.data[0], invoice = sub.latest_invoice;
  const start = item.current_period_start, end = item.current_period_end;
  if (item.quantity !== 1 || !validatePrice(item.price, plan, prices[plan]) ||
      !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start * 1000 > now ||
      invoice?.object !== 'invoice' || invoice.livemode !== false || invoice.customer !== customer ||
      invoice.status !== 'paid' || invoice.currency !== 'czk' || invoice.amount_paid !== terms[plan].amount ||
      !invoice.lines?.data?.some(line => line.period?.start === start && line.period.end === end)) return null;
  const expiresAt = Math.min(end, sub.cancel_at ?? end) * 1000;
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= now) return null;
  return { plan, expiresAt, cancelAtPeriodEnd: !!(sub.cancel_at_period_end || sub.cancel_at) };
}

export async function subscriptionState(api, uid, customer) {
  let subscriptions = [];
  if (customer) {
    requireValid(isCustomer(customer));
    const query = new URLSearchParams({ customer, limit: 10, 'expand[]': 'data.latest_invoice' });
    const list = await api.call('subscriptions?' + query);
    requireValid(list.object === 'list' && list.has_more === false && Array.isArray(list.data));
    subscriptions = list.data.filter(sub => !['canceled', 'incomplete_expired'].includes(sub.status));
  }
  const serverTime = Date.now();
  const paid = subscriptions.length === 1 && entitlement(subscriptions[0], uid, customer, api.prices, serverTime);
  return {
    uid, mode: 'test', serverTime, active: !!paid, checkoutAvailable: !subscriptions.length,
    portalAvailable: !!customer && subscriptions.length > 0,
    plan: null, expiresAt: null, cancelAtPeriodEnd: false, ...paid,
  };
}

export function stripeRedirect(result, customer, portal = false) {
  const url = new URL(result.url);
  const origin = portal ? 'https://billing.stripe.com' : 'https://checkout.stripe.com';
  requireValid(url.origin === origin && !url.username && !url.password &&
    result.customer === customer && result.livemode === false);
  return url.href;
}
