import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { mapUrl, REGIONS, unproject, _setRegionForTest } from '../js/regions.js';
import { CHUNK, START_PLACES } from '../js/config.js';

register(new URL('./three-alias.mjs', import.meta.url));
const THREE = await import('three');
const { initOrtho } = await import('../js/ortho.js');

test('ČÚZK covers the Czech manifest, including the outermost chunks and held photos', t => {
  const requests = [];
  t.mock.method(THREE.TextureLoader.prototype, 'load', (url, loaded) => {
    requests.push({url, loaded});
    return new THREE.Texture();
  });
  const ortho = initOrtho();
  const file = new URL('../public/' + mapUrl('manifest', REGIONS.cz), import.meta.url);
  const { tile, tiles } = JSON.parse(readFileSync(file, 'utf8'));
  const span = tile / CHUNK;
  for (const axis of ['tx', 'tz']) {
    const row = tiles.map(cell => cell[axis]);
    for (const edge of [Math.min(...row), Math.max(...row)]) {
      const {tx,tz} = tiles.find(cell => cell[axis] === edge);
      for (const dx of [0, span-1]) for (const dz of [0, span-1])
        assert.ok(ortho.plan(tx*span+dx, tz*span+dz), 'edge tile ' + tx + ',' + tz);
    }
  }

  // Aš from places.atc and the Ostrava spawn are beyond the old west and east limits.
  for (const pos of [{x:-255535, z:-21125}, START_PLACES.find(p => p.id === 'ostrava')]) {
    const cx = Math.floor(pos.x/CHUNK), cz = Math.floor(pos.z/CHUNK);
    ortho.setFocus(pos.x, pos.z);
    const hold = ortho.holdTiles([{cx,cz}], [pos]);
    try {
      assert.equal(hold.status().pending.length, 1);
      const {url, loaded} = requests.at(-1);
      const [west,south,east,north] = new URL(url).searchParams.get('BBOX').split(',').map(Number);
      const {lat,lon} = unproject(pos.x, pos.z, REGIONS.cz);
      assert.ok(west <= lon && lon < east && south < lat && lat <= north);
      loaded();
      ortho.pump();
      assert.deepEqual(hold.status(), {total:1, pending:[], failed:[]});
      assert.ok(ortho.plan(cx,cz).mat.map);
    } finally { hold.release(); }
  }

  const count = requests.length;
  for (const bad of [NaN, Infinity, -Infinity, 0.1, -5000, 5000]) {
    assert.equal(ortho.plan(bad, 0), null);
    assert.equal(ortho.plan(0, bad), null);
  }
  _setRegionForTest('mahe');
  try {
    assert.equal(initOrtho().plan(0, Math.floor(-100000/CHUNK)), null);
  } finally { _setRegionForTest(null); }
  assert.equal(requests.length, count);
});
