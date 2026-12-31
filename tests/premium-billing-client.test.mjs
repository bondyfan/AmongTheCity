import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  PRICES, hasPremium, premiumStatus, onPremiumChange, bindPremiumAccount, bindProfilePremium,
  refreshPremium, startCheckout, openBillingPortal, adminPremiumEnabled, setAdminPremium,
} from '../js/premium/access.js';
import { request, account, restoreAccount } from '../js/account.js';
import { fixture, uid, other, subscription } from './premium-billing-fixture.mjs';

const active = (id = uid) => ({ uid: id, mode: 'test', active: true, serverTime: Date.now(),
  plan: 'monthly', expiresAt: Date.now() + 120000 });
const free = { uid, mode: 'test', active: false, checkoutAvailable: true };
afterEach(() => {
  void bindPremiumAccount(null);
  delete globalThis.window;
});

test('the verified game profile binds Premium, logout revokes, legacy and guest profiles stay free', async t => {
  assert.deepEqual(PRICES, { monthly: 99 });
  const sim = fixture();
  sim.rows.set(uid, { uid, customer: 'cus_testLocal', events: [] });
  sim.subscriptions = [subscription()];
  let legacy = true, statusCount = 0;
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    if (path === '/account/logout') return Response.json({});
    if (legacy) return Response.json({ uid, devModeMs: 0, premium: true });
    if (path === '/account/premium/status') statusCount++;
    const response = await sim.request(path, JSON.parse(options.body));
    const data = await response.json();
    delete data.devModeMs;
    return Response.json(data, { status: response.status });
  });
  t.after(async () => { if (account()) await request('logout'); });
  await request('profile');
  assert.equal(hasPremium(), false);
  assert.equal(statusCount, 0);
  legacy = false;
  await request('profile');
  await refreshPremium();
  assert.equal(hasPremium(), true);
  assert.equal(statusCount, 1);
  const leaving = request('logout');
  assert.equal(hasPremium(), false);
  await leaving;
  assert.equal(account(), null);
  assert.equal(await openBillingPortal(), false);
});

test('only a fresh verified owner profile grants complimentary Premium, without a billing request', async t => {
  const calls = [];
  let ms = 0;
  const owner = {uid,devModeMs:3600000};
  t.mock.method(globalThis,'fetch',async path=>{
    calls.push(path);
    if (path === '/account/login') return Response.json(owner);
    if (path === '/account/profile') return Response.json({uid,devModeMs:ms});
    return Response.json({});
  });
  t.after(()=>request('logout'));
  await bindProfilePremium(owner);
  assert.equal(hasPremium(),false);
  await request('login');
  assert.equal(hasPremium(),false);
  for (ms of [-1,0,'1000',42.5,12*3600000+1]) {
    await request('profile');
    assert.equal(hasPremium(),false);
  }
  ms=3600000;
  await request('profile');
  assert.equal(hasPremium(),true);
  const state=premiumStatus();
  assert.equal(state.plan,'admin');
  assert.equal(await startCheckout('monthly'),false);
  assert.equal(await openBillingPortal(),false);
  assert.equal((await refreshPremium()).active,true);
  assert.ok(calls.every(path=>!path.includes('premium')));
  const cached=account();
  t.mock.method(Date,'now',()=>state.expiresAt+1);
  assert.equal(hasPremium(),false);
  await bindProfilePremium(cached);
  assert.equal(hasPremium(),false);
});

test('only a verified admin can switch, without extending access or affecting other profiles', async t => {
  const owner = {uid,devModeMs:3600000};
  let profile = owner;
  t.mock.method(globalThis,'fetch',async path=>{
    assert.ok(['/account/profile','/account/logout'].includes(path));
    return Response.json(path==='/account/profile' ? profile : {});
  });
  t.after(()=>request('logout'));
  const changes = [];
  t.after(onPremiumChange(next=>changes.push(next.active)));
  assert.equal(adminPremiumEnabled(uid),null);
  assert.equal(setAdminPremium(uid,true),false);
  await request('profile');
  const expiresAt = premiumStatus().expiresAt;
  assert.equal(adminPremiumEnabled(uid),true);
  assert.equal(setAdminPremium(other,false),false);
  assert.equal(setAdminPremium(uid,false),true);
  assert.deepEqual(premiumStatus(),{active:false,ready:true,checkoutAvailable:false,plan:null,expiresAt:null});
  assert.equal(await startCheckout('monthly'),false);
  assert.equal(await openBillingPortal(),false);
  assert.equal(setAdminPremium(uid,true),true);
  assert.equal(premiumStatus().expiresAt,expiresAt);
  assert.equal(setAdminPremium(uid,false),true);
  await request('profile');
  assert.equal(adminPremiumEnabled(uid),false);
  assert.deepEqual(changes.slice(-4),[true,false,true,false]);
  profile = {uid:other};
  await request('profile');
  assert.equal(adminPremiumEnabled(uid),null);
  assert.equal(setAdminPremium(uid,true),false);
  assert.equal(setAdminPremium(other,true),false);
  assert.equal(hasPremium(),false);
  profile=owner;
  await request('profile');
  assert.equal(setAdminPremium(uid,false),true);
  t.mock.method(Date,'now',()=>expiresAt+60000);
  assert.equal(setAdminPremium(uid,true),false);
  assert.equal(adminPremiumEnabled(uid),null);
  assert.equal(hasPremium(),false);
});

