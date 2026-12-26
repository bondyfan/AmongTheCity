import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { MPEGDecoder } from 'mpg123-decoder';
import { ARMS, soundId } from '../js/armory.js';
import { WeaponSounds } from '../js/shot-sound.js';
import { initAudio, setListener, setVolume, audioGraph, cachedSound } from '../js/audio.js';
import { spaceAt } from '../js/shot-space.js';

test('each report has two stereo takes with an immediate attack and audible body', async () => {
  for (const gun of ARMS.filter(g => g && !g.rocket)) {
    let first;
    for (const suffix of ['', '_b']) {
      const name = 'atc_' + soundId(gun) + suffix;
      const mp3 = await readFile(new URL('../public/assets/sounds/' + name + '.mp3', import.meta.url));
      const decoder = new MPEGDecoder();
      await decoder.ready;
      try {
        const { channelData, sampleRate, errors } = decoder.decode(mp3);
        assert.deepEqual(errors, [], name);
        assert.equal(channelData.length, 2, name);
        assert.equal(sampleRate, 48000, name);
        const [l, r] = channelData;
        const onset = l.findIndex(v => Math.abs(v) > .05);
        assert.ok(onset >= 0 && onset < .01 * sampleRate, name);
        // Check the mid channel so the body must also survive mono playback.
        const rms = (begin, end) => {
          let power = 0;
          for (let i = begin * 48; i < end * 48; i++) power += ((l[i] + r[i]) * .5) ** 2;
          return Math.sqrt(power / ((end - begin) * 48));
        };
        assert.ok(rms(0, 15) > .16, name);
        assert.ok(rms(80, 220) > .025, name);
        const attack = l.slice(0, 1440);
        if (first) assert.notDeepEqual(attack, first, name);
        first = attack;
      } finally {
        decoder.free();
      }
    }
  }
});

function param() {
  return {
    value: 1, cancelScheduledValues() {},
    setValueAtTime(v) { this.value = v; },
    setTargetAtTime(v) { this.value = v; },
    exponentialRampToValueAtTime(v) { this.value = v; },
  };
}

function node() {
  return {
    next: [], connect(dest) { this.next.push(dest); return dest; }, disconnect() { this.next = []; },
    gain: param(), Q: param(), frequency: param(), playbackRate: param(), pan: param(),
    start(time) { this.at = time; }, stop(time) { this.until = time; },
  };
}

class Context {
  state = 'running';
  sampleRate = 48000;
  currentTime = 1;
  destination = node();
  sources = [];
  curves = [];
  returns = [];
  createGain = node;
  createBiquadFilter = node;
  createStereoPanner = node;
  createDelay() { return { ...node(), delayTime: param() }; }
  createBufferSource() { const n = node(); this.sources.push(n); return n; }
  createConvolver() { const n = node(); this.returns.push(n); return n; }
  createWaveShaper() { const n = node(); this.curves.push(n); return n; }
  createBuffer(channels, frames) { return { getChannelData: () => new Float32Array(frames) }; }
  async decodeAudioData(buf) { return buf; }
}

test('the shooter gets the immediate close mix, other shooters keep distance and their own returns', async t => {
  const prior = globalThis.window;
  t.after(() => { if (prior === undefined) delete globalThis.window; else globalThis.window = prior; });
  globalThis.window = { AudioContext: Context };
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.endsWith('atc_p12_b.mp3')) await pending;
    return { ok: true, arrayBuffer: async () => url };
  });
  const sound = new WeaponSounds();
  const here = { x: 0, y: 1.5, z: 0 }, field = spaceAt(here);
  for (const gun of ARMS.slice(1)) sound.draw(gun);
  initAudio();
  setListener(0, 0, 0, -1);
  await new Promise(resolve => setImmediate(resolve));
  const { ctx, master } = audioGraph();
  const cold = new WeaponSounds();
  cold.fire(ARMS[1], here, false, false, field);
  cold.fire(ARMS[1], here, false, false, field);
  assert.deepEqual(ctx.sources.map(s => s.buffer), Array(2).fill(cachedSound('atc_p12')));
  release();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(ctx.sources.length, 2, 'loading a second take never plays a late shot');
  for (const gun of ARMS.slice(1)) {
    const count = ctx.sources.length;
    sound.fire(gun, here, false, false, field);
    const [main, layer] = ctx.sources.slice(count);
    assert.equal(main.at, ctx.currentTime);
    assert.equal(main.buffer, cachedSound(gun.rocket ? 'rocket_launch' : 'atc_' + soundId(gun)));
    assert.equal(ctx.sources.length - count, gun.rocket ? 2 : 1);
    assert.equal(main.until, undefined);
    if (layer) {
      assert.equal(layer.buffer, cachedSound('atc_m3'));
      assert.equal(layer.at, main.at);
      assert.ok(layer.until - layer.at < .25);
    } else {
      sound.fire(gun, here, false, false, field);
      const variant = cachedSound('atc_' + soundId(gun) + '_b');
      assert.ok(variant);
      assert.equal(ctx.sources.at(-1).buffer, variant);
      sound.fire(gun, here, false, false, field);
      assert.equal(ctx.sources.at(-1).buffer, main.buffer);
    }
    const gain = main.next[0].gain.value;
    assert.ok(gun.rocket ? gain < .97 : gun.auto ? gain >= .9 && gain <= 1 : gain > 1, gun.label);
    assert.equal(ctx.curves.length, 1);
    for (const s of ctx.sources.slice(count)) {
      const gain = s.next[0];
      s.onended();
      assert.equal(s.next.length + gain.next.length, 0);
    }
  }
  const { curve, next } = ctx.curves[0];
  assert.equal(next[0], master);
  assert.equal(curve[2048], 0);
  assert.equal(curve[2048 + 128], .25);
  assert.ok(curve.every((v, i) => Math.abs(v) <= .85 && (!i || v >= curve[i-1])));
  assert.equal(ctx.returns.length, 1);
  sound.fire(ARMS[1], { ...here, x: 80 }, false, true, field);
  const remote = ctx.sources.at(-1);
  assert.equal(remote.buffer, cachedSound('atc_p12'));
  assert.ok(remote.at > ctx.currentTime + .2);
  assert.equal(remote.next[0].gain.value, .8 * .66);
  assert.ok(remote.next[0].next[0].gain.value < .2);
  assert.equal(ctx.returns.length, 2);
  assert.notEqual(ctx.returns[0].next[0], master);
  assert.equal(ctx.returns[1].next[0], master);
  const count = ctx.sources.length;
  sound.arena(ARMS[1], 0, 0, 0, here);
  assert.equal(ctx.sources.length, count + 1);
  assert.equal(ctx.sources.at(-1).buffer, cachedSound('atc_p12'));
  sound.arena(ARMS[1], 0, 0, 0, here);
  assert.equal(ctx.sources.at(-1).buffer, cachedSound('atc_p12_b'));
  setVolume(0);
  assert.equal(master.gain.value, 0);
  ctx.state = 'suspended';
  sound.fire(ARMS[1], here, false);
  assert.equal(ctx.sources.length, count + 2);
});
