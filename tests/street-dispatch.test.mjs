import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MPEGDecoder } from 'mpg123-decoder';
import { StreetDispatch } from '../js/street-dispatch.js';
import { StreetRadio } from '../js/police-radio/street.js';
import { clips } from '../js/police-radio/clips.js';

function street(draw = .7, multiplayer = false) {
  const traffic = {
    patrols: new Set(), patrolP: .7, maxCars: 120,
    nearestPatrol(x, z, r, working) {
      return [...this.patrols].find(c => working(c) && Math.hypot(c.x-x, c.z-z) < r);
    },
  };
  const ambulance = {
    units: [], ambientRunActive: false, visits: [],
    startAmbientRun(x, z) {
      this.visits.push([x, z]);
      return this.ambientRunActive = true;
    },
    cancelAmbientRun() { this.ambientRunActive = false; },
  };
  const pursuit = {
    active: false, calls: 0, canStart: true, steps: 0,
    start() { this.calls++; return this.active = this.canStart; },
    update() { this.steps++; },
    clear(now) { this.active = false; this.immediate = now; },
  };
  const sound = {
    warmed: [], played: [], ready: true,
    warmSounds(names) { this.warmed.push(...names); },
    cachedSound(name) { return this.ready && name; },
    play(car, name) {
      const voice = { car, name, update() { this.x = car.x; }, stop() { this.stopped = true; } };
      this.played.push(voice);
      return voice;
    },
  };
  const settings = { volume: .8, chatVoice: true };
  const radio = new StreetRadio(() => 0, sound);
  const dispatch = new StreetDispatch({ traffic, ambulance, pursuit, multiplayer, random: () => draw, radio });
  const step = (dt = .15, available = true, urgent = false) =>
    dispatch.update(dt, { x: 0, z: 2 }, settings, available, urgent);
  return { traffic, ambulance, pursuit, sound, dispatch, step, settings };
}

test('only quiet play time counts, with several minutes between successful runs', () => {
  const { step, ambulance, dispatch, pursuit } = street(.5);
  step(600, false);
  step(600, true, true);
  step(127);
  assert.equal(ambulance.visits.length, 0);
  step(1);
  assert.deepEqual(ambulance.visits, [[0, 2]]);
  step(300);
  assert.equal(dispatch.delay, 240);
  assert.equal(pursuit.calls, 0);
  ambulance.ambientRunActive = false;
  step(239);
  assert.equal(ambulance.visits.length, 1);
  step(2);
  assert.equal(ambulance.visits.length, 2);
  step(.1, true, true);
  assert.equal(ambulance.ambientRunActive, false);
});

test('a pursuit waits for traffic, stays exclusive and yields to a real incident', () => {
  const { step, pursuit, ambulance, dispatch } = street(0);
  pursuit.canStart = false;
  step(75);
  for (let i=0; i<90; i++) step(1/30);
  assert.equal(pursuit.calls, 1);
  pursuit.canStart = true;
  step(1.1);
  assert.equal(pursuit.active, true);
  step(1);
  assert.equal(pursuit.steps, 1);
  assert.equal(dispatch.delay, 150);
  step(.1, true, true);
  assert.equal(pursuit.active, false);
  assert.equal(ambulance.visits.length, 0);
  step(160);
  dispatch.stop(true);
  assert.equal(pursuit.immediate, true);
});

test('no pursuit or rescue is forced on an unsuitable street', () => {
  const { step, pursuit, ambulance, dispatch } = street(0);
  pursuit.canStart = false;
  step(75);
  for (let i=0; i<7; i++) step(4);
  assert.equal(pursuit.calls, 8);
  assert.equal(dispatch.attempts, 0);
  step(59);
  assert.equal(pursuit.calls, 8);
  assert.equal(ambulance.visits.length, 0);
});

