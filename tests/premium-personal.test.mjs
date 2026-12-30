import test from 'node:test';
import assert from 'node:assert/strict';
import { CarRadio, STATIONS } from '../js/carradio.js';
import { bindPremiumAccount, hasPremium, refreshPremium } from '../js/premium/access.js';
import { appTile, groupNames } from '../js/premium/personal/launcher.js';
import { personalSettings, displayPins, tune } from '../js/premium/personal/model.js';
import { ringtone } from '../js/premium/personal/ring.js';

async function fixture(t, premium = true) {
  const values = new Map(), controller = new AbortController();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  const state = { key: 'cz:a', unlocked: { kroky: 1, auto: 1 }, premium };
  const host = { profileKey: () => state.key, signal: controller.signal,
    career: { phoneProfile: () => ({ unlocked: state.unlocked }) } };
  t.mock.method(globalThis, 'fetch', async (path, { body }) => {
    assert.equal(path, '/account/premium/status');
    const { uid } = JSON.parse(body);
    return { ok: true, json: async () => ({ uid, mode: 'test', active: state.premium,
      serverTime: Date.now(), expiresAt: Date.now() + 60000, plan: 'monthly' }) };
  });
  t.after(async () => {
    await bindPremiumAccount(null, false);
    if (old) Object.defineProperty(globalThis, 'localStorage', old);
    else delete globalThis.localStorage;
  });
  await bindPremiumAccount('test-user', true);
  assert.equal(hasPremium(), premium);
  return { prefs: personalSettings(host), host, state, controller, storage, values };
}

test('Free keeps defaults, silence and earned badges, without saving locked changes', async t => {
  const { prefs, values, state } = await fixture(t, false);
  assert.deepEqual(displayPins(prefs.value.pins, state.unlocked), ['kroky', 'auto']);
  for (const [field, value] of Object.entries({ theme: 'iris', wall: 'praha', ring: 'bell', motto: 'Ahoj',
    favorites: STATIONS[0].name, pins: 'auto' })) assert.equal(prefs.change(field, value), 'premium');
  assert.equal(values.size, 0);
  assert.equal(prefs.change('ring', 'quiet'), undefined);
  assert.equal(prefs.value.ring, 'quiet');
  assert.equal(prefs.change('ring', 'classic'), undefined);
});

test('verified edits survive expiry and restoration without leaking into other profiles', async t => {
  const { prefs, host, state, values, controller } = await fixture(t);
  for (const [field, value] of Object.entries({ theme: 'rose', wall: 'praha', ring: 'bell',
    motto: '  Moje\u202E město  ', favorites: STATIONS[1].name, pins: 'auto' })) {
    assert.equal(prefs.change(field, value), undefined);
  }
  assert.equal(prefs.value.motto, 'Moje město');
  assert.deepEqual(prefs.value.pins, ['kroky']);
  assert.deepEqual(prefs.value.favorites, [STATIONS[1].name]);
  assert.ok(!values.get(prefs.key).includes('https://'));
  state.premium = false;
  await refreshPremium();
  const expired = personalSettings(host);
  assert.deepEqual(expired.value, prefs.value);
  assert.equal(expired.change('theme', 'iris'), 'premium');
  assert.equal(expired.change('favorites', STATIONS[0].name), 'premium');
  state.premium = true;
  await refreshPremium();
  assert.equal(expired.change('theme', 'iris'), undefined);
  state.key = 'cz:b';
  assert.equal(personalSettings(host).value.theme, 'mint');
  assert.match(expired.change('wall', 'kolin'), /aktivní/);
  state.key = null;
  assert.match(personalSettings(host).change('wall', 'kolin'), /aktivní/);
  state.key = 'cz:a';
  assert.equal(personalSettings(host).value.theme, 'iris');
  controller.abort();
  assert.match(expired.change('wall', 'kolin'), /aktivní/);
  assert.equal(values.size, 1);
});

test('only actual achievements can be exhibited and no award is issued by the phone', async t => {
  const { prefs, state } = await fixture(t);
  assert.match(prefs.change('pins', 'volant'), /nemáš/);
  state.unlocked.volant = 1;
  state.unlocked.nadrz = 1;
  const before = { ...state.unlocked };
  assert.match(prefs.change('pins', 'auto'), /Nejdřív/);
  prefs.change('pins', 'kroky');
  prefs.change('pins', 'auto');
  assert.deepEqual(prefs.value.pins, ['volant', 'nadrz', 'auto']);
  assert.deepEqual(before, state.unlocked);
  delete state.unlocked.nadrz;
  assert.deepEqual(displayPins(prefs.value.pins, state.unlocked), ['volant', 'auto']);
});

