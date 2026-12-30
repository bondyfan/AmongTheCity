import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fixture, uid, subscription } from './premium-billing-fixture.mjs';

// Optional integration harness. Both upstream services are isolated fixtures.
// No bundling, CLI authentication, Stripe account or internet required.
test('local workerd, Web Crypto, SQLite-backed PremiumAccount RPC and the game account proxy',
  { skip: !process.env.ATC_MINIFLARE && 'set ATC_MINIFLARE to a local miniflare package directory' }, async t => {
    const { Miniflare, convertV4MiniflareOptions, Response: MFResponse } =
      createRequire(import.meta.url)(process.env.ATC_MINIFLARE);
    const sim = fixture();
    const bridge = handler => async request => {
      const result = await handler(request);
      return new MFResponse(await result.text(), { status: result.status, headers: result.headers });
    };
    const files = ['worker', 'ledger', 'handler', 'auth', 'stripe', 'webhook', 'entitlement']
      .map(name => 'js/premium/billing/' + name + '.js');
    files.push('server-city/account-proxy.js');
    const options = {
      modulesRoot: process.cwd(), modules: files.map(file => ({ type: 'ESModule', path: resolve(file) })),
      compatibilityDate: '2026-11-01', cf: false, host: '127.0.0.1',
      bindings: sim.vars, durableObjects: { PREMIUM_ACCOUNTS: { className: 'PremiumAccount', useSQLite: true } },
      serviceBindings: { GAME_ACCOUNTS: bridge(sim.account) }, outboundService: bridge(sim.stripe),
    };
    const mf = new Miniflare(convertV4MiniflareOptions ? convertV4MiniflareOptions(options) : options);
    t.after(() => mf.dispose());
    sim.run = async req => mf.dispatchFetch(req.url, {
      method: 'POST', headers: Object.fromEntries(req.headers), body: await req.arrayBuffer(),
    });
    const profile = await sim.request('/account/profile', {});
    assert.equal(profile.status, 200);
    assert.equal((await profile.json()).premiumBilling, 'test');
    assert.equal((await sim.request('checkout', { uid, plan: 'yearly' })).status, 400);
    assert.equal(sim.calls.length, 0);
    const checkout = await sim.request('checkout', { uid, plan: 'monthly' });
    assert.equal(checkout.status, 200);
    assert.equal(sim.sessions.size, 1);
    sim.subscriptions = [subscription()];
    assert.equal((await sim.webhook({ change: true })).status, 400);
    assert.equal((await sim.webhook()).status, 200);
    const count = () => sim.calls.filter(c => c.path === 'subscriptions').length;
    const before = count();
    assert.equal((await sim.webhook()).status, 200);
    assert.equal(count(), before);
    assert.equal((await (await sim.request('status')).json()).active, true);
    assert.equal((await sim.request('portal')).status, 200);
    sim.subscriptions = [];
    assert.equal((await (await sim.request('status')).json()).active, false);
  });
