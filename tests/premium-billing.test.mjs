import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verifiedPremium } from '../js/premium/billing/entitlement.js';
import { configuration } from '../js/premium/billing/stripe.js';
import { fixture, uid, other, origin, customer, subscription, offer } from './premium-billing-fixture.mjs';

const status = async (sim, id = uid) => {
  const response = await sim.request('status', { uid: id });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /no-store/);
  return response.json();
};
const checkout = (sim, plan = 'monthly') => sim.request('checkout', { uid, plan });

test('profile opt-in, cookie origin, account switch, request allowlist and test-mode guards', async () => {
  const sim = fixture();
  const profile = await sim.request('/account/profile', {});
  assert.equal((await profile.json()).premiumBilling, 'test');
  assert.match(profile.headers.get('set-cookie'), /Path=\/account;.*HttpOnly; Secure; SameSite=Strict/);
  assert.equal((await status(sim)).active, false);
  assert.equal((await sim.request('status', { uid }, { origin: 'https://other.invalid' })).status, 403);
  assert.equal((await sim.request('status', { uid }, { cookie: '', authorization: 'Bearer fake' })).status, 401);
  assert.equal((await sim.request('checkout', { uid: other, plan: 'monthly' })).status, 409);
  assert.equal((await sim.request('portal')).status, 409);
  for (const data of [{ uid, plan: 'monthly', price: 1 }, { uid, plan: 'constructor' },
    { uid, plan: ['monthly'] }, { uid, plan: 'yearly' }, { uid, plan: 'price_yearly' }, { uid, plan: 'free' }])
    assert.equal((await sim.request('checkout', data)).status, 400);
  assert.equal((await sim.request('portal', { uid, customer })).status, 400);
  assert.equal((await sim.request('status', { uid: 'x'.repeat(1025) })).status, 413);
  assert.equal(sim.calls.length, 0);
  assert.throws(() => configuration({ ...sim.vars, GAME_ORIGIN: 'https://example.com' }));
  assert.throws(() => configuration({ ...sim.vars, STRIPE_PRICE_MONTHLY: undefined }));
  sim.env.STRIPE_SECRET_KEY = 'sk_live_forbidden';
  assert.equal((await checkout(sim)).status, 503);
  assert.equal((await (await sim.request('/account/profile', {})).json()).premiumBilling, undefined);
  assert.equal(sim.calls.length, 0);
});

test('wrong price, currency, interval, mode or tier cannot create a Stripe customer', async () => {
  const sim = fixture();
  for (const patch of [{ unit_amount: 1 }, { currency: 'eur' }, { livemode: true }, { active: false },
    { billing_scheme: 'tiered' }, { recurring: offer('yearly').recurring }, { id: 'price_other' }]) {
    sim.price = { ...offer('monthly'), ...patch };
    assert.equal((await checkout(sim)).status, 503);
  }
  assert.ok(sim.calls.every(item => item.path === 'prices/price_monthly'));
});

test('a checkout interrupted before its response cannot replay a retired price', async () => {
  const sim = fixture();
  sim.interrupt = true;
  assert.equal((await checkout(sim)).status, 503);
  sim.actors.clear();
  sim.env.STRIPE_PRICE_MONTHLY = 'price_replacement';
  assert.equal((await checkout(sim)).status, 503);
  assert.equal(sim.calls.filter(c => c.path === 'checkout/sessions').length, 1);
});

test('simultaneous checkout, lost response, actor restart, price replacement and trusted return URLs', async () => {
  const sim = fixture();
  sim.interrupt = true;
  assert.equal((await checkout(sim)).status, 503);
  sim.actors.clear();
  const [a, b] = await Promise.all([checkout(sim), checkout(sim)]);
  assert.equal(a.status, 200);
  assert.deepEqual(await a.json(), await b.json());
  assert.equal(sim.sessions.size, 1);
  const attempts = sim.calls.filter(c => c.path === 'checkout/sessions');
  assert.equal(attempts[0].idem, attempts[1].idem);
  assert.equal(attempts[0].data['line_items[0][price]'], 'price_monthly');
  assert.equal(attempts[0].data.success_url, origin + '/');
  assert.equal(attempts[0].data.cancel_url, origin + '/');
  assert.equal(attempts[0].data['subscription_data[metadata][atc_uid]'], uid);
  assert.equal(attempts[0].data.mode, 'subscription');
  assert.equal((await checkout(sim, 'yearly')).status, 400);
  assert.equal(sim.sessions.get('cs_test_1').status, 'open');
  sim.actors.clear();
  sim.env.STRIPE_PRICE_MONTHLY = 'price_replacement';
  assert.equal((await checkout(sim)).status, 200);
  assert.equal(sim.sessions.get('cs_test_1').status, 'expired');
  assert.equal(sim.calls.at(-1).data['line_items[0][price]'], 'price_replacement');
  assert.equal((await status(sim)).active, false);
  sim.subscriptions = [subscription()];
  sim.subscriptions[0].items.data[0].price.id = 'price_replacement';
  assert.equal((await checkout(sim)).status, 409);
  assert.equal(sim.sessions.size, 2);
  assert.equal((await status(sim)).plan, 'monthly');
  sim.planChanges = true;
  assert.equal((await sim.request('portal')).status, 503);
  sim.planChanges = false;
  assert.equal((await sim.request('portal')).status, 200);
  assert.deepEqual(sim.calls.at(-1).data, { customer, return_url: origin + '/', configuration: 'bpc_testConfig' });
});

