import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { startArtwork } from '../js/loading/artwork.js';

function setup(t, decode = () => Promise.resolve()) {
  const requests = [], frames = [];
  const motion = new EventTarget();
  const host = { append(frame) { frames.push(frame); } };
  const doc = Object.assign(new EventTarget(), {
    hidden: false,
    createElement() {
      return {
        images: [],
        append(image) { this.images.push(image); },
        remove() { frames.splice(frames.indexOf(this), 1); },
      };
    },
  });
  class Image {
    decode() {
      requests.push(this.src);
      return decode(this.src);
    }
  }
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const [key, value] of Object.entries({ document:doc, Image, matchMedia:() => motion })) {
    const saved = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable:true, value });
    t.after(() => {
      if (saved) Object.defineProperty(globalThis, key, saved);
      else delete globalThis[key];
    });
  }
  async function next() {
    t.mock.timers.tick(6500);
    await setImmediate();
  }
  return { host, motion, frames, requests, doc, next };
}

test('only the visible composition is requested and the original four scenes loop', async t => {
  const { host, frames, requests, next } = setup(t);
  const stop = startArtwork(host);
  await setImmediate();
  const sequence = ['platform','tramstop','forecourt','riverside','platform'];
  for (const [i, name] of sequence.entries()) {
    if (i) await next();
    assert.equal(requests.length, 2 * (i + 1));
    assert.equal(frames.length, 1);
    assert.equal(frames[0].className, 'loading-scene loading-' + name);
    assert.equal(frames[0].images.length, 2);
    assert.ok(frames[0].images.every(image => image.fetchPriority === 'low' && image.alt === ''));
  }
  assert.equal(new Set(requests).size, 8);
  stop();
  await next();
  assert.equal(requests.length, 10);
});

test('reduced motion keeps one scene and a hidden tab never advances', async t => {
  const { host, motion, requests, doc, next } = setup(t);
  motion.matches = true;
  const stop = startArtwork(host);
  await setImmediate();
  await next();
  assert.equal(requests.length, 2);
  motion.matches = false;
  motion.dispatchEvent(new Event('change'));
  doc.hidden = true;
  doc.dispatchEvent(new Event('visibilitychange'));
  await next();
  assert.equal(requests.length, 2);
  doc.hidden = false;
  doc.dispatchEvent(new Event('visibilitychange'));
  await next();
  assert.equal(requests.length, 4);
  stop();
});

test('a failed background skips a scene and a missing cutout still leaves the background', async t => {
  const { host, frames } = setup(t, async src => {
    if (/kolin|tram\.webp/.test(src)) throw Error('missing');
  });
  const stop = startArtwork(host);
  await setImmediate();
  assert.deepEqual(frames[0].images.map(img => img.src), ['/assets/loading/mala-strana.webp']);
  stop();
});

test('a late decode after closing the picker cannot repopulate the cover', async t => {
  const gate = Promise.withResolvers();
  const { host, frames, next, requests } = setup(t, () => gate.promise);
  const stop = startArtwork(host);
  stop();
  gate.resolve();
  await next();
  assert.deepEqual(frames, []);
  assert.equal(requests.length, 2);
});
