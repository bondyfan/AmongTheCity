import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSession, exercise } from '../js/premium/practice/session.js';
import { install } from '../js/premium/practice/install.js';
import { garageActions } from '../js/premium/garages/api.js';
import { Lock } from '../js/theft/lock/mechanism.js';
import { createMechanism } from '../js/theft/start/mechanism.js';

function run(session, repeat = false, finish = () => {}) {
  let puzzle;
  session.start(options => {
    puzzle = options;
    return { close: () => options.onFinish('cancel') };
  }, repeat, finish);
  return puzzle;
}

test('all ten exercises match the game instruments and use only simulated equipment', () => {
  const session = createSession();
  for (const phase of ['lock', 'start']) {
    for (let tier = 1; tier <= 5; tier++) {
      session.choose(phase, tier);
      assert.equal(session.score, undefined);
      const options = run(session);
      assert.deepEqual(Object.keys(options).sort(),
        ['carName', 'onFinish', 'onMistake', 'seed', 'skill', 'tier', 'tool']);
      assert.equal(options.skill, 0);
      assert.equal(options.tier, tier);
      assert.match(options.carName, /Trénink/);
      const info = exercise(phase, tier);
      assert.ok(info.help && info.name);
      if (phase === 'lock') {
        const lock = new Lock(options);
        assert.equal(lock.steps.length, info.steps);
        assert.equal(lock.digital, tier === 5);
        assert.equal(lock.pro, tier === 3 || tier === 4);
      } else {
        const starter = createMechanism(options);
        assert.equal(starter.total, info.steps);
        assert.equal(starter.mode, ['dial', 'dial', 'pulse', 'tiles', 'tiles'][tier - 1]);
        assert.equal(starter.skill, .2);
      }
      for (let i = 0; i < 10; i++) assert.equal(options.onMistake({ severity: 1 }), true);
      options.onFinish('success');
      assert.equal(session.score.last.mistakes, 10);
      assert.equal(session.score.completed, 1);
    }
  }
  assert.throws(() => session.choose('lock', 6), RangeError);
  assert.throws(() => session.choose('start', 1.5), RangeError);
  assert.throws(() => session.choose('vehicle', 1), RangeError);
});

test('identical retry, fresh tasks and best results favor precision before speed', t => {
  const session = createSession();
  let now = 0, seed = 0;
  t.mock.method(performance, 'now', () => now);
  t.mock.method(crypto, 'getRandomValues', array => array.fill(seed++));
  const first = run(session);
  first.onMistake();
  now += 1000;
  first.onFinish('success');
  const second = run(session, true);
  assert.equal(first.seed, second.seed);
  session.pause(true);
  now += 9000;
  session.pause(true);
  session.pause(false);
  now += 5000;
  second.onFinish('success');
  assert.equal(session.score.best.ms, 5000);
  assert.equal(session.score.best.mistakes, 0);
  const third = run(session);
  assert.notEqual(third.seed, second.seed);
  now += 4000;
  third.onFinish('success');
  assert.equal(session.score.best.ms, 4000);
  run(session).onFinish('cancel');
  run(session).onFinish('fail');
  assert.equal(session.score.completed, 3);
  assert.equal(session.score.best.ms, 4000);
  assert.equal(session.score.last.outcome, 'fail');
  assert.equal(createSession().hasScores, false);
});

test('stop, reset, exception, duplicate start and late callbacks cannot revive a round', () => {
  const session = createSession();
  run(session).onFinish('success');
  session.choose('start', 5);
  const finished = [];
  const stale = run(session, false, value => finished.push(value));
  session.choose('lock', 1);
  assert.equal(session.tier, 5);
  assert.equal(run(session), undefined);
  session.reset();
  assert.equal(session.phase, 'lock');
  assert.equal(session.tier, 1);
  assert.equal(session.hasScores, false);
  const next = run(session, true, value => finished.push(value));
  assert.equal(stale.onMistake(), false);
  stale.onFinish('success');
  next.onFinish('cancel');
  next.onFinish('success');
  assert.deepEqual(finished, ['cancel']);
  assert.equal(session.score.completed, 0);
  assert.equal(session.score.last.mistakes, 0);
  assert.throws(() => session.start(() => { throw Error('loading'); }), /loading/);
  assert.equal(session.playing, false);
  run(session);
  session.stop();
  assert.equal(session.playing, false);
});

test('phone and garage register once and reject busy, lost-profile and unavailable actions before loading UI', async t => {
  const old = globalThis.window;
  globalThis.window = new EventTarget();
  t.after(() => { if (old) globalThis.window = old; else delete globalThis.window; });
  let app, busy = true, profile = 'world:1';
  const controller = new AbortController();
  const ctx = {
    signal: controller.signal, profileKey: () => profile, graphicsApi: 'webgpu',
    phoneHome: { registerApp(a) { app = a; return () => { app = null; }; } },
    isBusy: () => busy, hint() {}, game: {}, player: {}, inInterior: () => false,
    theftActivity: { busy: false },
  };
  const mounted = install(ctx);
  t.after(mounted.dispose);
  const action = garageActions().find(a => a.id === 'practice');
  assert.equal(app.id, 'practice');
  assert.equal(action.title, 'Trénink zámků');
  assert.equal(await app.open(), false);
  busy = false;
  assert.equal(await action.open({ canUse: () => false }), false);
  assert.equal(await action.open(), false);
  ctx.theftActivity.busy = true;
  assert.equal(await app.open(), false);
  ctx.theftActivity.busy = false;
  ctx.game.car = {};
  assert.equal(await app.open(), false);
  ctx.game.car = null;
  profile = 'world:2';
  assert.equal(await app.open(), false);
  controller.abort();
  assert.equal(app, null);
  assert.equal(garageActions().includes(action), false);
  assert.equal(await action.open({ canUse: () => true }), false);
  mounted.dispose();
});
