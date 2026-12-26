import test from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { Chatter, voiceOf } from '../js/chatter.js';
import { CARJACK_LINES, allClips, clipId } from '../js/chatterlines.js';
import { DIALOGUES, SPEECH, dialoguesFor, fitsScene, inPardubice } from '../js/chatter-dialogues.js';
import { climate } from '../js/climate.js';
import { setDevTime, resetDevTime } from '../js/worldclock.js';
import { PROP } from '../js/pedprops.js';

const ped = (pid, arch = 'm30', x = 0) => ({ pid, arch, x, z: 0, state: 'walk',
  mesh: { parent: {}, position: { x, y: 0, z: 0 } } });

test('every exchange fits both actors and has the actual MP3s for every possible pairing', () => {
  const files = new Set(allClips().map(c => c.file));
  const checked = new Set();
  function check(line, v) {
    const file = clipId(line.id, v.cast);
    assert.ok(files.has(file), file);
    if (!checked.has(file)) {
      assert.ok(statSync(new URL('../public/assets/voices/' + file + '.mp3', import.meta.url)).size > 1024, file);
      checked.add(file);
    }
  }
  const found = new Set();
  const cast = ['m30', 'm60', 'f30', 'f60'].map(arch => voiceOf(1, arch));
  for (const a of cast) {
    for (const line of CARJACK_LINES[a.cast]) check(line, a);
    for (const b of cast) {
      const pairs = dialoguesFor(a, b);
      assert.ok(pairs.length >= 10);
      for (const { first, turns } of pairs) {
        found.add(turns);
        turns.forEach((line, i) => {
          assert.equal(SPEECH.get(line.id), line);
          const v = (first + i) % 2 ? b : a;
          assert.ok(line.g === 'a' || line.g === v.arch[0], line.id);
          check(line, v);
        });
      }
    }
  }
  assert.equal(found.size, DIALOGUES.length);
  assert.ok(found.size >= 38);
});

test('place, weather, hour, grammar and vehicle type keep remarks in context', t => {
  const old = { ...climate };
  t.after(() => Object.assign(climate, old));
  const fits = (id, when = 'morning', here = true, actor) => fitsScene(SPEECH.get(id), when, here, actor);
  assert.ok(inPardubice({ x: 0, z: 0 }));
  assert.ok(!inPardubice({ x: -95000, z: 0 }));
  assert.ok(!fits('pardubice_machonka_prujezd', 'morning', false));
  assert.ok(!fits('weather_noon_obed_hlad'));
  assert.ok(fits('weather_noon_obed_hlad', 'noon'));
  assert.ok(!fits('conv_street_par_z_hospody_0'));
  assert.ok(fits('conv_street_par_z_hospody_0', 'night'));
  assert.ok(!fits('driver_bus_dubina', 'morning', true, { kind: 'fabia' }));
  assert.ok(fits('driver_bus_dubina', 'morning', true, { kind: 'trolleybus' }));
  for (const id of ['phone_faktura_streda', 'idle_lottery_dream']) assert.equal(SPEECH.get(id).g, 'm');
  Object.assign(climate, { rain: 0, fog: 0, snow: 0, flakes: 0 });
  for (const id of ['idle_rain_again', 'conv_street_pocasi_predpoved_0', 'idle_fog', 'idle_cold_bite']) {
    assert.ok(!fits(id));
  }
  Object.assign(climate, { rain: .8, fog: .9, snow: .7 });
  for (const id of ['idle_rain_again', 'conv_street_pocasi_predpoved_0', 'idle_fog', 'idle_cold_bite']) {
    assert.ok(fits(id));
  }
});

test('two different recordings of the same words share a cooldown', () => {
  const ch = new Chatter();
  for (const [first, second] of [['horn_startled_woman', 'bump_lekla_jsem_se'],
    ['witness_saw_that', 'conv_event_bouracka_krizovatka_0'],
    ['weather_morning_trolejbus_ujel', 'idle_trolley_missed']]) {
    const l = SPEECH.get(first);
    ch._utter(ped(1), null, first, l.text, l.mood, voiceOf(1, 'f30'), 2);
    assert.ok(ch._tooSoon(second));
    ch._t += 46;
    assert.ok(!ch._tooSoon(second));
  }
});

