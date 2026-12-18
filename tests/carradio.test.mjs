import test from 'node:test';
import assert from 'node:assert/strict';
import { CarRadio, radioKey, STATIONS } from '../js/carradio.js';
import { placement, RANGE } from '../js/radiospeakers.js';

const car = { x: 0, z: 0 };
const dir = { x: 0, z: -1 };

function receiver(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const old = globalThis.Audio, streams = [];
  globalThis.Audio = class {
    constructor() { streams.push(this); }
    play() {
      assert.equal(this.crossOrigin, 'anonymous');
      assert.ok(this.src.startsWith('https://'));
      assert.equal(streams.filter(a => a.src).length, 1);
      return Promise.resolve();
    }
    pause() { this.paused = true; }
    removeAttribute(k) { delete this[k]; }
    load() { assert.ok(this.paused && !this.src); this.closed = true; }
  };
  const radio = new CarRadio(() => ({ ctx: { state: 'running' } }), false, (_, stream) => ({
    hasSignal() { return !stream.silent; },
    level(g) { stream.volume = g; },
    place(p) { stream.at = p; },
    dispose() { stream.disposed = true; },
  }));
  t.after(() => {
    radio.stop(true);
    if (old) globalThis.Audio = old;
    else delete globalThis.Audio;
  });
  return { radio, streams, tick: ms => t.mock.timers.tick(ms) };
}

test('no streaming on entry, power releases the only stream even if a late event arrives', t => {
  const { radio, streams, tick } = receiver(t);
  radio.frame(car, true, car, car, dir, 0);
  radio.command(null, 'power');
  radio.command(car, 'up');
  assert.equal(streams.length, 0);
  radio.command(car, 'power');
  const a = streams[0];
  a.onplaying();
  assert.equal(a.volume, .65);
  radio.command(car, 'power');
  assert.equal(a.volume, 0);
  a.onplaying();
  a.onerror();
  tick(100);
  assert.ok(a.closed && a.disposed);
  tick(90000);
  assert.equal(radio.status, 'off');
  assert.equal(streams.length, 1);
});

test('power starts Fajn rádio, one step tunes Evropa 2, and the presets wrap both ways', t => {
  const { radio, streams, tick } = receiver(t);
  radio.command(car, 'power');
  assert.equal(radio.station.name, 'Fajn rádio');
  assert.equal(streams[0].src, 'https://ice.abradio.cz/fajn128.mp3');
  radio.command(car, 'next');
  tick(100);
  assert.equal(radio.station.name, 'Evropa 2');
  assert.equal(streams[1].src, 'https://playerservices.streamtheworld.com/api/livestream-redirect/EVROPA2.mp3');
  for (const name of ['OOC Radio', 'OME Radio', 'Fajn rádio']) {
    radio.command(car, 'next');
    tick(100);
    assert.equal(radio.station.name, name);
  }
  radio.command(car, 'prev');
  tick(100);
  assert.equal(radio.station.name, 'OME Radio');
});

test('rapid station changes coalesce and cannot wake an old decoder', t => {
  const { radio, streams, tick } = receiver(t);
  radio.command(car, 'power');
  const first = streams[0], late = first.onended;
  first.onplaying();
  for (const key of ['next', 'prev', 'prev']) radio.command(car, key);
  assert.equal(first.volume, 0);
  tick(100);
  assert.ok(first.closed);
  assert.equal(streams.length, 2);
  assert.equal(streams[1].src, STATIONS.at(-1).url);
  streams[1].onplaying();
  late();
  assert.equal(radio.status, 'live');
  for (let i = 0; i < 30; i++) radio.command(car, 'down');
  assert.equal(streams[1].volume, 0);
  for (let i = 0; i < 30; i++) radio.command(car, 'up');
  assert.equal(streams[1].volume, 1);
});

test('errors and stalls reopen the live URL, never a seek or a second stream', t => {
  const { radio, streams, tick } = receiver(t);
  radio.command(car, 'power');
  streams[0].onerror();
  assert.equal(radio.status, 'retry');
  tick(2001);
  assert.equal(streams.length, 2);
  const a = streams.at(-1);
  a.onplaying();
  a.currentTime = 7;
  a.ontimeupdate();
  a.onwaiting();
  tick(8001);
  assert.ok(a.closed);
  tick(2001);
  assert.equal(streams[2].src, radio.station.url);
  radio.network(true);
  assert.ok(streams[2].closed);
  tick(90000);
  assert.equal(streams.length, 3);
  radio.network(false);
  assert.equal(streams.length, 4);
  radio.visibility(true);
  assert.ok(streams.at(-1).closed);
  radio.visibility(false);
  assert.equal(streams.length, 5);
  tick(15001);
  assert.equal(radio.status, 'retry');
  radio.stop();
  tick(90000);
  assert.equal(streams.length, 5);
});

