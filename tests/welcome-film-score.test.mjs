import { beforeEach, afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { audioGraph, initAudio } from '../js/audio.js';
import { soundtrack } from '../js/welcome/film/sound.js';
import { byName, filmEnd, freeShots, inserts, openingLength } from '../js/welcome/film/cut.js';

// Deterministic transport test. The browser check uses actual decoders.
const files = { 'mezi-mesty.mp3':91.2, 'mesto.mp3':40.5, 'akce.mp3':36.4, 'hokej.mp3':6.4, 'vecere.mp3':3 };
const requests = [], starts = [];
const score = () => starts.filter(s => s.loop);
const fx = () => starts.filter(s => s.buffer.duration === 36.4);
const node = () => ({
  frequency:{}, Q:{},
  connect(bus) { this.bus = bus; },
  disconnect() { this.bus = null; },
  gain: {
    events:[],
    setValueAtTime(...args) { this.events.push(args); },
    setTargetAtTime(...args) { this.events.push(args); },
    linearRampToValueAtTime(...args) { this.events.push(args); },
  },
});
class Audio extends EventTarget {
  state = 'running';
  currentTime = 0;
  createGain = node;
  createBiquadFilter = node;
  decodeAudioData = async file => ({ duration:files[file] });
  createBufferSource() {
    return {
      ...node(),
      start(at,offset,duration) { Object.assign(this,{at,offset,duration}); starts.push(this); },
      stop(when = 0) { this.stopTime = when; },
    };
  }
}
globalThis.window = { AudioContext:Audio };
initAudio();
const { ctx, film:filmOutput } = audioGraph();
let film;
beforeEach(() => {
  ctx.currentTime = 0;
  ctx.state = 'running';
  globalThis.fetch = async (url,{signal}) => {
    const name = url.pathname.split('/').at(-1);
    requests.push({ name, signal });
    return { ok:name in files, arrayBuffer:async () => name };
  };
});
afterEach(() => {
  film?.dispose();
  requests.length = starts.length = 0;
});

for (const video of [true,false]) {
  test('one music source across every live cut, video ' + (video ? 'enabled' : 'unavailable'), async () => {
    film = soundtrack(true);
    await setImmediate();
    assert.equal(starts.length,0);
    film.startScore();
    const music = score()[0];
    assert.equal(music.bus.bus,filmOutput);
    assert.equal(music.offset,0);
    const plan=[inserts[0], ...freeShots.flatMap(s=>[s,...inserts.filter(c=>c.after===s.name)])];
    for (const cut of plan) {
      if (!cut.duration) {
        let t=cut.start;
        while(t < cut.end) {
          film.sync(t);
          const step=Math.min(.05,cut.end-t);
          ctx.currentTime+=step;
          t+=step;
        }
        continue;
      }
      if (!video && cut.chapter != null) continue;
      film.pause();
      const start = ctx.currentTime;
      if (cut.name) {
        for (let elapsed=0;elapsed<cut.duration;elapsed+=.05) {
          ctx.currentTime = start + elapsed;
          film.syncInsert(cut.name,elapsed);
        }
      }
      ctx.currentTime = start + cut.duration;
    }
    assert.ok(Math.abs(ctx.currentTime - (openingLength - (video ? 0 : 17.7)))<.001);
    assert.equal(score().length,1);
    assert.equal(music.stopTime,undefined);
    assert.ok(music.loopEnd > openingLength);
    const levels = music.bus.gain.events.slice(1);
    assert.ok(levels.some(([level]) => level===.47));
    assert.ok(levels.every(([level]) => level>0));
    assert.ok(levels.at(-1)[0]<.05);
    assert.equal(fx().filter(s=>s.offset<10.2).length,1,'one pursuit, one collision');
    assert.equal(fx().filter(s=>s.offset>=10.5 && s.offset<15).length,1,'only one street shot');
    assert.ok(requests.every(r=>r.name in files));
    film.dispose();
    film.dispose();
    assert.equal(music.stopTime,0);
    assert.ok(!music.bus && requests.every(r=>r.signal.aborted));
  });
}

test('only tab pause can interrupt the music, even after the matched loop', async () => {
  film = soundtrack(true);
  film.startScore();
  film.startScore();
  await setImmediate();
  ctx.currentTime = 6.75;
  film.pause();
  assert.equal(score()[0].stopTime,undefined);
  film.pauseScore();
  film.pauseScore();
  assert.equal(score()[0].stopTime,0);
  ctx.currentTime += 20;
  film.resumeScore();
  film.resumeScore();
  assert.equal(score().length,2);
  assert.equal(score()[1].offset,6.75);
  ctx.currentTime += 83.25;
  film.pauseScore();
  film.resumeScore();
  assert.ok(Math.abs(score()[2].offset - 75.6)<.001);
});

test('late audio unlock waits for a visible film, skip cancels a late decode', async () => {
  ctx.state='suspended';
  film = soundtrack(true);
  film.startScore();
  await setImmediate();
  assert.equal(score().length,0);
  film.pauseScore();
  ctx.state='running';
  ctx.dispatchEvent(new Event('statechange'));
  assert.equal(score().length,0);
  film.resumeScore();
  assert.equal(score().length,1);
  film.dispose();
  film = soundtrack(true);
  film.startScore();
  film.dispose();
  assert.equal(film.pending(),false);
  await setImmediate();
  ctx.dispatchEvent(new Event('statechange'));
  assert.equal(score().length,1);
});

test('a late picture, dialogue seek and tab pause cannot repeat a gunshot or collision', async () => {
  film = soundtrack(true);
  film.startScore();
  await setImmediate();
  film.sync(byName.street.start);
  const street = fx()[0];
  ctx.currentTime = 4;
  film.sync(byName.street.start + 3.74);
  ctx.currentTime = 4.04;
  film.sync(byName.street.start + 3.78);
  assert.deepEqual(fx(),[street]);
  assert.equal(street.stopTime,undefined);
  film.pause();
  film.pauseScore();
  ctx.currentTime += 30;
  film.resumeScore();
  film.sync(byName.street.start + 3.78);
  assert.ok(fx()[1].offset >= 10.5 + 4.04);
  film.pause();
  film.syncInsert('pursuit',0);
  const pursuit = fx().at(-1);
  assert.equal(pursuit.offset,0);
  ctx.currentTime += 6.1;
  film.syncInsert('pursuit',5.82);
  assert.equal(fx().length,3);
  assert.equal(pursuit.stopTime,undefined);
  assert.equal(score().length,2);
});

test('a missing effects file cannot suppress music, dialogue or the next scene', async () => {
  const fetchTrack = globalThis.fetch;
  globalThis.fetch = (url,options) => url.pathname.endsWith('/akce.mp3')
    ? Promise.resolve({ ok:false }) : fetchTrack(url,options);
  film = soundtrack(true);
  film.startScore();
  await setImmediate();
  film.sync(byName.street.start);
  film.pause();
  film.syncInsert('pursuit',.01);
  film.sync(byName.terminal.start);
  assert.equal(fx().length,0);
  assert.equal(score().length,1);
  assert.equal(score()[0].stopTime,undefined);
  assert.equal(starts.at(-1).offset,byName.terminal.start);
});

test('the shortened crane and drill clips stop at the free edit before the hockey window', async () => {
  film = soundtrack(true);
  await setImmediate();
  film.sync(13.4);
  assert.equal(starts.at(-1).stopTime, 14.625-13.4);
  ctx.currentTime += 14.625-13.4;
  film.sync(16.64);
  const drill = starts.at(-1);
  assert.equal(drill.offset, byName.mason.start + .79);
  assert.ok(Math.abs(drill.stopTime-ctx.currentTime-1.85)<1e-6);
  ctx.currentTime += 1.85;
  film.pause();
  await setImmediate();
  film.syncInsert('hockey', 0);
  assert.equal(starts.at(-1).buffer.duration, files['hokej.mp3']);
});

test('hockey follows presented frames, resumes after a pause and yields to the three-second dinner dialogue', async () => {
  film = soundtrack(true);
  film.startScore();
  await setImmediate();
  film.sync(freeShots.find(s=>s.name==='mason').start);
  await setImmediate();
  film.pause();
  film.syncInsert('hockey', .03);
  const first = starts.at(-1);
  assert.equal(first.buffer.duration, files['hokej.mp3']);
  assert.equal(first.offset, .03);
  assert.equal(first.bus.bus, filmOutput);
  ctx.currentTime = 1.5;
  film.syncInsert('hockey', 1.2);
  assert.equal(starts.at(-1), first);
  assert.equal(score()[0].bus.gain.events.at(-1)[0], .47);
  film.pause();
  assert.equal(first.stopTime, 0);
  ctx.currentTime += 14;
  film.syncInsert('hockey', 1.24);
  const second = starts.at(-1);
  assert.ok(second.offset >= 1.53);
  assert.equal(second.offset + second.duration, 3);
  film.sync(byName.kitchen.start);
  assert.equal(second.stopTime, 0);
  assert.equal(starts.at(-1).offset, 0);
  assert.equal(starts.at(-1).buffer.duration, files['vecere.mp3']);
  assert.ok(Math.abs(starts.at(-1).stopTime - ctx.currentTime - 3) < 1e-8);
  film.pause();
  film.sync(byName.kitchen.start + 1.5);
  assert.equal(starts.at(-1).offset, 1.5);
  assert.equal(requests.filter(r => r.name === 'vecere.mp3').length, 1);
  assert.equal(requests.filter(r => r.name === 'hokej.mp3').length, 1);
  assert.equal(score().length, 1);
});

test('missing hockey audio never substitutes the pursuit or silences the family', async () => {
  const fetchTrack = globalThis.fetch;
  globalThis.fetch = (url,options) => url.pathname.endsWith('/hokej.mp3')
    ? Promise.resolve({ok:false}) : fetchTrack(url,options);
  film = soundtrack(true);
  await setImmediate();
  film.sync(freeShots.find(s=>s.name==='mason').start);
  film.pause();
  await setImmediate();
  film.syncInsert('hockey', .15);
  assert.equal(starts.length, 1);
  film.sync(byName.kitchen.start);
  assert.equal(starts.at(-1).offset, 0);
  assert.equal(starts.at(-1).buffer.duration, files['vecere.mp3']);
  film.pause();
  film.syncInsert('window', .05);
  assert.equal(fx().at(-1).offset, 20.05);
});

test('a missing dinner take keeps the call inside the three-second window', async () => {
  const fetchTrack = globalThis.fetch;
  globalThis.fetch = (url,options) => url.pathname.endsWith('/vecere.mp3')
    ? Promise.resolve({ok:false}) : fetchTrack(url,options);
  film = soundtrack(true);
  await setImmediate();
  film.syncInsert('hockey', .25);
  await setImmediate();
  film.sync(byName.kitchen.start);
  const call = starts.at(-1);
  assert.equal(call.buffer.duration, files['mesto.mp3']);
  assert.ok(call.offset < 8.18 && call.offset + 3 > 9.91 && call.offset + 3 < 10.2);
  assert.equal(call.stopTime, 3);
  film.pause();
  film.syncInsert('window', 0);
  assert.ok(Math.abs(fx().at(-1).duration - 2.4) < 1e-8);
});

test('the original short film keeps its one local dialogue file', async () => {
  film = soundtrack();
  await setImmediate();
  film.startScore?.();
  film.sync(2);
  assert.deepEqual(requests.map(r=>r.name),['mesto.mp3']);
  assert.equal(starts.length,1);
  assert.equal(starts[0].bus,filmOutput);
});

test('the mobile station effect ends before the last orbit while speech and score remain live',async()=>{
  film=soundtrack(true,true);
  film.prepareDialogue();
  await setImmediate();
  film.startScore();
  film.sync(2);
  await setImmediate();
  film.pause();
  film.syncInsert('station',.2);
  const station=fx().at(-1);
  assert.ok(station.bus);
  film.sync(byName.terminal.start+.03);
  assert.equal(station.bus,null);
  assert.equal(starts.at(-1).buffer.duration,files['mesto.mp3']);
  assert.equal(score().length,1);
  assert.equal(score()[0].stopTime,undefined);
  film.dispose();
});

test('mobile downloads all tracks but expands dialogue and live effects in separate phases', async t => {
  const decoded = [];
  t.mock.method(ctx, 'decodeAudioData', async file => {
    decoded.push(file);
    return {duration:files[file]};
  });
  film = soundtrack(true, true);
  await setImmediate();
  assert.equal(requests.length, 3);
  assert.deepEqual(decoded, ['mezi-mesty.mp3']);
  assert.equal(film.pending(true),false);
  assert.equal(film.pending(),true);
  film.prepareDialogue();
  await setImmediate();
  assert.deepEqual(decoded, ['mezi-mesty.mp3', 'mesto.mp3']);
  film.startScore();
  film.sync(.1);
  await setImmediate();
  assert.deepEqual(decoded, ['mezi-mesty.mp3', 'mesto.mp3']);
  film.sync(2);
  await setImmediate();
  assert.deepEqual(decoded.slice(2).sort(), ['akce.mp3', 'hokej.mp3', 'vecere.mp3']);
  film.syncInsert('island', .12);
  assert.equal(fx().at(-1).offset, 32.62);
  film.dispose();
  const skipped = soundtrack(true, true);
  await setImmediate();
  skipped.dispose();
  await setImmediate();
  assert.deepEqual(decoded.slice(5), ['mezi-mesty.mp3']);
});