test('late status and checkout responses cannot follow a changed account, even after switching back', async t => {
  const events = [], visits = [], waiting = [];
  globalThis.window = { location: { assign: url => visits.push(url) } };
  const cancel = onPremiumChange(next => events.push(next.active));
  t.mock.method(globalThis, 'fetch', () => new Promise(resolve => waiting.push(value => resolve(Response.json(value)))));
  const old = bindPremiumAccount(uid, true);
  const replacement = bindPremiumAccount(other, true);
  waiting[1]({ ...free, uid: other });
  await replacement;
  const again = bindPremiumAccount(uid, true);
  waiting[0](active());
  waiting[2](free);
  await Promise.all([old, again]);
  assert.equal(hasPremium(), false);
  const checkout = startCheckout('monthly');
  assert.equal(await startCheckout('yearly'), false);
  await bindPremiumAccount(null);
  waiting[3]({ uid, mode: 'test', url: 'https://checkout.stripe.com/c/pay/cs_test' });
  assert.equal(await checkout, false);
  assert.deepEqual(visits, []);
  assert.ok(!events.includes(true));
  cancel();
});

test('a failed account switch needs a fresh verification, profile outage suspends rights until recovery', async t => {
  let outage = false, checks = 0;
  t.mock.method(globalThis, 'fetch', async path => {
    if (path === '/account/login') return Response.json({}, { status: 403 });
    if (path === '/account/logout') return Response.json({});
    if (path === '/account/profile') {
      if (outage) throw Error('offline');
      return Response.json({ uid, premiumBilling: 'test' });
    }
    checks++;
    return Response.json(active());
  });
  t.after(() => request('logout'));
  await restoreAccount();
  await refreshPremium();
  assert.equal(hasPremium(), true);
  const attempt = request('login');
  assert.equal(hasPremium(), false);
  await assert.rejects(attempt, { status: 403 });
  await refreshPremium();
  assert.equal(hasPremium(), true);
  assert.equal(checks, 2);
  outage = true;
  await restoreAccount();
  assert.equal(hasPremium(), false);
  assert.equal(premiumStatus().ready, false);
  outage = false;
  await restoreAccount();
  await refreshPremium();
  assert.equal(hasPremium(), true);
});

test('no URL or mutable state grant, errors revoke access and the deadline works before timers fire', async t => {
  const now = Date.now(), events = [];
  let response = active();
  const off = onPremiumChange(state => events.push(state.active));
  t.mock.method(globalThis, 'fetch', async () => Response.json(response));
  globalThis.window = { location: { search: '?premium=1&devmode' } };
  assert.equal(hasPremium(), false);
  await bindPremiumAccount(uid, true);
  assert.equal(hasPremium(), true);
  assert.ok(Object.isFrozen(premiumStatus()));
  response = { ...active(), uid: other };
  await refreshPremium();
  assert.equal(hasPremium(), false);
  assert.equal(premiumStatus().ready, false);
  for (const patch of [{ mode: 'live' }, { plan: 'unknown' }, { plan: 'yearly' }, { expiresAt: now - 1 }, { active: 1 }]) {
    response = { ...active(), ...patch };
    await refreshPremium();
    assert.equal(hasPremium(), false);
  }
  response = active();
  await refreshPremium();
  assert.equal(hasPremium(), true);
  off();
  assert.deepEqual(events.filter(Boolean), [true, true]);
  t.mock.method(Date, 'now', () => now + 240000);
  assert.equal(hasPremium(), false);
  await refreshPremium();
  assert.equal(events.at(-1), true);
});

test('only allowlisted plans, authenticated test redirects and recovery portal', async t => {
  const visits = [], calls = [];
  globalThis.window = { location: { assign: url => visits.push(url) } };
  let target = 'https://checkout.stripe.com.evil.invalid/session', status = free;
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    assert.equal(options.credentials, 'same-origin');
    assert.equal(options.redirect, 'error');
    calls.push(JSON.parse(options.body));
    return Response.json(path.endsWith('/status') ? status : { uid, mode: 'test', url: target });
  });
  await bindPremiumAccount(uid, true);
  assert.equal(await startCheckout('toString'), false);
  assert.equal(await startCheckout('yearly'), false);
  assert.equal(calls.length, 1);
  assert.equal(await startCheckout('monthly'), false);
  target = 'https://checkout.stripe.com/c/pay/cs_test';
  assert.equal(await startCheckout('monthly'), true);
  assert.deepEqual(calls.at(-1), { uid, plan: 'monthly' });
  status = { ...free, checkoutAvailable: false, portalAvailable: true };
  await refreshPremium();
  assert.equal(premiumStatus().portalAvailable, true);
  assert.equal(await startCheckout('monthly'), false);
  target = 'https://billing.stripe.com/p/session';
  assert.equal(await openBillingPortal(), true);
  assert.equal(visits.length, 2);
  assert.equal(visits[1], target);
});

test('closing the pricing panel before Stripe replies suppresses checkout and portal redirects', async t => {
  const visits = [];
  globalThis.window = { location: { assign: url => visits.push(url) } };
  let reply, status = free;
  t.mock.method(globalThis, 'fetch', async path => path.endsWith('status')
    ? Response.json(status) : new Promise(resolve => { reply = resolve; }));
  for (const portal of [false, true]) {
    const controller = new AbortController();
    if (portal) status = active();
    await bindPremiumAccount(uid, true);
    const attempt = portal ? openBillingPortal(controller.signal) : startCheckout('monthly', controller.signal);
    controller.abort();
    const host = portal ? 'billing' : 'checkout';
    reply(Response.json({ uid, mode: 'test', url: 'https://' + host + '.stripe.com/test' }));
    assert.equal(await attempt, false);
  }
  assert.deepEqual(visits, []);
});
