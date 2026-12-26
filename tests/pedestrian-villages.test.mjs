import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';

register(new URL('./three-alias.mjs', import.meta.url));
const { Scene } = await import('three');
const { installDummies } = await import('../js/characters/dummy.js');
const { Pedestrians } = await import('../js/pedestrians.js');
const { VillageWalks } = await import('../js/pedestrian-villages.js');
const { StreetRoom } = await import('../js/streetroom.js');
const { SITE } = await import('../js/crowdsites.js');
const { WORLD } = await import('../js/worldsettings.js');
installDummies();

const centre = { x: 60, z: 60 };
function homes(x, z, count, t = 'house') {
  return Array.from({ length: count }, (_, i) => {
    const a = x + 12 * i;
    return { t, h: 6, o: [[a,z],[a+9,z],[a+9,z+6],[a,z+6]] };
  });
}

function simulation(t, { reverse, late, wood, name, control } = {}) {
  let load;
  const roads = Array.from({ length: 10 }, (_, i) => ({
    t: 'footway', s: 'paving', _id: i + 1, n: name, p: [[1,15+i*10],[119,15+i*10]],
  }));
  const green = wood ? [{ t: 'wood', o: [[0,0],[120,0],[120,120],[0,120]] }] : [];
  const cell = { roads, buildings: homes(3, 1, 2), green };
  const index = new Map([['0,0', cell]]);
  const neighbour = { roads: [], buildings: homes(124, 1, 7) };
  if (!late) index.set('1,0', neighbour);
  if (reverse) { roads.reverse(); neighbour.buildings.reverse(); }
  const sys = new Pedestrians(new Scene(), { roads, chunkIndex: index, onTileLoaded(cb) { load = cb; } });
  if (control) sys.villages = new VillageWalks(null);
  sys.max = WORLD.peds;
  sys.rhythm = false;
  sys.street = new StreetRoom();
  sys.addNeighbour = () => {
    index.set('1,0', neighbour);
    load({ roads: [], cells: new Set(['1,0']) });
  };
  t.after(() => {
    while (sys.peds.length) sys._drop(sys.peds.length - 1);
    sys.batches.dispose();
  });
  return sys;
}

function step(sys, time, focus = centre, dt = 0.25) {
  sys.clock = () => time;
  sys.update(dt, focus);
}

test('outlying homes, enclosed lanes, main roads and destinations have distinct shares', t => {
  const sys = simulation(t);
  const path = sys.paths[4], walk = { path, span: path._plen };
  const share = () => sys.villages.share(sys, walk);
  const edge = share();
  assert.ok(edge > 0.3 && edge < 0.6);
  const idx = sys.city.chunkIndex;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    if (i || j) idx.set(i + ',' + j, { buildings: homes(i*120, j*120, 6) });
  }
  sys.villages.invalidate();
  assert.ok(share() > edge && share() < 0.85);
  sys.drive.add({ t: 'tertiary', w: 7, p: [[1,47],[119,47]] });
  assert.ok(share() > 0.85 && share() < 1);
  for (const kind of [SITE.STOP, SITE.FOOD, SITE.WINDOW]) {
    const other = simulation(t);
    other.sites.add(kind, 124, 55, 60);
    assert.equal(other.villages.share(other, walk), 1);
  }
  const shop = homes(122, 54, 1)[0];
  shop.u = 'bakery';
  idx.get('1,0').buildings.push(shop);
  sys.villages.invalidate(new Set(['1,0']));
  assert.equal(share(), 1);
  idx.set('1,0', { buildings: homes(124, 0, 8, 'apartments') });
  sys.villages.invalidate(new Set(['1,0']));
  assert.equal(share(), 1);
});

test('a village keeps a deterministic subset of whole parties, pairs and walks', t => {
  const all = simulation(t, { control: true }), a = simulation(t), b = simulation(t, { reverse: true });
  for (const sys of [a, b, all]) { step(sys, 90); step(sys, 90.25); }
  assert.deepEqual(a.snapshot(60,60), b.snapshot(60,60));
  const retained = new Set(a._pool.keys());
  for (const flow of [true, false]) {
    const before = [...all._pool.values()].filter(s => !!s.flow === flow);
    const after = before.filter(s => retained.has(s.key));
    assert.ok(after.length > 0 && after.length < before.length);
    for (const s of after) assert.equal(a._pool.get(s.key).seed, s.seed);
  }
  let pairs = 0;
  for (const s of all._pool.values()) {
    const mate = s.ci + ',' + s.cj + '/' + (s.k + 1);
    if (s.pair !== 1 || !all._pool.has(mate)) continue;
    pairs++;
    assert.equal(retained.has(s.key), retained.has(mate));
  }
  assert.ok(pairs);
  for (const g of all.groups.active) {
    assert.ok(g.members.every(f => retained.has(f.key) === retained.has(g.members[0].key)));
  }
});