test('signed raw bytes, duplicate event, retry on outage and late events always reconcile current data', async () => {
  const sim = fixture();
  await checkout(sim);
  sim.subscriptions = [subscription()];
  for (const opts of [{ change: true }, { signature: 'v0=bad' }, { offset: -301 }, { offset: 320 }, { live: true }])
    assert.equal((await sim.webhook(opts)).status, 400);
  assert.equal(sim.rows.get(uid).status.active, false);
  sim.fail = true;
  assert.equal((await sim.webhook()).status, 503);
  assert.deepEqual(sim.rows.get(uid).events, []);
  sim.fail = false;
  assert.equal((await sim.webhook({ created: 900 })).status, 200);
  assert.equal(sim.rows.get(uid).status.active, true);
  sim.actors.clear();
  const count = () => sim.calls.filter(c => c.path === 'subscriptions').length;
  const before = count();
  assert.equal((await sim.webhook()).status, 200);
  assert.equal(count(), before);
  sim.subscriptions = [];
  await sim.webhook({ type: 'customer.subscription.deleted', id: 'evt_end', created: 900 });
  assert.equal(sim.rows.get(uid).status.active, false);
  await sim.webhook({ id: 'evt_old', created: 1 });
  assert.equal(sim.rows.get(uid).status.active, false);
  assert.deepEqual(sim.rows.get(uid).events, ['evt_test1', 'evt_end', 'evt_old']);
  sim.owner = other;
  await sim.webhook({ id: 'evt_foreign' });
  assert.equal(sim.rows.has(other), false);
  assert.equal(sim.rows.get(uid).events.length, 3);
});

test('paid period, renewal, cancellation, expiration, failed payment, recovery and room entitlement', async () => {
  const sim = fixture();
  assert.equal(await verifiedPremium({}, uid), false);
  assert.equal(await verifiedPremium(sim.env, 'payload'), false);
  await checkout(sim);
  const sub = subscription();
  const line = sub.items.data[0], paid = sub.latest_invoice;
  sim.subscriptions = [sub];
  const initial = await status(sim);
  assert.equal(initial.active, true);
  assert.equal(initial.checkoutAvailable, false);
  assert.equal(await verifiedPremium(sim.env, uid), true);
  assert.equal(await verifiedPremium(sim.env, other), false);
  sim.user = other;
  assert.equal((await sim.request('portal')).status, 409);
  assert.equal((await status(sim, other)).active, false);
  sim.user = uid;
  line.current_period_end += 86400;
  assert.equal((await status(sim)).active, false);
  paid.lines.data[0].period.end = line.current_period_end;
  await sim.webhook({ id: 'evt_renew' });
  assert.equal(sim.rows.get(uid).status.expiresAt, initial.expiresAt + 86400000);
  sub.cancel_at_period_end = true;
  sub.cancel_at = line.current_period_end;
  const ending = await status(sim);
  assert.ok(ending.active && ending.cancelAtPeriodEnd);
  sub.cancel_at = Math.floor(Date.now() / 1000) - 1;
  assert.equal(await verifiedPremium(sim.env, uid), false);
  sub.cancel_at = null;
  sub.cancel_at_period_end = false;
  sub.status = 'past_due';
  const failed = await status(sim);
  assert.ok(!failed.active && !failed.checkoutAvailable && failed.portalAvailable);
  sub.status = 'active';
  paid.status = 'open';
  assert.equal(await verifiedPremium(sim.env, uid), false);
  paid.status = 'paid';
  assert.equal(await verifiedPremium(sim.env, uid), true);
  sim.fail = true;
  assert.equal(await verifiedPremium(sim.env, uid), false);
  sim.fail = false;
  sub.status = 'canceled';
  assert.equal((await status(sim)).checkoutAvailable, true);
  assert.equal(await verifiedPremium(sim.env, uid), false);
});

test('wrong owner, unsafe invoice or item, stale periods and duplicate subscriptions never grant access', async () => {
  const sim = fixture();
  await checkout(sim);
  for (const change of [
    sub => { sub.metadata.atc_uid = other; }, sub => { sub.customer = 'cus_else'; },
    sub => { sub.livemode = true; }, sub => { sub.pause_collection = {}; },
    sub => { sub.items.data[0].quantity = 2; }, sub => { sub.items.data[0].price = offer('yearly'); },
    sub => { sub.latest_invoice.amount_paid = 0; }, sub => { sub.latest_invoice.customer = 'cus_else'; },
    sub => { sub.latest_invoice.lines.data[0].period.end = sub.items.data[0].current_period_end = 10; },
  ]) {
    const sub = subscription();
    change(sub);
    sim.subscriptions = [sub];
    assert.equal(await verifiedPremium(sim.env, uid), false);
  }
  sim.subscriptions = [subscription('yearly')];
  assert.equal(await verifiedPremium(sim.env, uid), false);
  sim.subscriptions = [subscription(), subscription()];
  assert.equal(await verifiedPremium(sim.env, uid), false);
});
