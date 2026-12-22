import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { riverLevelAt, isPooled, POOLS } from '../js/riverpools.js';

test('The shipped CZ tile retains one pool under Charles Bridge in both formats', () => {
  const cz = new URL('../public/data/regions/cz/tiles/-20_-2.atc', import.meta.url);
  const old = new URL('../public/data/tiles/-20_-2.json', import.meta.url);
  const current = decodeMap(gunzipSync(readFileSync(cz))).water;
  const previous = JSON.parse(readFileSync(old, 'utf8')).water;
  for (const tile of [current, previous]) {
    const river = tile.find(f => f.o.length > 600 && Math.abs(f.o[0][0] + 93221.3) < .06);
    assert.ok(river);
    for (const z of [-5998, -6060, -6150])
      assert.equal(riverLevelAt(river, -96350, z), POOLS.C);
    assert.equal(isPooled({o: river.o.slice(0, 630)}), false);
    assert.equal(isPooled({o: river.o.slice().reverse()}), false);
  }
});
