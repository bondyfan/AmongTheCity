import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LIMIT, Lock } from '../js/theft/lock/mechanism.js';

function setup(tier, opts = {}) {
  const cues = [], errors = [];
  const tool = tier === 5 ? 'decoder' : tier >= 3 ? 'pro' : 'pick';
  const lock = new Lock({ tier, tool, skill: 0, seed: 42, ...opts },
    name => cues.push(name), ({severity}) => errors.push(severity));
  function run(seconds, hz = 60) {
    for (let i = 0; i < Math.round(seconds * hz); i++) lock.tick(1 / hz);
  }
  function align() {
    lock.turn(lock.step.peak);
    run(.13);
    assert.ok(lock.ready);
  }
  return { lock, run, align, errors, cues };
}

test('reproducible, reachable catches, even with max skill and adjacent seeds', () => {
  for (let tier = 1; tier <= 5; tier++) {
    for (const seed of [0, 1, 5, 987654, 0xffffffff]) {
      const {lock} = setup(tier, {seed, skill: 1});
      assert.deepEqual(lock.steps, setup(tier, {seed}).lock.steps);
      assert.notDeepEqual(lock.steps, setup(tier, {seed: seed + 1}).lock.steps);
      assert.equal(lock.steps.length, tier + 1);
      let angle = 0;
      for (const { peak, centre } of lock.steps) {
        assert.ok(Math.abs(peak) < LIMIT && Math.abs(angle - peak) > (angle ? 2 : 1) * lock.radius);
        assert.ok(centre + lock.width/2 < 1 && centre - lock.width/2 > .1);
        angle = peak;
      }
    }
  }
});

test('pro and experience widen both tolerances, no target reroll', () => {
  const basic = setup(2).lock, pro = setup(2, {tool:'pro'}).lock;
  const skilled = setup(2, {tool:'pro', skill:1}).lock;
  assert.ok(basic.radius < pro.radius && pro.radius < skilled.radius);
  assert.ok(basic.width < pro.width && pro.width < skilled.width);
  assert.deepEqual(skilled.steps, basic.steps);
  assert.ok(skilled.stroke < basic.stroke);
  basic.turn(400);
  assert.equal(basic.angle, LIMIT);
  basic.turn(NaN);
  assert.equal(basic.angle, LIMIT);
});

for (let tier = 1; tier <= 5; tier++) {
  test('tier ' + tier + ' playable by following feedback at 20, 30 and 60 Hz', () => {
    for (const hz of [20, 30, 60]) {
      const {lock, errors, cues} = setup(tier);
      let frame = 0, response = 0;
      while (!lock.done && ++frame < hz * 45) {
        lock.tick(1 / hz);
        if (lock.cooldown) continue;
        if (!lock.aligned) lock.turn(lock.angle + Math.sign(lock.offset) * 64 / hz);
        if (!lock.ready) continue;
        if (!lock.digital && !lock.held) lock.press();
        if (lock.inZone) {
          response += 1 / hz;
          if (response >= .24) {
            if (lock.digital) lock.press();
            else lock.release();
            response = 0;
          }
        } else response = 0;
      }
      assert.ok(lock.done);
      assert.deepEqual(errors, []);
      assert.equal(cues.filter(c => c === 'open').length, 1);
      assert.ok(cues.includes('zone'));
    }
  });
}

test('a trapped or overdriven lever reports once per stroke and never self-opens', () => {
  const {lock, errors, run, align} = setup(1);
  lock.press();
  run(.5);
  assert.equal(lock.notice, 'miss');
  run(8);
  lock.release();
  assert.equal(errors.length, 1);
  align();
  lock.press();
  run(7);
  lock.release();
  assert.equal(errors.length, 2);
  assert.ok(errors[0] < errors[1]);
  assert.ok(errors.every(x => x > 0 && x <= 1));
  assert.equal(lock.index, 0);
  assert.equal(lock.pressure, 0);
});

test('tiny taps forgive a fumble but repeated taps do not ratchet progress', () => {
  const {lock, run, errors, align} = setup(2);
  align();
  for (let i = 0; i < 10; i++) {
    lock.press();
    run(.05);
    lock.release();
    if (i === 0) assert.equal(errors.length, 0);
    run(.25);
  }
  assert.ok(errors.length > 0);
  assert.equal(lock.index, 0);
});

test('release needs a stable peak and correct timing, interruption never counts as release', () => {
  const {lock, run, align, errors} = setup(4);
  align();
  lock.press();
  run(.3);
  lock.release();
  assert.equal(lock.notice, 'early');
  run(1);
  lock.press();
  run(lock.stroke * lock.step.centre);
  assert.ok(lock.inZone);
  lock.interrupt();
  lock.release();
  assert.equal(lock.index, 0);
  assert.equal(errors.length, 1);
  lock.press();
  run(lock.stroke * lock.step.centre);
  lock.turn(-lock.angle);
  lock.turn(lock.step.peak);
  lock.release();
  assert.equal(lock.index, 0);
  assert.equal(errors.length, 2);
});

test('decoder always needs a new pulse and a real alignment per channel', () => {
  const {lock, run, align, errors} = setup(5);
  lock.press();
  assert.equal(lock.notice, 'miss');
  run(1);
  align();
  for (let i = 0; lock.inZone && i < 90; i++) run(1/60);
  lock.press();
  assert.equal(lock.notice, 'timing');
  run(10);
  assert.equal(lock.index, 0);
  assert.equal(errors.length, 2);
  for (let i = 0; !lock.inZone && i < 300; i++) run(1/60);
  lock.press();
  run(.5);
  assert.equal(lock.index, 1);
  assert.ok(!lock.aligned);
});

test('decoder gives a full first pulse regardless of time spent tuning', () => {
  for (const skill of [0, 1]) {
    for (let seed = 0; seed < 100; seed++) {
      const {lock, run, align} = setup(5, {seed,skill});
      run((seed % 21) / 3, 30);
      align();
      assert.equal(lock.inZone, false);
      let lead = 0, frames = 0;
      while (!lock.inZone && lead++ < 100) lock.tick(1/30);
      while (lock.inZone && frames++ < 100) lock.tick(1/30);
      assert.ok(lead > 8 && lead < 100);
      assert.ok(frames >= 12 && frames < 100);
    }
  }
});
