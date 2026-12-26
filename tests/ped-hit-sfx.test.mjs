import { before, after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MPEGDecoder } from 'mpg123-decoder';
import { initAudio, setListener, spatialState, cachedSound } from '../js/audio.js';
import { voiceOf } from '../js/chatter.js';
import { createPedHitSfx, HIT_CUTS } from '../js/ped-hit-sfx.js';
import { SOUND_MS } from '../js/spatialsfx.js';

// Real MP3s and game loader, no speakers. Record the graph up to the panner
// and inspect the actual channel data handed to each AudioBufferSource.
const param = () => ({
  value: 1, setValueAtTime(v) { this.value = v; },
  setTargetAtTime(v) { this.value = v; }, cancelScheduledValues() {},
});
const node = () => ({ connect(to) { this.to ??= to; }, disconnect() {} });
const buffer = (data, sr) => ({
  length: data.length, sampleRate: sr, duration: data.length / sr, getChannelData: () => data,
});
const sources = [], requests = [], cuts = new Map();
const priorWindow = globalThis.window, priorFetch = globalThis.fetch;
let ctx, cold;
class Context {
  constructor() { ctx = this; }
  state = 'running';
  currentTime = 0;
  sampleRate = 44100;
  destination = {};
  createGain() { return { ...node(), gain: param() }; }
  createBiquadFilter() { return { ...node(), gain: param(), Q: param(), frequency: param() }; }
  createStereoPanner() { return { ...node(), pan: param() }; }
  createConvolver() { return node(); }
  createBuffer(_, length, rate) { return buffer(new Float32Array(length), rate); }
  createBufferSource() {
    return { ...node(), playbackRate: param(), start(t) { this.startAt = t; sources.push(this); },
      stop() { this.onended?.(); } };
  }
  decodeAudioData(bank) { return bank; }
}

async function decode(url) {
  const decoder = new MPEGDecoder();
  await decoder.ready;
  try {
    const data = decoder.decode(readFileSync(new URL('../public/' + url, import.meta.url)));
    assert.deepEqual(data.errors, []);
    return buffer(data.channelData[0], data.sampleRate);
  } finally {
    decoder.free();
  }
}

function peak(data) {
  let max = 0;
  for (const value of data) max = Math.max(max, Math.abs(value));
  return max;
}
const ped = (pid = 1, x = 1) => ({ pid, x, z: 0, cause: 'sražení autem', state: 'rag' });
const voice = p => voiceOf(p.pid);
const volume = source => source.to.gain.value;
const id = source => cuts.get(peak(source.buffer.getChannelData(0)));
const onset = source => source.buffer.getChannelData(0).findIndex(v => Math.abs(v) > .015)
  / source.buffer.sampleRate / source.playbackRate.value;
function advance(seconds = 4) {
  ctx.currentTime += seconds;
  for (const src of sources.splice(0)) src.onended?.();
}

before(async () => {
  const banks = new Map();
  for (const key of Object.keys(HIT_CUTS)) {
    const url = 'assets/sounds/ped-hit/' + key + '.mp3';
    banks.set(url, await decode(url));
  }
  globalThis.window = { AudioContext: Context };
  globalThis.fetch = async url => {
    requests.push(url);
    return { ok: banks.has(url), arrayBuffer: () => banks.get(url) };
  };
  const hit = createPedHitSfx(voice);
  hit(ped(), 14);
  assert.equal(requests.length, 0);
  initAudio();
  setListener(0, 0, 0, -1);
  hit(ped(), 14);
  cold = sources.slice();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(sources.length, cold.length, 'no late playback on decode');
  for (const [key, marks] of Object.entries(HIT_CUTS)) {
    const bank = cachedSound('ped-hit/' + key);
    assert.ok(bank, key);
    for (let i = 0; i < marks.length - 1; i++) {
      const start = Math.round(marks[i] * bank.sampleRate / 1000);
      const end = Math.round(marks[i + 1] * bank.sampleRate / 1000);
      const data = bank.getChannelData(0).subarray(start, end);
      cuts.set(peak(data), { key, i, data });
    }
  }
});
after(() => {
  if (priorWindow === undefined) delete globalThis.window;
  else globalThis.window = priorWindow;
  globalThis.fetch = priorFetch;
});
beforeEach(() => {
  advance();
  setListener(0, 0, 0, -1);
});

