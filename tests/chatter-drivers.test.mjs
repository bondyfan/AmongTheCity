import test, { after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { setImmediate } from 'node:timers/promises';
import { MPEGDecoder } from 'mpg123-decoder';
import { Chatter, voiceOf } from '../js/chatter.js';
import { CARJACK_LINES, clipId } from '../js/chatterlines.js';
import { initAudio, speakingNow } from '../js/audio.js';
import { bodyArch, driverArch } from '../js/driver-voice.js';
import './car-canvas.mjs';

register(new URL('./three-alias.mjs', import.meta.url));
const T = await import('three');
const { GLTFLoader } = await import('../libs/GLTFLoader.js');
const { Carjack } = await import('../js/carjack.js');
const { prepareAvatar, clearPeople, setPeopleReady, avatar } = await import('../js/characters/avatars.js');
const { setCatalog } = await import('../js/characters/cast.js');
const { whoIs } = await import('../js/characters/seated.js');
const { CIVS } = await import('../js/characters/seatrows.js');
const read = url => readFileSync(new URL('../public/' + url, import.meta.url));
const people = JSON.parse(read('assets/people/manifest.json'));
const seat = { x: -.6, y: .45, z: 0 };

async function loadBody(meta) {
  const bytes = new Uint8Array(read('assets/people/' + meta.file));
  const { scene } = await new GLTFLoader().parseAsync(bytes.buffer, '');
  const parts = [];
  scene.traverse(mesh => {
    if (mesh.isSkinnedMesh && !mesh.name.startsWith('far')) parts.push({ name: mesh.name.split('_')[1], mesh });
  });
  return prepareAvatar({ scene, parts, id: meta.id, meta, sex: meta.sex,
    faces: people.faces, family: people.family, material: new T.MeshStandardMaterial() });
}

// Keep the real audio.js URL mapping, load, cache, playback rate and voice
// budget. Replace the sound device with an in-memory MP3 decoder and sink.
async function silentAudio() {
  const decoder = new MPEGDecoder();
  await decoder.ready;
  const played = [], previous = globalThis.window;
  let failure;
  const node = () => ({ connect() {}, disconnect() {}, gain: {}, frequency: {}, Q: {}, playbackRate: {} });
  class AudioContext {
    state = 'running';
    currentTime = 0;
    sampleRate = 44100;
    createGain = node;
    createBiquadFilter = node;
    createConvolver = node;
    createBuffer(channels, n) { return { getChannelData: () => new Float32Array(n) }; }
    createBufferSource() {
      return { ...node(), start() {
        played.push({ ...this.buffer, rate: this.playbackRate.value });
        this.onended();
      } };
    }
    decodeAudioData({ url, bytes }) {
      try { return { url, ...decoder.decode(bytes) }; }
      catch (err) { failure = err; throw err; }
    }
  }
  globalThis.window = { AudioContext };
  mock.method(globalThis, 'fetch', async url => ({
    ok: true, arrayBuffer: async () => ({ url, bytes: read(url) }),
  }));
  after(() => {
    mock.restoreAll();
    decoder.free();
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  });
  initAudio();
  return async (act, cast, pitch) => {
    await decoder.reset();
    const u = act();
    await setImmediate();
    if (failure) throw failure;
    assert.equal(speakingNow(), 0);
    assert.equal(played.length, 1, u?.id);
    const clip = played.pop();
    assert.equal(clip.url, 'assets/voices/' + clipId(u.id, cast) + '.mp3');
    assert.equal(clip.rate, pitch);
    assert.ok(clip.samplesDecoded > .5 * clip.sampleRate);
    assert.ok(clip.channelData[0].some(x => Math.abs(x) > .08), clip.url);
    return { clip, u };
  };
}

const play = await silentAudio();

test('a hit on the car waits for the grunt and plays just one recorded reply per cooldown', async () => {
  const scene = new T.Scene();
  for (const [seed, arch] of ['m30', 'f30', 'm60', 'f60'].entries()) {
    const ch = new Chatter();
    const car = { mesh: new T.Group(), x: 0, z: 0, heading: 0, ai: { seed } };
    scene.add(car.mesh);
    const { cast, pitch } = voiceOf(seed, arch);
    for (const angry of [true, false]) {
      ch.reserveFight(.45);
      const { u } = await play(() => {
        const u = ch.driverStrike(car, angry);
        assert.ok(u.text && u.car === car);
        ch.update(.1);
        assert.equal(u.driverVoice.cast, cast);
        assert.equal(ch.driverStrike(car, !angry), undefined);
        ch.update(.4);
        return u;
      }, cast, pitch);
      assert.equal(u.driverVoice, null);
      assert.equal(ch._live.length, 1);
      ch._t = car._protestAt;
    }
    ch.voiceOn = false;
    assert.ok(ch.driverStrike(car, true).text);
    ch.enabled = false;
    ch._t = car._protestAt;
    assert.equal(ch.driverStrike(car, false), undefined);
  }
});

test('each real stock driver keeps the same actor from glass to door to decoded protest', async t => {
  const scene = new T.Scene(), jack = new Carjack({ scene });
  t.after(() => { jack.dispose(); clearPeople(); setCatalog([]); });
  await loadBody(people.avatars[0]);
  setCatalog(people.avatars);
  setPeopleReady(true);
  for (let n = 0; n < CIVS; n++) {
    const dKey = '@civ' + n;
    const id = whoIs(dKey).body;
    const av = avatar(id) ?? await loadBody(people.avatars.find(a => a.id === id));
    // Give each car a seed which would independently choose the opposite sex.
    let pid = n;
    while (voiceOf(pid).male === (av.sex === 'm')) pid++;
    const car = { mesh: new T.Group(), x: 0, z: 0, heading: 0, ai: { seed: pid } };
    scene.add(car.mesh);
    car.mesh.userData.carState = { born: { dKey } };
    const ch = new Chatter();
    const cast = av.sex === 'm' ? 'm1' : 'f2';
    const pitch = voiceOf(pid, av.sex + '30').pitch;
    await play(() => { assert.ok(ch._sayCar(car, 'driver')); return ch._live[0]; }, cast, pitch);
    car._driverPid = car.ai.seed;
    car.ai = null;
    if (n < CIVS - 2) jack.seat(car, seat);
    const seated = car._victim;
    const r = jack.throwOut(car, -1, seat);
    if (seated) assert.ok(seated === r.body);
    assert.equal(r.pid, pid);
    assert.equal(r.body.avatar.id, id);
    assert.equal(r.arch, av.sex + '30');
    const { u } = await play(() => ch.carjack(r, car), cast, pitch);
    assert.equal(ch.carjack(r, car), undefined);
    assert.equal(ch._live.length, 1);
    assert.ok(u.ped === r && !u.car);
    r.mesh.position.x += .25;
    ch.update(.05);
    assert.equal(u.x, r.mesh.position.x);
    assert.equal(ch._live.length, 1);
    r.dead = true;
    ch.update(.05);
    assert.equal(ch._live.length, 0);
    jack.dispose();
    scene.remove(car.mesh);
  }
});

// Regression on this particular recording, not a way to identify people.
// Compare voiced-frame periodicity to the old, unusually high take.
function medianHz({ channelData: [pcm], sampleRate }) {
  const rate = sampleRate / 5, frame = new Float32Array(500), hz = [];
  for (let j = 0; j + frame.length * 5 < pcm.length; j += 880) {
    for (let i = 0; i < frame.length; i++) frame[i] = pcm[j + 5 * i] * Math.sin(i * Math.PI / frame.length) ** 2;
    let best = 0, lag = 0, energy = 0;
    for (const x of frame) energy += x * x;
    if (energy < .05) continue;
    for (let k = 18; k < 110; k++) {
      let sum = 0;
      for (let i = k; i < frame.length; i++) sum += frame[i] * frame[i - k];
      if (sum > best) { best = sum; lag = k; }
    }
    if (best > .45 * energy) hz.push(rate / lag);
  }
  assert.ok(hz.length > 10);
  return hz.sort((a, b) => a - b)[hz.length >> 1];
}

test('all four casts rotate complete Czech recordings and the car line really changed', async t => {
  for (const arch of ['m30', 'm60', 'f30', 'f60']) {
    const ch = new Chatter();
    const { cast, pitch } = voiceOf(0, arch);
    const seen = new Set();
    for (const _ of CARJACK_LINES[cast]) {
      const driver = { pid: 0, arch, state: 'rag', x: 0, z: 1, mesh: new T.Group() };
      const { clip, u } = await play(() => ch.carjack(driver), cast, pitch);
      assert.equal(CARJACK_LINES[cast].find(l => l.id === u.id)?.text, u.text);
      assert.ok(!seen.has(u.text), u.text);
      seen.add(u.text);
      if (u.id === 'carjack_moje_auto') {
        assert.equal(cast, 'm1');
        assert.equal(u.text, 'Hej! To je moje auto!');
        const decoder = new MPEGDecoder();
        await decoder.ready;
        const old = decoder.decode(read('assets/sounds/voice_carjack_m.mp3'));
        const before = medianHz(old), after = medianHz(clip);
        decoder.free();
        assert.ok(after > 120 && after < 205 && after < .8 * before, before + ' -> ' + after);
        assert.ok(Math.abs(clip.samplesDecoded - old.samplesDecoded) < .04 * clip.sampleRate);
      }
      ch._t += 3;
      ch.silence();
    }
    assert.ok(seen.size >= 5);
    assert.equal(seen.has('Hej! To je moje auto!'), cast === 'm1');
  }
  const ch = new Chatter();
  for (const driver of [null, undefined, {dead:true}, {state:'dead'}]) assert.equal(ch.carjack(driver), undefined);
  ch.enabled = false;
  assert.equal(ch.carjack({ pid: 42, arch: 'm30' }), undefined);
  ch.enabled = true;
  ch.voiceOn = false;
  assert.ok(ch.carjack({ pid: 42, arch: 'm30' }).text);
  assert.equal(speakingNow(), 0);
});

test('avatar and actual sex override a conflicting legacy key, including a wounded driver', () => {
  assert.equal(bodyArch({ avatar: { sex: 'm' }, arch: { key: 'f30', sex: 'f' } }), 'm30');
  assert.equal(bodyArch({ arch: { key: 'm30', sex: 'f' } }), 'f30');
  assert.equal(bodyArch({ arch: { key: 'm60', sex: 'm' } }), 'm60');
  assert.equal(bodyArch({ avatar: { sex: 'f', meta: { age: 'old' } } }), 'f60');
  const body = { group: new T.Group(), arch: { key: 'm30', sex: 'f' }, ragdollPose() {} };
  const car = { x: 0, z: 1, heading: 0, driver: { hp: 66, pid: -93 }, _victim: body };
  assert.equal(driverArch(car, -93), 'f30');
  const r = new Carjack().throwOut(car, -1, seat);
  assert.equal(r.pid, -93);
  assert.equal(r.arch, 'f30');
  assert.equal(r.hp, 66);
});
