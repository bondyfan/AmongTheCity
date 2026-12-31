import { test } from 'node:test';
import assert from 'node:assert/strict';
import { premiumHint, offerPremium } from '../js/premium/offers.js';
import { offerCopy } from '../js/premium/offers/catalog.js';
import { install } from '../js/premium/offers/install.js';
import { beginOffer } from '../js/premium/offers/session.js';
import { bindPremiumAccount, hasPremium } from '../js/premium/access.js';
import { previews } from '../js/premium/pricing/features.js';

test('all pricing previews have a passive label and a free alternative', async () => {
  for (const { id } of previews) {
    const hint = premiumHint(id);
    assert.ok(hint.includes('Premium') && hint.length < 60, id);
    assert.ok(offerCopy(id).free.length > 20, id);
    assert.equal(await offerPremium(id), undefined); // server-side import, no UI
  }
  for (const bad of [null, 'toString', '__proto__', 'billing', 'unknown', ['fleet']])
    assert.equal(premiumHint(bad), '');
  const fleet = offerCopy('fleet');
  assert.match(fleet.benefit, /10 aut/);
  assert.match(fleet.free, /protiúčet.*zvlášť/);
  assert.match(offerCopy('homes').benefit, /garsonka/);
  assert.match(offerCopy('creator').free, /8 mužů/);
  assert.match(offerCopy('creator').benefit, /4 ženské postavy/);
  assert.match(offerCopy('style').free, /dvě místa/);
  assert.match(offerCopy('rooms').free, /veřejném/);
  assert.match(offerCopy('routes').free, /pozvánku/);
  assert.match(offerCopy('travel').free, /autem/);
});

test('same feature, different actions and no reflection of user input', () => {
  for (const [feature, source, text] of [
    ['tuning', 'plate', /SPZ/], ['tuning', 'paint', /lak/],
    ['style', 'collection', /kolekce/], ['style', 'coco', /účesy/],
    ['transit', 'favorite', /Oblíbené/], ['transit', 'navigate', /Navigace/],
    ['delivery', 'plane', /letadlo/], ['delivery', 'heli', /vrtulník/],
    ['travel', 'home', /domů/], ['ventures', 'boat', /loď/],
  ]) {
    assert.match(premiumHint(feature, { source }), text);
    assert.equal(offerCopy(feature, feature + '/' + source), offerCopy(feature, source));
    assert.notEqual(offerCopy(feature), offerCopy(feature, source));
    assert.equal(offerCopy(feature, '<svg onload=alert(1)>'), offerCopy(feature));
  }
  assert.equal(offerCopy('style', 'tuning/plate'), offerCopy('style'));
});

function setup(t) {
  const state = {};
  const ctx = {
    isBusy: () => !!state.busy,
    signal: new AbortController().signal,
    vitals: { hungry: () => state.hungry, down: () => state.down },
    wanted: { stars: () => state.stars, searching: () => state.searching },
  };
  globalThis.document = { querySelector: s => s.startsWith('#atc-menu') && state.menu };
  const entry = install(ctx);
  t.after(() => {
    entry.dispose();
    delete globalThis.document;
    return bindPremiumAccount(null);
  });
  return { ctx, state, entry };
}
const begin = (feature = 'fleet', source) => beginOffer(feature, offerCopy(feature, source));

test('no offers without verified Free status, while busy or after world disposal', async t => {
  const { entry, state } = setup(t);
  assert.equal(begin(), null);
  await bindPremiumAccount(null);
  for (const gate of ['busy', 'hungry', 'down', 'stars', 'searching']) {
    state[gate] = true;
    assert.equal(begin(), null, gate);
    state[gate] = false;
  }
  document.hidden = true;
  assert.equal(begin(), null);
  document.hidden = false;
  const session = begin();
  assert.ok(session);
  state.busy = true;
  assert.equal(session.check(), false);
  assert.ok(session.signal.aborted);
  entry.dispose();
  assert.equal(begin(), null);
  assert.equal(begin('creator'), null);
  state.menu = true;
  const creator = begin('creator');
  assert.ok(creator);
  creator.finish(true);
});

test('no queue, brief cooldown by action, no stale state after a world switch', async t => {
  const { entry, ctx } = setup(t);
  await bindPremiumAccount(null);
  let now = 100;
  t.mock.method(performance, 'now', () => now);
  const a = begin('fleet', 'dealer');
  assert.ok(a);
  assert.equal(begin('homes'), null);
  a.finish(true);
  assert.equal(begin('fleet', 'showroom'), null);
  const b = begin('homes');
  assert.ok(b);
  b.finish(false);
  now += 5001;
  const c = begin('fleet');
  assert.ok(c);
  c.finish(true);
  const controller = new AbortController();
  const next = install({ ...ctx, signal: controller.signal });
  t.after(next.dispose);
  entry.dispose();
  const d = begin('fleet');
  assert.ok(d);
  controller.abort();
  assert.ok(d.signal.aborted);
  assert.equal(begin('fleet'), null);
});

test('activation closes the explanation and suppresses future offers', async t => {
  setup(t);
  await bindPremiumAccount(null);
  const session = begin();
  t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(url, '/account/premium/status');
    return Response.json({ uid: 'offer-test', mode: 'test', active: true,
      plan: 'monthly', serverTime: Date.now(), expiresAt: Date.now() + 60000 });
  });
  await bindPremiumAccount('offer-test', true);
  assert.equal(hasPremium(), true);
  assert.equal(session.signal.aborted, true);
  assert.equal(begin('fleet'), null);
});