test('a real rescue, disabled traffic and multiplayer keep the extra vehicles out', () => {
  for (const draw of [0, .8]) for (const reason of ['rescue', 'traffic', 'room']) {
    const { step, pursuit, traffic, ambulance } = street(draw, reason === 'room');
    if (reason === 'rescue') ambulance.units.push({ onCall: true });
    if (reason === 'traffic') traffic.maxCars = 0;
    step(400);
    assert.equal(pursuit.calls + ambulance.visits.length, 0);
  }
  const { step, traffic, ambulance, pursuit } = street(0);
  traffic.patrolP = 0;
  step(120);
  assert.equal(pursuit.calls, 0);
  assert.equal(ambulance.visits.length, 1);
});

test('a radio follows its source, never speaks for a removed car or loops beside a parked player', () => {
  const { traffic, sound, step } = street(.7, true);
  const car = { x: 63, z: 2, ai: {} };
  traffic.patrols.add(car);
  step();
  assert.equal(sound.warmed.length, 0);
  car.x = 52;
  step();
  assert.equal(sound.warmed.length, 1);
  assert.equal(sound.played.length, 0);
  sound.ready = false;
  car.x = 8;
  step();
  traffic.patrols.delete(car);
  sound.ready = true;
  step();
  assert.equal(sound.played.length, 0);
  traffic.patrols.add(car);
  step();
  const voice = sound.played[0];
  assert.equal(voice.x, 8);
  car.x = -6;
  step();
  assert.equal(voice.x, -6);
  voice.done = true;
  step(70);
  step();
  assert.equal(sound.played.length, 1);
  car.x = -70;
  step();
  car.x = 20;
  step();
  assert.equal(sound.played.length, 2);
  assert.notEqual(sound.played[1].name, voice.name);
  traffic.patrols.clear();
  step();
  assert.equal(sound.played[1].stopped, true);
});

test('a stolen, abandoned or disabled patrol has no crew to transmit', () => {
  const { traffic, sound, step } = street(.7, true);
  for (const flags of [{ stolen:true }, { _driverIn:false }, { driver:{ dead:true } },
      { damage:1 }, { ai:null }, { mesh:{ visible:false } }]) {
    const car = { x:9, z:2, ai:{}, ...flags };
    traffic.patrols.add(car);
    step();
    traffic.patrols.delete(car);
  }
  assert.deepEqual(sound.warmed, []);
  const car = { x:7, z:2, ai:{} };
  traffic.patrols.add(car);
  step();
  assert.equal(sound.played.length, 1);
  car.stolen = true;
  step();
  assert.equal(sound.played[0].stopped, true);
});

test('chase chatter stays with its own police car and stops for a spoken order or mute', () => {
  for (const reason of ['talking', 'voice', 'volume', 'wanted', 'police']) {
    const { pursuit, sound, settings, step, traffic } = street(0);
    pursuit.active = true;
    pursuit.patrol = { x: 10, z: 2, pursuit: {} };
    pursuit.phase = 'chasing';
    step();
    assert.equal(sound.played[0].name, 'patrol/run2');
    if (reason === 'talking') pursuit.phase = 'talking';
    if (reason === 'voice') settings.chatVoice = false;
    if (reason === 'volume') settings.volume = 0;
    if (reason === 'police') traffic.patrolP = 0;
    step(.1, true, reason === 'wanted');
    assert.equal(sound.played[0].stopped, true);
  }
});

test('passing patrols use short, audible takes cut from the Czech dispatch voices', async () => {
  const decoder = new MPEGDecoder();
  await decoder.ready;
  try {
    for (const key of ['ack1','ack2','specialOther','alertOther','check2','run2','track1','aid2','helpAck']) {
      const data = readFileSync(new URL('../public/assets/sounds/patrol/' + key + '.mp3', import.meta.url));
      const { channelData, sampleRate, errors } = decoder.decode(data);
      assert.deepEqual(errors, []);
      const samples = channelData[0];
      assert.ok(Math.abs(samples.length / sampleRate - clips[key][1] / 1000) < .1, key);
      assert.ok(samples.some(s => Math.abs(s) > .05), key);
      await decoder.reset();
    }
  } finally { decoder.free(); }
});
