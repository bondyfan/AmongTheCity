import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { stubVehicles } from './flow-harness.mjs';

register(new URL('./three-alias.mjs', import.meta.url));
const { Traffic } = await import('../js/traffic.js');

function streets() {
  const roads = [], signals = [];
  for (let x = 0; x < 1200; x += 100) {
    roads.push({ t:'primary', d:1, w:9, p:[[x,-45],[x,0],[x,45]] });
    roads.push({ t:'primary', d:1, w:9, p:[[x-45,0],[x,0],[x+45,0]] });
    if (x < 1000) signals.push([x,4]);
  }
  return {roads, signals};
}

function lights(traffic) {
  return {
    crossings: traffic._junctions.map(j => [j.x, j.z, j.off, j.sigs.length]),
    edges: traffic.edges.map(e => [e.len, e.sig?.off, e.sigPh, e.sigD]),
  };
}

test('loading signals in batches preserves real poles, synthetic crossings and edge bindings', async () => {
  const original = new Traffic(streets(), stubVehicles());
  let pauses = 0;
  const loading = new Traffic(streets(), stubVehicles(), null, async () => { pauses++; });
  await loading.ready;
  assert.ok(pauses > 1);
  assert.ok(original._junctions.length > 10);
  assert.ok(original.edges.some(e => e.sig));
  assert.deepEqual(lights(loading), lights(original));
});