test('invalid options, corrupt data, stale writes and failed storage cannot clobber settings', async t => {
  const { prefs, host, storage, values } = await fixture(t);
  for (const [key, value] of [['favorites','arbitrary'], ['wall','url(bad)'], ['theme','__proto__'], ['active',true]]) {
    assert.ok(prefs.change(key, value));
  }
  assert.equal(values.size, 0);
  const stale = personalSettings(host);
  prefs.change('theme', 'rose');
  assert.match(stale.change('theme', 'iris'), /jiné kartě/);
  assert.equal(stale.value.theme, 'rose');
  for (const raw of ['{', '{"v":2}']) {
    values.set(prefs.key, raw);
    assert.ok(personalSettings(host).change('theme', 'iris'));
    assert.equal(values.get(prefs.key), raw);
  }
  values.set(prefs.key, JSON.stringify({v:1, favorites:['invalid', STATIONS[2].name, STATIONS[2].name],
    pins:['auto','fake'], theme:'unknown', wall:'invalid', ring:'not-an-asset'}));
  prefs.load();
  assert.deepEqual(prefs.value, { theme:'mint', wall:'river', ring:'classic', motto:'',
    pins:['auto'], favorites:[STATIONS[2].name] });
  storage.setItem = () => { throw Error('full'); };
  assert.match(prefs.change('theme', 'rose'), /nepodařilo/);
  assert.equal(prefs.value.theme, 'mint');
});

test('a known preset retunes only the existing driver receiver and never creates a second one', () => {
  const car = {}, radio = new CarRadio(() => null);
  const ctx = { game: { mode: 'play', car }, player: { seat: 0, inCar: car }, radio };
  let retunes = 0;
  radio.retune = () => { retunes++; radio.status = 'live'; };
  const station = STATIONS[2].name;
  assert.equal(tune(ctx, 'unknown'), false);
  radio.command(car, 'preset', 'invalid');
  assert.equal(tune(ctx, station), true);
  assert.equal(radio.station.name, station);
  assert.equal(tune(ctx, station), true);
  for (const [obj, key, value] of [[ctx.player,'seat',1], [ctx.player,'exiting',true], [car,'proxy',true],
    [ctx.game,'car',null], [radio,'ride',{}], [radio,'local',{}], [radio,'hidden',true]]) {
    const original = obj[key];
    obj[key] = value;
    assert.equal(tune(ctx, STATIONS[1].name), false);
    obj[key] = original;
  }
  assert.equal(retunes, 1);
  assert.equal(radio.station.name, station);
});

test('ring preview, repeat, missing sample, silence and cancellation use only game effects', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const played = [];
  const play = (name, opts) => {
    const sound = { name, ...opts, stop() { this.stopped = true; } };
    played.push(sound);
    return sound;
  };
  ringtone('quiet', true, play).stop();
  assert.equal(played.length, 0);
  const incoming = ringtone('bell', true, play);
  assert.equal(played[0].name, 'station_bell');
  played[0].end();
  t.mock.timers.tick(1500);
  assert.equal(played.length, 2);
  played[1].end();
  incoming.stop();
  t.mock.timers.tick(3000);
  assert.equal(played.length, 2);
  const preview = ringtone('horn', false, play);
  assert.equal(played[2].name, 'car_horn_double');
  played[2].missing();
  assert.equal(played[3].name, 'story/phone-ring');
  assert.equal(played[3].loop, false);
  preview.stop();
  assert.ok(played[3].stopped);
});

test('launcher maps known modules to icons and has a fallback for new apps', () => {
  const known = 'security homes decor visits fleet garages tuning creator style rail travel transit delivery practice tools jobs routes challenges rooms personal studio pets clubs ventures'.split(' ');
  for (const id of known) {
    assert.ok(groupNames.includes(appTile(id).label));
    assert.match(appTile(id).path, /^M/);
  }
  assert.equal(new Set(known.map(id => appTile(id).order)).size, known.length);
  assert.equal(appTile('unknown').label, 'Další aplikace');
});
