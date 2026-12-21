import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as flush } from 'node:timers/promises';
import { newerRelease, watchRelease } from '../js/release-watch.js';

const current = { id: 'a'.repeat(40), stamp: 100 };
const next = { id: 'b'.repeat(40), stamp: 200 };

function tab(fetch, tagged = true) {
  const win = new EventTarget(), doc = new EventTarget(), timers = new Map();
  let notices = 0;
  doc.querySelector = () => tagged ? { content: current.id, dataset: { stamp: '100' } } : null;
  win.navigator = { onLine: true };
  win.fetch = fetch;
  win.setTimeout = (fn, delay) => { timers.set(fn, delay); return fn; };
  win.clearTimeout = fn => timers.delete(fn);
  const stop = watchRelease(() => notices++, doc, win);
  return {
    win, doc, stop, timers, get notices() { return notices; },
    async fire(delay) {
      const fn = [...timers.keys()].find(f => timers.get(f) === delay);
      assert.ok(fn);
      timers.delete(fn);
      fn();
      await flush();
    },
  };
}

test('only a distinct newer release is actionable', () => {
  for (const bad of [current, null, {}, { ...next, id: 'anything' }, { ...next, stamp: 99 },
    { ...next, stamp: '200' }, { ...current, stamp: 200 }]) {
    assert.equal(newerRelease(current, bad), false);
  }
  assert.ok(newerRelease(current, next));
});

test('retry failed responses, ignore HTML, announce a new deployment once and stop', async () => {
  const queue = [new Error('offline'), new Response('', { status: 503 }),
    new Response('<html>'), Response.json(current), Response.json(next)];
  const requests = [];
  const t = tab(async (url, opts) => {
    requests.push([url, opts.cache, opts.credentials]);
    const r = queue.shift();
    if (r instanceof Error) throw r;
    return r;
  });
  await flush();
  for (let i = 0; i < 4; i++) {
    assert.equal(t.notices, 0);
    await t.fire(60_000);
  }
  assert.equal(t.notices, 1);
  t.win.dispatchEvent(new Event('online'));
  t.doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(t.timers.size, 0);
  assert.deepEqual(requests, Array(5).fill(['/atc-release.json', 'no-store', 'omit']));
});

test('a hidden or offline tab pauses checks, and never shows a superseded response', async () => {
  const requests = [];
  const t = tab((url, opts) => new Promise(resolve => requests.push({ ...opts, resolve })));
  t.win.dispatchEvent(new Event('online'));
  assert.equal(requests.length, 1);
  t.doc.hidden = true;
  t.doc.dispatchEvent(new Event('visibilitychange'));
  assert.ok(requests[0].signal.aborted);
  t.win.navigator.onLine = false;
  t.doc.hidden = false;
  t.doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(requests.length, 1);
  t.win.navigator.onLine = true;
  t.win.dispatchEvent(new Event('online'));
  assert.equal(requests.length, 2);
  requests[0].resolve(Response.json(next));
  await flush();
  assert.equal(t.notices, 0);
  requests[1].resolve(Response.json(current));
  await flush();
  t.doc.hidden = true;
  t.doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(t.timers.size, 0);
  t.doc.hidden = false;
  t.doc.dispatchEvent(new Event('visibilitychange'));
  requests[2].resolve(Response.json(next));
  await flush();
  assert.equal(t.notices, 1);
});

test('local pages, leaving a match and navigating away leave no active poll', async () => {
  let fetched = 0;
  const local = tab(async () => fetched++, false);
  assert.equal(fetched, 0);
  local.stop();
  for (const action of ['pagehide', 'disconnect']) {
    let request;
    const t = tab((url, opts) => new Promise(resolve => { request = { ...opts, resolve }; }));
    if (action === 'pagehide') t.win.dispatchEvent(new Event('pagehide'));
    else t.stop();
    assert.ok(request.signal.aborted);
    request.resolve(Response.json(next));
    await flush();
    assert.equal(t.notices, 0);
    assert.equal(t.timers.size, 0);
  }
});
