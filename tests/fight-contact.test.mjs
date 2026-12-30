import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { register } from 'node:module';
import { MPEGDecoder } from 'mpg123-decoder';
import { Combat, MOVES } from '../js/combat.js';
import { CUTS } from '../js/fight-cuts.js';
import { fightSfx, fightVoice, FIGHT_SOUNDS } from '../js/fightsfx.js';
import { takePicker } from '../js/fight-bank.js';
import { Chatter } from '../js/chatter.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { FootCombat } = await import('../js/foot-combat.js');
const { hearShot } = await import('../js/room-combat.js');

function record() {
  const calls = [], warmed = [], chatter = { voiceOn: true };
  const bank = {
    now: 0, clock() { return this.now; },
    warm(key) { warmed.push(key); },
    speaking: () => false,
    play(key, group, gain, point, range) {
      assert.ok(CUTS[key][group]);
      calls.push({ key, group, gain, point, range, time: this.now });
      return .6;
    },
  };
  return { calls, warmed, bank, chatter, sound: fightSfx(null, chatter, bank, () => .15) };
}

function arena() {
  const people = [], hits = [], poses = [], swings = [];
  const player = { pos: { x: 0, z: 0 }, heading: 0, y: 1,
    _cit: { avatar: { sex: 'f' }, act(role, t) { poses.push([role,t]); return 1; } } };
  const peds = {
    peds: people,
    nearest(x, z, r, want) { return people.find(p => Math.hypot(p.x - x, p.z - z) < r && want(p)); },
    hurt(p, b) { hits.push({ ...b }); p.hp -= b.dmg; if (b.down) p.state = 'ko'; return true; },
    handBack(p) { p.state = 'walk'; },
  };
  function add(z = -1) {
    const p = { x: 0, z, heading: Math.PI, hp: 100, state: 'walk', arch: 'm30',
      mesh: { position: { y: 1 } }, animate() {}, cit: { act() {}, actDur: () => .78 } };
    people.push(p);
    return p;
  }
  const c = new Combat({ peds });
  const r = record();
  c.sfx = c.crowd.sfx = r.sound;
  c.onSwing(m => swings.push(m));
  function step(dt, opts) {
    r.bank.now += dt;
    c.update(dt, { player, ...opts });
    player.combatPose?.();
  }
  step(.01);
  return { ...r, c, player, step, hits, poses, swings, add };
}

test('every take in every MP3 is reachable once per shuffle, without immediate repeats', () => {
  const pick = takePicker(() => .34);
  let count = 0;
  for (const [key, groups] of Object.entries(CUTS)) {
    assert.ok(FIGHT_SOUNDS.includes('fists/' + key));
    assert.ok(statSync(new URL('../public/assets/sounds/fists/' + key + '.mp3', import.meta.url)).size > 10000);
    let at = 0;
    for (const marks of Object.values(groups)) {
      assert.equal(marks[0], at);
      for (const t of marks.slice(1)) {
        assert.ok(t > at + 60 && t < at + 1800);
        at = t;
      }
      const n = marks.length - 1;
      count += n;
      const draw = Array.from({ length: n * 2 }, () => pick(marks));
      assert.equal(new Set(draw.slice(0,n)).size, n);
      assert.equal(new Set(draw.slice(n)).size, n);
      assert.notEqual(draw[n-1], draw[n]);
    }
  }
  assert.equal(count, 209);
});

test('decoded impacts start within 10 ms and leave a quiet gap before the next cut', async () => {
  const decoder = new MPEGDecoder();
  await decoder.ready;
  try {
    const file = new URL('../public/assets/sounds/fists/contact.mp3', import.meta.url);
    const { channelData, sampleRate, errors } = decoder.decode(readFileSync(file));
    assert.deepEqual(errors, []);
    const samples = ms => Math.round(ms * sampleRate / 1000);
    const data = channelData[0];
    for (const [key, marks] of Object.entries(CUTS.contact)) {
      for (let i = 1; i < marks.length; i++) {
        const clip = data.subarray(samples(marks[i-1]), samples(marks[i]));
        const label = key + '/' + i;
        const peak = clip.reduce((p, x) => Math.max(p, Math.abs(x)), 0);
        assert.ok(peak > .3 && peak < 1, label + ' peak');
        assert.ok(clip.subarray(0, samples(10)).some(x => Math.abs(x) > peak * .2), label + ' attack');
        assert.ok(clip.subarray(-samples(5)).every(x => Math.abs(x) < .02), label + ' tail');
      }
    }
  } finally {
    decoder.free();
  }
});

