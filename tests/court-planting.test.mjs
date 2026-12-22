import test from 'node:test';
import assert from 'node:assert/strict';
import { gardenPlanting, lawnWear } from '../js/pardubice-court.js';
import { register } from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));
const { treeSpec } = await import('../js/treeshapes.js');
import { polygonArea } from '../js/geo.js';
test('The residential planting stays inside the garden and uses standard seasonal species', () => {
  const trees = [];
  gardenPlanting(trees);
  const canopy = trees.filter(t=>!t.bush);
  assert.equal(canopy.length,10);
  assert.equal(new Set(trees.map(t=>t.seed)).size,trees.length);
  for(const t of trees) {
    assert.ok(t.x>554 && t.x<587 && t.z>-223 && t.z< -186);
    const s = treeSpec(t,0,{});
    assert.ok(s.h > 0 && s.rx > 0);
    if(Math.abs(t.z+198)<3) assert.ok(s.h<7);
  }
  const base = [{x:562.9,z:-218}];
  gardenPlanting(base);
  assert.ok(base.slice(1).every(t=>t.bush||Math.hypot(t.x-562.9,t.z+218)>3.6));
});
test('Foot traffic is represented by adjoining narrow strips without degenerate rings', () => {
  const paths=lawnWear();
  assert.equal(paths.length,3);
  for(const {ring} of paths) {
    assert.ok(Math.abs(polygonArea(ring))>8);
    assert.ok(ring.every(([x,z])=>x>550&&x<583&&z>-224&&z< -185));
  }
});