test('forest selection and named village squares keep their original walkers', t => {
  for (const options of [{ wood: true }, { name: 'Náves' }, { name: 'Tržní náměstí' }]) {
    const a = simulation(t, options), b = simulation(t, { ...options, control: true });
    for (const sys of [a, b]) { step(sys, 90); step(sys, 90.25); }
    assert.ok(b._pool.size);
    assert.deepEqual(a.snapshot(60,60), b.snapshot(60,60));
  }
});

test('late neighbouring houses converge with a cold client while visible bodies keep walking', t => {
  const a = simulation(t, { late: true }), b = simulation(t, { reverse: true });
  for (const sys of [a, b]) { step(sys, 90); step(sys, 90.25); }
  const seen = a.peds.slice();
  assert.ok(seen.length > b.peds.length);
  a.addNeighbour();
  for (const sys of [a, b]) step(sys, 90.5);
  assert.deepEqual(a.snapshot(60,60), b.snapshot(60,60));
  assert.ok(seen.every(p => a.peds.includes(p)));
  assert.ok(seen.some(p => p.free && p.trailFlow) && seen.some(p => p.free && !p.trailFlow));
  step(a, 90.75, { x: 480, z: 60 });
  assert.ok(!seen.some(p => a.peds.includes(p)));
});

test('at 50 km/h neither layer appears or vanishes in the protected view of a village', t => {
  const sys = simulation(t);
  sys.street = null;
  let prev = new Set(), parties = 0, walkers = 0;
  for (let i = 0; i < 960; i++) {
    const focus = { x: -265 + i / 20 * (50 / 3.6), z: 60 };
    sys.setViewer({ ...focus, dirX: 1, dirZ: 0 });
    step(sys, 90 + i / 20, focus, 1 / 20);
    const now = new Set(sys.peds);
    for (const p of now) if (!prev.has(p)) {
      if (p.sch?.flow) parties++; else walkers++;
      assert.ok(sys._hidden(p.x, p.z, focus.x, focus.z));
    }
    for (const p of prev) if (!now.has(p)) assert.ok(sys._hidden(p.x, p.z, focus.x, focus.z));
    prev = now;
  }
  assert.ok(parties && walkers);
});

test('Staré Hradiště has quiet residential pavements and busy stops, central Pardubice stays full', async t => {
  const { loadCity, streetOf } = await import('../js/geo.js');
  const read = name => readFileSync(new URL('../public/' + name, import.meta.url));
  const path = 'data/regions/cz/manifest.json', manifest = JSON.parse(read(path));
  manifest.tiles = manifest.tiles.filter(row => row.tx === 0 && row.tz === -1);
  t.mock.method(globalThis, 'fetch', async name => new Response(name === path ? JSON.stringify(manifest) : read(name)));
  const city = await loadCity(path);
  await city.ensureTiles(1400, -3600);
  const sys = new Pedestrians(new Scene(), city);
  function shares(x, z, r) {
    for (let i = Math.floor((x-r)/120); i <= Math.floor((x+r)/120); i++)
      for (let j = Math.floor((z-r)/120); j <= Math.floor((z+r)/120); j++)
        for (const way of city.chunkIndex.get(i + ',' + j)?.roads ?? []) if (way.d) streetOf(way);
    const routes = sys.groups.index.nearby(sys, x, z, r)
      .filter(w => w.path.p.some(([px, pz]) => Math.hypot(px - x, pz - z) <= r));
    assert.ok(routes.length, [x,z].join(','));
    return routes.map(w => sys.villages.groupShare(sys, w));
  }
  assert.ok(shares(950,-3990,100).every(k => k < 0.85));
  assert.ok(shares(1346.7,-3714,25).every(k => k === 1));
  assert.ok(shares(1331,-599,100).every(k => k === 1));
  assert.ok(shares(1650,-768,100).every(k => k === 1));
});