test('one warm request per bank, an immediate soft knock on a cold miss and silence while paused', () => {
  const hit = createPedHitSfx(voice);
  assert.equal(requests.length, 5);
  assert.equal(cold.length, 1);
  assert.ok(peak(cold[0].buffer.getChannelData(0)) < .61);
  ctx.state = 'suspended';
  try { hit(ped(), 20); } finally { ctx.state = 'running'; }
  assert.equal(sources.length, 0);
  hit(ped(), 20);
  assert.equal(sources.length, 2);
});

test('48 distinct decoded clips, intact tails, reserved peak level and room for reaction time', () => {
  assert.equal(cuts.size, 48);
  for (const [max, { key, i, data }] of cuts) {
    const tag = key + '/' + i;
    assert.ok(max > .3 && max < .70, tag + ' peak ' + max);
    assert.ok(peak(data.subarray(-220)) < .003, tag + ' tail');
    assert.ok(peak(data.subarray(0, key === 'body' ? 100 : 6000)) < .003, tag + ' lead');
  }
  for (const [key, marks] of Object.entries(HIT_CUTS)) {
    assert.ok(Math.abs(cachedSound('ped-hit/' + key).duration * 1000 - marks.at(-1)) < 1);
  }
});

test('all five body types keep the speaking cast and individual pitch with subtle take variation', () => {
  const hit = createPedHitSfx(voice);
  const seen = new Set();
  for (let pid = 0; pid < 100 && seen.size < 5; pid++) {
    const person = ped(pid), v = voice(person);
    if (seen.has(v.arch)) continue;
    seen.add(v.arch);
    hit(person, 14);
    assert.equal(id(sources[0]).key, 'body');
    assert.equal(id(sources[1]).key, v.cast);
    assert.ok(Math.abs(sources[1].playbackRate.value / v.pitch - 1) <= .0151);
    assert.ok(onset(sources[1]) > onset(sources[0]) + .02);
    advance();
  }
  assert.equal(seen.size, 5);
});

test('a brush only rustles, a harder blow adds a short yelp, a fast hit carries a stronger scream', () => {
  const hit = createPedHitSfx(voice, () => .5);
  hit(ped(), 2);
  assert.equal(sources.length, 1);
  assert.ok(id(sources[0]).i < 4);
  const soft = volume(sources[0]);
  advance();
  hit(ped(), 4);
  const [bump, gasp] = sources;
  assert.ok(id(gasp).i < 4 && volume(bump) > soft);
  advance();
  hit(ped(), 35);
  const [body, scream] = sources;
  assert.ok(id(body).i >= 7 && id(scream).i >= 4);
  assert.ok(volume(body) > volume(bump) && volume(scream) > volume(gasp));
  assert.ok(onset(scream) < onset(gasp));
  assert.ok(body.playbackRate.value < bump.playbackRate.value);
});

test('no fast repeat across people or adjacent strength bands, even with constant random draws', () => {
  const hit = createPedHitSfx(voice, () => 0);
  const recent = [[], []];
  for (let i = 0; i < 20; i++) {
    hit(ped(), [4, 6, 12, 12, 12][i % 5]);
    assert.equal(sources.length, 2);
    sources.forEach((s, j) => {
      const index = id(s).i;
      assert.ok(!recent[j].slice(-2).includes(index));
      recent[j].push(index);
    });
    advance();
  }
});

