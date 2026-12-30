import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activityRegistry, createPremiumRuntime, profileKeyFor, travelBlocked } from '../js/premium/runtime.js';
import { beginChallenge } from '../js/premium/challenges/state.js';

test('separate local data by world, economy, region and free character', () => {
  const career = {
    multiplayerKey: () => null, isFreePlay: () => true,
    freeBagKey: () => 'user:free-1', freeOpening: () => null,
  };
  const key = profileKeyFor(career, 'cz', false);
  assert.ok(key);
  assert.notEqual(key, profileKeyFor(career, 'cz', true));
  assert.notEqual(key, profileKeyFor(career, 'be-liege', false));
  assert.notEqual(key, profileKeyFor({ ...career, freeBagKey: () => 'user:free-2' }, 'cz', false));
  assert.notEqual(key, profileKeyFor({ ...career, multiplayerKey: () => 'public-world' }, 'cz', false));
  assert.equal(profileKeyFor({ ...career, freeOpening: () => 'replay' }, 'cz', false), null);
  assert.equal(profileKeyFor({ ...career, isFreePlay: () => false }, 'cz', false), null);
});

test('keep unaccepted missions free to travel, block rides mid-mission and mid-race', () => {
  for (const stage of ['offer', 'done', 'missed']) assert.equal(travelBlocked({ stage }), false);
  for (const stage of ['ringing', 'pickup', 'drive']) assert.equal(travelBlocked({ stage }), true);
  assert.equal(travelBlocked({ stage:'done', continuation:{ number:6 } }), true);
  assert.equal(travelBlocked({ replaying:true }), true);
  const finish = beginChallenge();
  try {
    assert.equal(travelBlocked(null), true);
    assert.equal(travelBlocked(null, 'challenges'), false);
    assert.equal(travelBlocked({ stage:'drive' }, 'challenges'), true);
  } finally { finish(); }
  assert.equal(travelBlocked(null), false);
});

test('preserve live getters and abort in reverse order exactly once', async () => {
  const log = [];
  let net = null;
  const entry = name => async () => ({
    install(ctx) {
      return {
        step(dt) { log.push([name, ctx.net, dt]); },
        dispose() { log.push([name, ctx.signal.aborted]); },
      };
    },
  });
  const runtime = createPremiumRuntime({ get net() { return net; } }, { a:entry('a'), b:entry('b') });
  await runtime.ready;
  net = 'updated';
  runtime.step(.02);
  runtime.dispose();
  runtime.dispose();
  runtime.step(.02);
  assert.deepEqual(log, [['a','updated',.02], ['b','updated',.02], ['b',true], ['a',true]]);
});

test('late import cannot install features after disconnect or race entry', async () => {
  let finish;
  const jobs = [];
  const runtime = createPremiumRuntime({}, {
    pending: () => new Promise(resolve => { finish = resolve; }),
    late: async () => jobs.push('loaded'),
  });
  runtime.dispose();
  finish({ install() { jobs.push('installed'); } });
  await runtime.ready;
  assert.deepEqual(jobs, []);
});

test('ending a trip or disposing a job releases only its own controls', async () => {
  const registry = activityRegistry();
  const off = registry.register('travel', () => true);
  assert.equal(registry.mission(), false);
  assert.equal(registry.busy('travel'), false);
  const runtime = createPremiumRuntime({ registerActivity:registry.register }, {
    jobs: async () => ({ install: ctx => { ctx.registerActivity('jobs', () => true); } }),
  });
  await runtime.ready;
  assert.equal(registry.mission(), true);
  assert.equal(registry.busy('travel'), true);
  runtime.dispose();
  assert.equal(registry.mission(), false);
  assert.equal(registry.busy(), true);
  off();
  assert.equal(registry.busy(), false);
});

test('a feature sees other activities, and a stale account context loses access', async () => {
  const registry = activityRegistry();
  let local, uid = 'first';
  const runtime = createPremiumRuntime({
    profileKey: () => uid, registerActivity:registry.register, isBusy: ({ except }) => registry.busy(except),
  }, {
    './studio/install.js': async () => ({ install(ctx) {
      local = ctx;
      ctx.registerActivity('studio', () => true);
    } }),
  });
  await runtime.ready;
  assert.equal(local.profileKey(), 'first');
  assert.equal(local.isBusy(), false);
  assert.equal(registry.busy(), true);
  const endJob = registry.register('jobs', () => true);
  assert.equal(local.isBusy(), true);
  endJob();
  runtime.dispose();
  uid = 'second';
  assert.equal(local.profileKey(), null);
  assert.equal(local.isBusy(), true);
  assert.equal(registry.busy(), false);
});

test('one broken entry cannot stop the remaining world or repeat its error each frame', async () => {
  const log = [], errors = [];
  const fail = () => { throw Error('test'); };
  const runtime = createPremiumRuntime({}, {
    missing: fail,
    broken: async () => ({ install:fail }),
    tick: async () => ({ install: () => ({ step:fail, dispose: () => log.push('removed') }) }),
    ok: async () => ({ install: () => ({ step: () => log.push('tick') }) }),
  }, (message, name) => errors.push(name));
  await runtime.ready;
  runtime.step(.01);
  runtime.step(.01);
  runtime.dispose();
  assert.deepEqual(log, ['removed','tick','tick']);
  assert.deepEqual(errors, ['missing','broken','tick']);
});
