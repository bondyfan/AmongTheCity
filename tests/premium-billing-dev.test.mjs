import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { premiumBillingDev } from '../js/premium/billing/vite.js';
import { verifiedPremium } from '../js/premium/billing/entitlement.js';
import { fixture, uid, origin, subscription } from './premium-billing-fixture.mjs';

test('local middleware is opt-in and shares the persisted account with room and challenge checks', async t => {
  const home = mkdtempSync(join(tmpdir(), 'atc-billing-test-'));
  const sim = fixture();
  const accounts = 'http://127.0.0.1:8787';
  const env = { ...sim.vars, ATC_PREMIUM_ORIGIN: origin, ATC_PREMIUM_ACCOUNTS: accounts, HOME: home };
  const old = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    rmSync(home, { recursive: true, force: true });
  });
  let handle;
  const server = {
    middlewares: { use: fn => { handle = fn; } },
    ssrLoadModule(path) { return import('..' + path); },
  };
  delete process.env.ATC_PREMIUM_ORIGIN;
  premiumBillingDev.configureServer(server);
  assert.equal(handle, undefined);
  assert.equal(premiumBillingDev.load('/server-config.js'), undefined);
  Object.assign(process.env, env);
  assert.equal(homedir(), home);
  premiumBillingDev.configureServer(server);
  assert.match(premiumBillingDev.load('/server-config.js'), /127\.0\.0\.1:8787/);
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const req = new Request(input, options);
    if (new URL(req.url).origin === accounts) return sim.account(req);
    return sim.stripe(req);
  });
  sim.run = async req => {
    const url = new URL(req.url);
    const input = Object.assign(Readable.from([Buffer.from(await req.arrayBuffer())]), {
      socket: {}, method: req.method, url: url.pathname, headers: { host: url.host, ...Object.fromEntries(req.headers) },
    });
    let meta, result;
    await handle(input, {
      writeHead(status, headers) { meta = { status, headers }; return this; },
      end(text) { result = new Response(text, meta); },
    }, () => assert.fail('Unexpected fallthrough'));
    return result;
  };
  assert.equal((await (await sim.request('/account/profile', {})).json()).premiumBilling, 'test');
  assert.equal((await sim.request('checkout', { uid, plan: 'yearly' })).status, 400);
  const checkout = await sim.request('checkout', { uid, plan: 'monthly' });
  assert.equal(checkout.status, 200);
  sim.subscriptions = [subscription()];
  assert.equal((await sim.webhook()).status, 200);
  const local = (await import('../js/premium/billing/dev.js')).premiumDevEnv();
  assert.equal(await verifiedPremium(local, uid), true);
  const raw = readFileSync(join(home, '.local/state/among-the-city/stripe-test', uid + '.json'), 'utf8');
  assert.equal(JSON.parse(raw).status.plan, 'monthly');
  assert.doesNotMatch(raw, /sk_test_|whsec_|https:|__Secure-atc/);
  const restart = (await import('../js/premium/billing/dev.js?restart')).premiumDevEnv();
  assert.equal(await verifiedPremium(restart, uid), true);
  sim.subscriptions = [];
  assert.equal(await verifiedPremium(restart, uid), false);
});