test('a running decoder with dead air offers tuning and detects the return of sound upstream of mute', t => {
  const { radio, streams } = receiver(t);
  radio.command(car, 'power');
  const a = streams[0];
  a.onplaying();
  a.silent = true;
  a.currentTime = 7;
  a.ontimeupdate();
  assert.equal(radio.status, 'silent');
  for (let i = 0; i < 15; i++) radio.command(car, 'down');
  a.silent = false;
  a.currentTime = 8;
  a.ontimeupdate();
  assert.equal(radio.status, 'live');
  assert.equal(a.volume, 0);
  assert.equal(streams.length, 1);
});

test('autoplay rejection waits for a new gesture and never reports live', async t => {
  const { radio, streams, tick } = receiver(t);
  const play = Audio.prototype.play;
  Audio.prototype.play = () => Promise.reject(new DOMException('gesture', 'NotAllowedError'));
  radio.command(car, 'power');
  await Promise.resolve();
  tick(60000);
  assert.equal(radio.status, 'blocked');
  assert.ok(streams[0].disposed);
  Audio.prototype.play = play;
  radio.command(car, 'power');
  streams[1].onplaying();
  assert.equal(radio.status, 'live');
});

test('leaving the seat keeps the sound at the car, walking away and changing cars release it', t => {
  const { radio, streams } = receiver(t);
  radio.command(car, 'power');
  streams[0].onplaying();
  radio.frame(null, false, car, { x: 2, z: 0 }, dir, 0);
  assert.ok(streams[0].at.pan < 0);
  radio.frame(car, true, car, car, dir, 0);
  assert.equal(streams[0].at.cabin, 1);
  assert.equal(streams.length, 1);
  radio.frame(null, false, car, { x: RANGE, z: 0 }, dir, 0);
  assert.ok(streams[0].closed);
  radio.frame(car, false, car, car, dir, 0);
  assert.equal(streams.length, 2);
  radio.frame({ ...car }, false, car, car, dir, 0);
  assert.ok(streams[1].disposed);
  assert.equal(radio.car, null);
});

test('doors, bearing, distance and camera determine the speaker paths', () => {
  const at = (x, door = 0) => placement(car, null, false, { x, z: 0 }, dir, door);
  const inside = placement(car, car, true, car, dir, 0);
  const chase = placement(car, car, false, { x: 0, z: 5 }, dir, 0);
  assert.equal(inside.outside, 0);
  assert.equal(chase.cabin, 0);
  assert.ok(inside.cabin > chase.outside && chase.outside > at(2).outside);
  assert.ok(at(2, 1).outside > at(2).outside && at(2, 1).cutoff > at(2).cutoff);
  assert.equal(at(-2).pan, -at(2).pan);
  assert.ok(at(2).outside > at(8).outside);
  assert.equal(at(RANGE).outside, 0);
});

test('radio keys leave steering, zoom, typing and modifiers alone', () => {
  for (const code of ['KeyW', 'KeyH', 'KeyC', 'ArrowUp', 'ArrowLeft', 'KeyE']) assert.equal(radioKey({ code }), undefined);
  for (const prop of ['ctrlKey', 'metaKey', 'altKey', 'defaultPrevented', 'isComposing']) {
    assert.equal(radioKey({ code: 'Equal', [prop]: true }), undefined);
  }
  assert.equal(radioKey({ code: 'KeyR', target: { tagName: 'INPUT' } }), undefined);
  assert.equal(radioKey({ code: 'KeyR', repeat: true }), undefined);
  assert.equal(radioKey({ code: 'Period' }), 'next');
  assert.equal(radioKey({ code: 'Comma' }), 'prev');
  assert.equal(radioKey({ code: 'Digit1', key: '+' }), 'up');
  assert.equal(radioKey({ code: 'Slash', key: '-', repeat: true }), 'down');
});
