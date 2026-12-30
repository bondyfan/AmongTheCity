import { createHmac, randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import { BillingLedger } from '../js/premium/billing/ledger.js';
import { handleBilling } from '../js/premium/billing/handler.js';
import { stripeApi } from '../js/premium/billing/stripe.js';

export const uid = 'p' + 'a'.repeat(32), other = 'p' + 'b'.repeat(32);
const key = 'f'.repeat(64) + '.' + 'c'.repeat(32);
export const origin = 'http://localhost:5180';
export const customer = 'cus_testLocal';

export function offer(plan) {
  const monthly = plan === 'monthly';
  const unit_amount = monthly ? 9900 : 89900;
  return {
    id: 'price_' + plan, object: 'price', active: true, livemode: false, currency: 'czk',
    type: 'recurring', billing_scheme: 'per_unit', unit_amount, unit_amount_decimal: String(unit_amount),
    recurring: { interval: monthly ? 'month' : 'year', interval_count: 1, usage_type: 'licensed' },
  };
}

export function subscription(plan = 'monthly') {
  const now = Math.floor(Date.now() / 1000), price = offer(plan);
  const start = now - 60, end = now + (plan === 'monthly' ? 30 : 365) * 86400;
  return {
    object: 'subscription', id: 'sub_active', customer, status: 'active', livemode: false,
    metadata: { atc_uid: uid, atc_plan: plan }, cancel_at_period_end: false,
    items: { has_more: false, data: [{ quantity: 1, price, current_period_start: start, current_period_end: end }] },
    latest_invoice: { object: 'invoice', customer, status: 'paid', livemode: false, currency: 'czk',
      amount_paid: price.unit_amount, lines: { data: [{ period: { start, end } }] } },
  };
}

export function fixture() {
  const vars = {
    GAME_ORIGIN: origin, STRIPE_PRICE_MONTHLY: 'price_monthly',
    STRIPE_PORTAL_CONFIGURATION: 'bpc_testConfig',
    STRIPE_SECRET_KEY: 'sk_test_' + randomBytes(16).toString('hex'),
    STRIPE_WEBHOOK_SECRET: 'whsec_' + randomBytes(16).toString('hex'),
  };
  const rows = new Map(), actors = new Map(), sessions = new Map(), attempts = new Map(), calls = [];
  const sim = { vars, rows, actors, sessions, calls, subscriptions: [], user: uid, owner: uid };
  sim.account = async req => {
    assert.equal(new URL(req.url).pathname, '/account/profile');
    if (!sim.user || req.headers.get('authorization') !== 'Bearer ' + key) return Response.json({}, { status: 401 });
    return Response.json({ uid: sim.user, saves: {}, devModeMs: 2000 });
  };
  sim.stripe = async req => {
    const url = new URL(req.url), path = url.pathname.slice(4);
    assert.equal(url.origin, 'https://api.stripe.com');
    assert.equal(req.headers.get('stripe-version'), '2025-03-31.basil');
    assert.equal(req.headers.get('authorization'), 'Bearer ' + vars.STRIPE_SECRET_KEY);
    const data = Object.fromEntries(new URLSearchParams(await req.text()));
    const idem = req.headers.get('idempotency-key');
    if (req.method === 'POST') assert.ok(idem);
    calls.push({ path, data, idem });
    const reply = object => Response.json({ livemode: false, ...object });
    if (path === 'prices/price_monthly') return reply(sim.price || offer('monthly'));
    if (path === 'prices/price_replacement') return reply({ ...offer('monthly'), id:'price_replacement' });
    if (path === 'customers' || path === 'customers/' + customer)
      return reply({ id: customer, object: 'customer', metadata: { atc_uid: sim.owner } });
    if (path === 'subscriptions') {
      assert.equal(url.searchParams.get('customer'), customer);
      assert.equal(url.searchParams.get('expand[]'), 'data.latest_invoice');
      if (sim.fail) return Response.json({}, { status: 502 });
      return Response.json({ object: 'list', has_more: false, data: sim.subscriptions });
    }
    if (path === 'checkout/sessions') {
      if (!attempts.has(idem)) {
        const id = 'cs_test_' + (sessions.size + 1);
        attempts.set(idem, id);
        sessions.set(id, { id, customer, client_reference_id: uid, mode: 'subscription', status: 'open',
          url: 'https://checkout.stripe.com/c/pay/' + id });
      }
      if (sim.interrupt) { sim.interrupt = false; throw Error('lost response'); }
      return reply(sessions.get(attempts.get(idem)));
    }
    if (path.startsWith('checkout/sessions/')) {
      const session = sessions.get(path.split('/')[2]);
      if (path.endsWith('/expire')) session.status = 'expired';
      return reply(session);
    }
    if (path.startsWith('billing_portal/configurations/')) return reply({
      active: true, id: vars.STRIPE_PORTAL_CONFIGURATION,
      features: { subscription_update: { enabled: !!sim.planChanges },
        subscription_cancel: { enabled: true, mode: 'at_period_end' } },
    });
    if (path === 'billing_portal/sessions') return reply({ customer, url: 'https://billing.stripe.com/p/session/test' });
    throw Error('Unexpected Stripe call ' + path);
  };
  const send = (url, opts) => sim.stripe(new Request(url, opts));
  const env = sim.env = { ...vars, GAME_ACCOUNTS: { fetch: sim.account }, PREMIUM_ACCOUNTS: {
    getByName(id) {
      if (!actors.has(id)) actors.set(id, new BillingLedger(stripeApi(env, send), {
        get: () => structuredClone(rows.get(id)), put: (_, row) => rows.set(id, structuredClone(row)),
      }));
      return actors.get(id);
    },
  } };
  sim.run = req => handleBilling(req, env, send);
  sim.request = (route, data = { uid }, headers = {}) => sim.run(new Request(origin +
    (route.startsWith('/') ? route : '/account/premium/' + route), { method: 'POST',
      headers: { origin, cookie: '__Secure-atc=' + key, 'content-type': 'application/json', ...headers },
      body: JSON.stringify(data) }));
  sim.webhook = ({ type = 'invoice.paid', id = 'evt_test1', live = false, change = false,
    created = 1, offset = 0, signature, target = customer } = {}) => {
    const body = JSON.stringify({ object: 'event', type, created, id, livemode: live,
      data: { object: { customer: target, note: 'měsíční', status: 'active' } } }, null, 2);
    const stamp = Math.floor(Date.now() / 1000) + offset;
    const mac = createHmac('sha256', vars.STRIPE_WEBHOOK_SECRET).update(stamp + '.' + body).digest('hex');
    return sim.run(new Request(origin + '/stripe/webhook', { method: 'POST',
      body: body + (change ? ' ' : ''), headers: {
        'stripe-signature': signature ?? 't=' + stamp + ',v1=' + '0'.repeat(64) + ',v1=' + mac,
      } }));
  };
  return sim;
}
