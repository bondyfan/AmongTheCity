import test from 'node:test';
import assert from 'node:assert/strict';
import { hash32, rng } from '../js/seeded.js';

test('existing world seeds and random sequences stay stable across loads', () => {
  const seed = hash32('pardubice');
  assert.equal(seed, 2695379892);
  const next = rng(seed);
  assert.deepEqual([next(), next(), next()].map(n => n * 4294967296),
    [4017755970, 771034369, 1836895932]);
});
