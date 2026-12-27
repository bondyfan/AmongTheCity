import test from 'node:test';
import assert from 'node:assert/strict';
import { CrimeLaw, CALL_T } from '../js/crimelaw.js';
import * as W from '../js/wanted.js';

function setup() {
  W.reset();
  const car = { y: 1 };
  const law = new CrimeLaw({ wanted: W, policeAt: () => true, witnesses: () => [{}, {}] });
  function wait(seconds) {
    for (let i = 0; i < seconds * 8; i++) {
      law.update(.125);
      W.update(.125);
    }
  }
  function hit(dead, p = {}, by = car) {
    Object.assign(p, { x: 0, z: 0, state: 'rag', by, dead });
    if (dead) law.vehicleCasualty(p, true, by);
    else law.vehicleHit(p, by);
    return p;
  }
  return { law, wait, hit };
}

const score = () => [W.heat(), W.stars(), W.victims()];

test('a late call belongs to the original pass even while a second one is underway', () => {
  const { law, wait, hit } = setup();
  law.policeAt = () => false;
  hit(true);
  wait(1);
  law.policeAt = () => true;
  hit(false);
  wait(4);
  hit(false);
  assert.deepEqual(score(), [42, 1, 2]);
  wait(1);
  hit(true); // the window is fixed at six seconds from the first impact
  assert.deepEqual(score(), [94, 3, 3]);
  wait(CALL_T - 6);
  assert.deepEqual(score(), [120, 3, 4]); // 68 for the first pass, 52 for the second
});

test('silent witnesses add nobody and the order of the surviving reports does not affect the price', () => {
  for (const fatalFirst of [true, false]) {
    const { law, wait, hit } = setup();
    const witness = {};
    law.witnesses = () => [witness];
    law.policeAt = () => false;
    hit(true);
    witness.dead = true;
    law.witnesses = () => [{}];
    hit(!fatalFirst);
    law.policeAt = () => true;
    hit(fatalFirst);
    hit(false);
    wait(CALL_T + 1);
    assert.deepEqual(score(), [68, 2, 3]);
  }
});

test('police, repeated callbacks and delayed callers upgrade one person at most once', () => {
  const { law, wait, hit } = setup();
  const a = hit(false);
  law.policeAt = () => false;
  const b = hit(false);
  wait(1);
  law.policeAt = () => true;
  hit(false, b);
  assert.deepEqual(score(), [42, 1, 2]);
  hit(true, b);
  hit(true, b);
  hit(true, a);
  assert.deepEqual(score(), [60, 2, 2]);
  wait(CALL_T);
  assert.equal(law.calls.length, 0);
  assert.deepEqual(score(), [60, 2, 2]);
  assert.equal(W.searchLeft(), 60 - (CALL_T - 2));
  wait(W.searchLeft());
  assert.deepEqual(score(), [0, 0, 0]);
  hit(true, b);
  assert.deepEqual(score(), [52, 2, 1]);
});

test('separate incidents and different vehicles retain full charges', () => {
  const { hit, wait } = setup();
  hit(true);
  hit(true, {}, { y: 1 });
  assert.deepEqual(score(), [104, 3, 2]);
  wait(10);
  hit(true);
  wait(10);
  hit(true);
  assert.deepEqual(score(), [208, 4, 4]);
});

test('gunfire, separate killings and attacks on responders keep their own weight', () => {
  const { law, hit, wait } = setup();
  for (let i = 0; i < 4; i++) hit(true);
  assert.deepEqual(score(), [76, 2, 4]);
  const officer = {};
  law.report('napadeni_policisty', 0, 0, officer);
  assert.deepEqual(score(), [122, 3, 5]);
  law.report('zabiti_policisty', 0, 0, officer);
  assert.deepEqual(score(), [156, 3, 5]);
  W.add('napadeni_zachranare', undefined, {});
  assert.deepEqual(score(), [202, 4, 6]);
  wait(1);
  law.report('strelba', 0, 0);
  assert.deepEqual(score(), [226, 4, 6]);
  W.clear();
  hit(true);
  law.report('postreleni', 0, 0, {});
  law.report('zabiti', 0, 0, {});
  assert.deepEqual(score(), [142, 3, 3]);
});

test('a continuing incident reaches higher levels, five still requires twelve different people', () => {
  for (const fatal of [true, false]) {
    const { hit } = setup();
    for (let n = 1; n <= 12; n++) {
      const p = hit(fatal);
      hit(fatal, p);
      assert.equal(W.victims(), n);
      if (n === 5) assert.equal(W.stars(), 3);
      if (n === 10 || n === 11) assert.equal(W.stars(), 4);
    }
    assert.deepEqual(score(), [fatal ? 260 : 250, 5, 12]);
  }
});
