import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { audioGraph, initAudio } from '../js/audio.js';
import { prepareScore } from '../js/welcome/film/score.js';

test('opening score: louder first picture and train, clear PA, one return to normal', async t => {
  const events = [];
  const record = (level, at, tau) => events.push({level, at, tau});
  const node = () => ({
    connect() {}, disconnect() {}, frequency:{}, Q:{},
    gain:{setValueAtTime:record, linearRampToValueAtTime:record, setTargetAtTime:record},
  });
  class Audio extends EventTarget {
    state = 'running';
    currentTime = 0;
    createGain = node;
    createBiquadFilter = node;
    createBufferSource() { return {...node(), start() {}, stop() {}}; }
    async decodeAudioData() { return {duration:91.2}; }
  }
  globalThis.window = {AudioContext:Audio};
  t.mock.method(globalThis, 'fetch', async () => ({ok:true, arrayBuffer:async () => new ArrayBuffer(0)}));
  initAudio();
  const controller = new AbortController();
  const score = prepareScore(controller.signal);
  t.after(() => { controller.abort(); score.dispose(); delete globalThis.window; });
  score.startScore();
  await setImmediate();
  const last = () => events.at(-1);
  assert.equal(last().level, 1.12);
  const fadeInEnd = last().at;
  score.follow(0);
  score.follow(.1);
  assert.equal(last().level, 1);
  assert.ok(last().at >= fadeInEnd);
  const {ctx} = audioGraph();
  ctx.currentTime = 2.4;
  score.follow(2.4);
  assert.equal(last().level, .47);
  assert.equal(last().at, ctx.currentTime);
  assert.ok(last().tau <= .055);
  score.follow(5.48);
  assert.equal(last().level, .47);
  score.follow(5.7);
  assert.equal(last().level, 1);
  const before = events.length;
  for (let i=0; i<48; i++) score.follow(5.8+i/60);
  const release = events.slice(before);
  assert.ok(release.length > 10);
  assert.ok(release.every(({level,tau}, i) => tau > 0 && level < (release[i-1]?.level ?? 1)));
  assert.equal(last().level, .72);
  for (const cue of [0, 13.4, 16.64, 0]) {
    score.follow(cue);
    assert.equal(last().level, .72);
  }
  score.follow(0, true);
  assert.equal(last().level, .47);
  score.pauseScore();
  score.resumeScore();
  assert.equal(last().level, .47);
  score.follow(0);
  assert.equal(last().level, .72);
  score.follow(6.6);
  assert.equal(last().level, .47);
  score.follow(9.55);
  assert.equal(last().level, .47);
  score.follow(0);
  assert.equal(last().level, .72);
});