test('only the contact bank is requested ahead of the first swing, once hands are free', () => {
  const { sound, warmed } = record();
  sound.update(null);
  assert.deepEqual(warmed, []);
  sound.update({});
  sound.update({});
  assert.deepEqual(warmed, ['contact']);
});

test('one swish before contact, one hit even if the whole hook window passes between frames', () => {
  const { c, add, calls, hits, step, swings } = arena();
  const p = add();
  c.strike('heavy');
  step(.12);
  assert.equal(hits.length, 0);
  assert.equal(calls.filter(v => v.group === 'air').length, 1);
  step(.21);
  step(.04);
  assert.equal(hits.length, 1);
  assert.equal(p.hp, 68);
  assert.deepEqual(swings, ['hook']);
  assert.deepEqual(calls.filter(v => v.key === 'contact').map(v => v.group), ['hook']);
  step(.21);
  step(.22);
  step(.21);
  step(.24);
  assert.equal(calls.filter(v => v.group === 'floor').length, 1);
});

test('missing once stays a miss, an interrupted wind-up emits no late contact or stale cross', () => {
  const { c, add, calls, step, hits, swings } = arena();
  c.strike();
  step(.05);
  step(.2);
  step(.03);
  add();
  step(.2);
  assert.ok(calls.some(v => v.group === 'whiff'));
  assert.ok(!calls.some(v => v.key === 'contact'));
  step(.2);
  c.strike();
  step(.02);
  c.takeHit(5, 0, -1);
  step(.2); step(.13);
  c.strike();
  assert.deepEqual(swings, ['jab','cross','jab']);
  assert.equal(hits.length, 0);
});

test('one rapid tap per link survives a frame crossing the chain deadline', () => {
  const { c, add, hits, step, swings, calls } = arena();
  add();
  c.strike();
  step(.09); c.strike(); step(.21);
  step(.08); c.strike(); step(.24); step(.10);
  step(.23);
  assert.deepEqual(swings, ['jab','cross','hook']);
  assert.deepEqual(hits.map(b => b.dmg), [12,16,32]);
  assert.deepEqual(calls.filter(v => v.key === 'contact').map(v => v.group), swings);
});

test('incoming blows play a single matching impact at the player even with voices off', () => {
  const { c, calls, chatter, player } = arena();
  chatter.voiceOn = false;
  for (const move of [MOVES.jab, MOVES.cross, MOVES.hook]) c.takeHit(8, 0, -1, false, move);
  assert.deepEqual(calls.map(v => v.group), ['jab', 'cross', 'hook']);
  assert.ok(calls.every(v => v.point.x === player.pos.x && v.point.z === player.pos.z));
  assert.ok(calls[0].gain < calls[1].gain && calls[1].gain < calls[2].gain);
});

test('guard visibly yields, blocks the voice of pain and enables one counter', () => {
  const { c, add, step, poses, calls, hits } = arena();
  add();
  step(.03, { block: true });
  assert.equal(c.takeHit(9, 0, -1).dmg, 0);
  step(.08, { block: true });
  assert.ok(poses.some(([role,t]) => role === 'fightHook' && t > .04));
  assert.equal(calls.filter(v => v.key === 'contact')[0].group, 'guard');
  assert.ok(!calls.some(v => v.group === 'pain'));
  step(.02);
  c.strike(); step(.17);
  assert.equal(hits[0].dmg, 28);
  assert.equal(c.counterUntil, 0);
});

test('a standing brawler in reach takes priority over an overlapping prone target', () => {
  const { c, add, step } = arena();
  const floor = add(-.7);
  Object.assign(floor, { state: 'ko', prone: true });
  const opponent = add();
  opponent.state = 'brawl';
  const r = c.crowd._rec(opponent);
  Object.assign(r, { mode: 'brawl', response: 'fight', hitAt: c.now, nextPunch: 4 });
  c.strike();
  step(.16);
  assert.equal(opponent.hp, 88);
  assert.equal(floor.hp, 100);
});

test('a door takes the only impact, its remote effect spends no second hit', () => {
  const { c, add, player, calls, hits, step } = arena();
  add();
  let damage = 0, fx = 0;
  const events = [];
  const door = { kind: 'door', distance: .45, point: { x: 0, y: 2.4, z: -.45 } };
  const world = { interiors: {
    traceImpact() { return door; },
    applyImpact(p, action) { damage += action.damage; },
  } };
  const foot = c.impacts = Object.assign(Object.create(FootCombat.prototype), {
    world, combat: c, cars: () => [], stats: { blows: 0 }, hud: { feedback() {} },
    fx: { impact() { fx++; } }, emit: e => events.push(e),
  });
  c.strike();
  step(.15); step(.1);
  assert.equal(damage, 25);
  assert.equal(fx, 1);
  assert.equal(hits.length, 0);
  assert.equal(calls.filter(v => v.key === 'contact').length, 0);
  assert.equal(events.length, 1);
  hearShot(events[0], { x: 0, z: 0 }, foot, player);
  assert.equal(fx, 2);
  assert.equal(damage, 25);
  assert.equal(events.length, 1);
});

