import { register } from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';
register(new URL('./three-alias.mjs', import.meta.url));

const { useSaves } = await import('../js/account-saves.js');
const { worldPreferences } = await import('../js/settings-world-state.js');
const { storedSolo, WORLD_DEFAULTS } = await import('../js/worldsettings.js');
const { bindPremiumAccount, invalidatePremiumAccount, hasPremium } = await import('../js/premium/access.js');
const { applyRoomRules } = await import('../js/premium/rooms/environment.js');
const { setAccountDevMode } = await import('../js/devaccess.js');
const key = 'atc-settings';
const legacy = { weather:'rain', season:'spring', policeOff:true, traffic:0, police:1.3, peds:12 };
const defaults = { weather:'auto', season:'auto', policeOff:false, traffic:120, police:.7, peds:60 };

function fixture(t) {
  const values = new Map(), S = {};
  let shared = false;
  const before = globalThis.fetch;
  globalThis.localStorage = { getItem:k => values.get(k) ?? null, setItem:(k,v) => values.set(k,v) };
  globalThis.fetch = async (_, { body }) => ({ ok:true, json:async () => ({
    ...JSON.parse(body), mode:'test', active:true, serverTime:Date.now(),
    plan:'monthly', expiresAt:Date.now()+3600000,
  }) });
  t.after(() => {
    applyRoomRules(null);
    setAccountDevMode(0);
    invalidatePremiumAccount();
    useSaves(null);
    globalThis.fetch = before;
    delete globalThis.localStorage;
  });
  const world = worldPreferences(S, key, legacy, () => shared);
  return { values, S, world, async login(uid) {
    useSaves({ uid });
    await bindPremiumAccount(uid, true);
    assert.ok(hasPremium());
    world.reconcile();
  }, share() { shared = true; world.reconcile(); } };
}

test('solo settings are typed, bounded and contain no Dev or account data', () => {
  assert.deepEqual(WORLD_DEFAULTS, defaults);
  assert.deepEqual(storedSolo({ weather:'snow', season:'spring', traffic:280, policeOff:true, peds:0, police:0 }),
    { season:'winter', weather:'snow', traffic:240, policeOff:true });
  for (const raw of [null, 'clear', { weather:'storm', season:'july', traffic:'0', policeOff:1, active:true }])
    assert.deepEqual(storedSolo(raw), { season:'auto', weather:'auto', traffic:120, policeOff:false });
});

test('late login, different owners, logout and return do not leak a previous choice', async t => {
  const { world, S, values, login } = fixture(t);
  assert.deepEqual(S, defaults);
  assert.equal(world.pick('weather', 'snow'), false);
  await login('one');
  assert.deepEqual(S, { ...defaults, weather:'rain', season:'spring' });
  for (const [k,v] of [['peds',0],['police',0],['weather','storm'],['traffic',999],['policeOff','true'],['auto']])
    assert.equal(world.pick(k,v),false);
  assert.ok(world.pick('weather', 'snow'));
  assert.equal(S.season, 'winter');
  assert.ok(world.pick('season', 'summer'));
  assert.equal(S.weather, 'auto');
  assert.ok(world.pick('traffic', 240));
  assert.ok(world.pick('policeOff', true));
  const mine = { ...S };
  assert.deepEqual(JSON.parse(values.get('one:atc-settings-world')),
    { season:'summer', weather:'auto', traffic:240, policeOff:true });
  await login('two');
  assert.deepEqual(S, { ...defaults, weather:'rain', season:'spring' });
  assert.ok(world.pick('season', 'autumn'));
  invalidatePremiumAccount();
  world.reconcile();
  assert.deepEqual(S, defaults);
  assert.equal(world.pick('policeOff', true), false);
  await login('one');
  assert.deepEqual(S, mine);
  const reloaded = {};
  worldPreferences(reloaded, key, world.store(), () => false);
  assert.deepEqual(reloaded, mine);
});

test('Dev counts and previews stay separate from Premium after every change of rights', async t => {
  const { world, S, login } = fixture(t);
  await login('one');
  world.pick('weather', 'clear');
  world.pick('traffic', 240);
  world.pick('policeOff', true);
  setAccountDevMode(60000);
  world.reconcile();
  assert.deepEqual(S, { ...legacy, traffic:240, weather:'clear' });
  assert.ok(world.pick('peds', 34, true));
  assert.ok(world.pick('traffic', 60, true));
  assert.ok(world.pick('weather', 'snow', true));
  assert.deepEqual(S, { ...legacy, weather:'snow', season:'winter', peds:34, traffic:60 });
  assert.deepEqual(world.store(), { weather:'rain', season:'spring', police:1.3, peds:34, traffic:60 });
  setAccountDevMode(0);
  world.reconcile();
  assert.deepEqual(S, { ...defaults, weather:'clear', season:'spring', traffic:240, policeOff:true });
  assert.equal(world.pick('traffic', 0, true), false);
  invalidatePremiumAccount();
  world.reconcile();
  assert.deepEqual(S, defaults);
});

test('room entry and exit, revoked access, public multiplayer and unrelated saves', async t => {
  const { world, S, login, share, values } = fixture(t);
  await login('one');
  world.pick('policeOff', true);
  world.pick('traffic', 0);
  world.pick('weather','fog');
  const before = { ...S };
  const privateRoom = { traffic:true, police:true, weather:'snow', hour:13 };
  applyRoomRules(privateRoom);
  world.reconcile();
  assert.deepEqual(S, defaults);
  assert.equal(world.pick('traffic', 60), false);
  applyRoomRules(null);
  world.reconcile();
  assert.deepEqual(S, before);
  applyRoomRules(privateRoom);
  invalidatePremiumAccount();
  world.reconcile();
  applyRoomRules(null);
  world.reconcile();
  assert.deepEqual(S, defaults);
  share();
  setAccountDevMode(60000);
  await login('one');
  assert.deepEqual(S, defaults);
  assert.equal(world.pick('traffic', 60, true), false);
  assert.equal(world.pick('policeOff', true), false);
  assert.equal(world.store().policeOff, undefined);
  assert.equal(JSON.parse(values.get('one:atc-settings-world')).policeOff, true);
  assert.deepEqual(S, defaults);
});