function begin(reverse = false) {
  const a = ped(2, 'f30'), b = ped(9, 'm60', 1);
  const ch = new Chatter(null, { peds: { peds: [a, b] } });
  ch.voiceOn = false;
  for (let bucket = 0; bucket < 100; bucket++) {
    ch._t = bucket * 30;
    if (ch._startConv(reverse ? b : a, reverse ? a : b)) return { ch, a, b };
  }
  assert.fail('could not start a scene');
}

test('reversing the street array keeps both replies and speakers, and voices alternate', t => {
  setDevTime(12, 0);
  t.after(resetDevTime);
  const run = reverse => {
    const { ch } = begin(reverse);
    for (let i = 0; i < 6; i++) ch._runConvs(5);
    assert.ok(ch._live.length >= 2);
    assert.equal(ch._convs.length, 0);
    return ch._live.map(({ id, text, ped }, i) => {
      const l = SPEECH.get(id);
      assert.equal(text, l.text);
      assert.ok(l.g === 'a' || l.g === ped.arch[0]);
      if (i > 0) assert.notEqual(ch._live[i - 1].ped, ped);
      return [id, ped.pid];
    });
  };
  assert.deepEqual(run(false), run(true));
});

test('the pair falls silent when they part, flee, die, leave or take a call', () => {
  for (const change of [{ x: 12 }, { calm: 5 }, { dead: true }, { free: 1 }, { prop: PROP.PHONE }]) {
    const { ch, b } = begin();
    ch._runConvs(.25);
    assert.equal(ch._live.length, 1);
    Object.assign(b, change);
    ch._runConvs(5);
    assert.equal(ch._convs.length, 0);
    assert.equal(ch._live.length, 1);
  }
});

test('a caller speaks into the phone while other pedestrians avoid telephone monologues', () => {
  for (const prop of [PROP.PHONE, PROP.BAG]) {
    const p = { ...ped(71), prop };
    const ch = new Chatter(null, { peds: { peds: [p] } });
    for (let i = 0; i < 100 && !ch._live.length; i++) {
      ch._t = i * 8;
      ch._ambient(10);
    }
    assert.equal(ch._live.length, 1);
    assert.equal(SPEECH.get(ch._live[0].id).cat === 'phone', prop === PROP.PHONE);
  }
});

test('shared speech checks the actual driver, the recorded turn and repeated packets', () => {
  const actor = ped(8, 'f30'), car = { ...ped(5), ai: { seed: 5 } };
  car.mesh.userData = { carState: { born: { dKey: '@civ1' } } };
  const ch = new Chatter(null, { peds: { _pool: new Map([['a', { gen: 1, body: actor }]]) } });
  ch.share({ publish: true }, { _liveTrips: new Map([['b', { gen: 1, seed: 5, car }]]) });
  ch.hear([[0, 'a', 1, 'conv_street_dynamo_zapas_1'], [1, 'b', 1, 'driver_zelena_modra'],
    [0, 'a', 1, 'driver_zblaznil'], [1, 'b', 1, 'carjack_moje_auto']]);
  assert.equal(ch._live.length, 0);
  const valid = [[0, 'a', 1, 'conv_street_babicky_ceny_0'], [1, 'b', 1, 'driver_zblaznil']];
  ch.hear(valid);
  assert.equal(ch._live.length, 2);
  assert.deepEqual(ch.pending, []);
  ch._step(7);
  ch.hear(valid);
  assert.equal(ch._live.length, 0);
});

test('a protest can lead to one police warning on recovery, only if still close and alive', () => {
  for (const change of [{}, { dead: true }, { x: 30 }, { mesh: null }]) {
    const ch = new Chatter();
    const p = { ...ped(12, 'f30'), state: 'rag' };
    for (const l of CARJACK_LINES.f2) if (l.id !== 'carjack_nechte_me') ch._lineAt.set(l.id, ch._t - 60);
    assert.equal(ch.carjack(p).id, 'carjack_nechte_me');
    ch._step(4);
    ch._replyOnEscape();
    assert.equal(ch._live.length, 0);
    Object.assign(p, { state: 'walk' }, change);
    ch._replyOnEscape();
    assert.equal(ch._driverReply, null);
    if (Object.keys(change).length) assert.equal(ch._live.length, 0);
    else assert.equal(ch._live[0].id, 'near_miss_policie');
  }
});