test('the body overrides stale sex data, speech alternates spatially and respects voice settings', () => {
  const { bank, sound, chatter, calls } = record();
  const hero = { pos: { x: 4, z: 3 }, y: 0, _cit: { avatar: { sex: 'f' } }, look: { archetype: 'm30' } };
  const ped = { x: 5, z: 2, arch: 'f30', cit: { arch: { sex: 'm' } } };
  assert.equal(fightVoice(hero, true), 'f1');
  assert.equal(fightVoice(ped, false), 'm2');
  sound.swing(MOVES.cross, hero, true);
  sound.hit(MOVES.jab, ped, false);
  assert.deepEqual(calls.filter(v => v.group === 'attack').map(v => v.key), ['f1']);
  assert.equal(calls.filter(v => v.key === 'm2').length, 0);
  bank.now = 4;
  sound.hit(MOVES.jab, ped, false);
  assert.equal(calls.at(-1).group, 'reply');
  assert.equal(calls.at(-1).point.x, 5);
  hero._cit.avatar.sex = 'm';
  bank.now = 8;
  sound.swing(MOVES.hook, hero, true);
  assert.equal(calls.at(-1).key, 'm1');
  chatter.voiceOn = false;
  bank.now = 12;
  sound.hit(MOVES.hook, ped, false);
  assert.equal(calls.at(-1).key, 'contact');
  chatter.voiceOn = true;
  bank.speaking = () => true;
  sound.swing(MOVES.hook, hero, true);
  assert.equal(calls.at(-1).key, 'motion');
});

test('a fist does not also trigger car accident dialogue', () => {
  const chatter = new Chatter(null);
  let witnessed = 0;
  chatter._witness = () => witnessed++;
  chatter.pedHit({ by: 'fist' }, 8);
  assert.equal(witnessed, 0);
  chatter.pedHit({ by: {} }, 8);
  assert.equal(witnessed, 1);
});

test('a contact window already sampled as empty cannot hit a late arrival', () => {
  const { c, add, step, hits } = arena();
  c.strike();
  step(.17);
  add();
  step(.19);
  assert.equal(hits.length, 0);
});

test('changing the body keeps the fist and voice on the new rig', () => {
  const { c, step, player, calls } = arena();
  step(.05, { block: true });
  const next = [];
  player._cit = { avatar: { sex: 'm' }, act(role) { next.push(role); return 1; } };
  step(.03);
  c.strike('heavy');
  step(.14);
  assert.equal(next.at(-1), 'fightHook');
  assert.equal(calls.find(v => v.group === 'attack').key, 'm1');
});

test('all banks have gameplay triggers, including exertion, landing and recovery', () => {
  const used = new Set();
  const r = record();
  const actor = { x: 2, z: 1, arch: 'm30' };
  for (const self of [true, false]) for (const arch of ['m30', 'f30']) {
    actor.arch = arch;
    for (const move of Object.values(MOVES)) {
      r.bank.now += 8;
      r.sound.windup(move, actor, self);
      r.sound.swing(move, actor, self);
      r.bank.now += 8;
      r.sound.hit(move, actor, self);
    }
    r.bank.now += 8;
    r.sound.block(actor, false, self);
    r.bank.now += 8;
    r.sound.block(actor, true, self);
    r.bank.now += 8;
    if (self) {
      for (let i = 0; i < 3; i++) {
        r.sound.swing(MOVES.jab, actor, true);
        r.bank.now += .42;
      }
      r.bank.now += .55;
      r.sound.update(actor);
    } else r.sound.recover(actor);
    r.sound.fall(actor.x, actor.z);
  }
  for (const v of r.calls) used.add(v.key + '/' + v.group);
  for (const [k, groups] of Object.entries(CUTS)) {
    for (const g of Object.keys(groups)) assert.ok(used.has(k + '/' + g), k + '/' + g);
  }
});

test('brawler cannot reach a player on a different floor', () => {
  const { add, c, step, calls } = arena();
  const ped = add();
  ped.state = 'brawl';
  ped.mesh.position.y = 4;
  const r = c.crowd._rec(ped);
  Object.assign(r, { mode: 'brawl', response: 'fight', hitAt: c.now, nextPunch: 0 });
  step(.02);
  step(.23);
  assert.equal(c.crowd.brawlers, 0);
  assert.equal(calls.length, 0);
});