test('the sound stays at the contact point, pans on turn and is muffled behind walls', () => {
  const hit = createPedHitSfx(voice, () => .5);
  hit(ped(1, 200), 18);
  assert.equal(sources.length, 0);
  const person = ped(2, 20);
  hit(person, 18);
  const [body, scream] = spatialState();
  assert.ok(body.pan > .95 && body.gain < scream.gain && scream.gain < .25);
  assert.ok(body.cutoff < scream.cutoff && scream.wet > 0);
  assert.ok(Math.abs(sources[0].startAt - ctx.currentTime - 20 / SOUND_MS) < 1e-6);
  person.x = 100;
  ctx.currentTime += .1;
  setListener(0, 0, 0, 1, { inside: () => false, gain: .2, hz: 1000 });
  const [moved] = spatialState();
  assert.ok(moved.x === 20 && moved.pan < -.95 && moved.cutoff === 1000);
  assert.ok(Math.abs(moved.gain / body.gain - .2) < 1e-6);
});

test('fight and firearm cues stay single, a fatal collision vocalizes only once', () => {
  const hit = createPedHitSfx(voice);
  for (const by of ['fist', 'bullet']) hit({ ...ped(), by }, 25);
  assert.equal(sources.length, 0);
  const victim = { ...ped(), dead: true };
  hit(victim, 17);
  assert.equal(sources.length, 2);
  advance();
  hit(victim, 17);
  assert.equal(sources.length, 1);
  assert.equal(id(sources[0]).key, 'body');
});

test('a burst leaves space for a close hit and bounds summed gains even at full master volume', () => {
  const hit = createPedHitSfx(voice);
  hit(ped(2, 55), 30);
  hit(ped(3, -1), 30);
  assert.equal(spatialState().filter(s => s.x === -1).length, 2);
  for (let i = 0; i < 30; i++) {
    ctx.currentTime += .015;
    hit(ped(i), 40);
  }
  assert.ok(sources.reduce((sum, s) => sum + volume(s), 0) <= 1.14001);
  assert.ok(sources.length <= 8);
});

test('a second contact with the same person cannot layer their voice over itself', () => {
  const hit = createPedHitSfx(voice);
  const person = ped();
  hit(person, 4);
  const first = id(sources[1]);
  advance(.8);
  hit(person, 4);
  assert.equal(sources.length, 1);
  assert.equal(id(sources[0]).key, 'body');
  advance(.8);
  hit(person, 4);
  assert.equal(sources.length, 2);
  assert.notEqual(id(sources[1]), first);
});

test('decoded impacts retain peak headroom even with a separate crowd nearby', async t => {
  // Sum at unity, before any distance loss or stereo split. Check the source
  // mix only, the rest of the city and the reverb are separate buses.
  const crowd = await decode('assets/sounds/crowd_panic.mp3');
  let seed = 314;
  const hit = createPedHitSfx(voice, () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 2 ** 32));
  const base = crowd.getChannelData(0).map(v => .8 * v);
  let highest = 0, withCrowd = 0;
  for (let pid = 0; pid < 96; pid++) {
    const mix = new Float32Array(base.length);
    hit({ ...ped(pid), dead: true }, 8 + pid % 15);
    assert.equal(sources.length, 2);
    for (const s of sources) {
      const channel = s.buffer.getChannelData(0), gain = volume(s);
      const step = s.playbackRate.value * s.buffer.sampleRate / crowd.sampleRate;
      for (let j = 0, pos = 0; pos < channel.length - 1; j++, pos += step) {
        const i = Math.floor(pos);
        mix[j] += gain * (channel[i] + (channel[i + 1] - channel[i]) * (pos - i));
      }
    }
    highest = Math.max(highest, peak(mix));
    for (let j = 0; j < mix.length; j++) mix[j] += base[j];
    withCrowd = Math.max(withCrowd, peak(mix));
    advance();
  }
  const db = v => (20 * Math.log10(v)).toFixed(2) + ' dBFS';
  t.diagnostic('Peak of 96 dry mixes ' + db(highest) + ', with nearby crowd ' + db(withCrowd));
  assert.ok(highest < .8 && withCrowd < .95);
});
