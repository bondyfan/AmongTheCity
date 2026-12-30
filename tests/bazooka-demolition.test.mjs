import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { readMap } from '../js/mapcodec.js';
import { MISSILE } from '../js/config.js';
import { WorldRepairs, UNUSED_MS } from '../js/world-repairs.js';

register(new URL('./three-alias.mjs', import.meta.url));
const THREE = await import('three');
const { CityWorld } = await import('../js/city.js');
const { Interiors } = await import('../js/interiorsim.js');
const { Weapons } = await import('../js/weapons.js');

function worldAt(key, buildings) {
  const terrain = { ready: () => true, heightAt: () => 197 };
  const cell = { buildings, roads: [], rails: [], green: [], water: [] };
  const city = { chunkIndex: new Map([[key, cell]]) };
  return Object.assign(Object.create(CityWorld.prototype), {
    city, terrain, heightAt: terrain.heightAt, built: new Map(),
  });
}

test('Nové Město: the R-1 impact reaches the actual facade despite four overlapping map bounds', async () => {
  const url = new URL('../public/data/regions/cz/tiles/-20_-2.atc', import.meta.url);
  const tile = await readMap(new Response(readFileSync(url)), url.href);
  const buildings = tile.buildings.filter((b, i) => {
    b._id = i + 1;
    return b.o.some(([x]) => x >= -95400) && b.o.some(([x]) => x <= -95280)
      && b.o.some(([,z]) => z >= -5760) && b.o.some(([,z]) => z <= -5640);
  });
  const target = buildings.find(b => b.o.some(([x,z]) => x === -95386.6 && z === -5643.2));
  assert.ok(target);
  const world = worldAt('-795,-48', buildings);
  // Recorded detonation at the brown facade, just outside the wall plane.
  const targets = () => world._blastTargets(-95374.765, 200.033, -5656.744, MISSILE.blast).map(([,b]) => b._id);
  const ids = targets();
  assert.equal(ids[0], target._id);
  assert.ok(ids.length <= 4);
  buildings.reverse();
  assert.deepEqual(targets(), ids);
});

test('courtyards, protected models and roofs below the sphere cannot displace reachable neighbours', () => {
  const rect = (x,z,w,d) => [[x,z],[x+w,z],[x+w,z+d],[x,z+d]];
  const buildings = [
    { _id:1, o:rect(10,10,90,90), i:[rect(30,30,50,50)], h:15 },
    { _id:2, o:rect(50,50,3,3), _lm:'nadrazi', h:10 },
    { _id:3, o:rect(57,48,4,4), h:3 },
    ...[9,8,7,6,5].map(_id => ({ _id, o:rect(51,48,4,4), h:14 })),
  ];
  const world = worldAt('0,0', buildings);
  const targets = () => world._blastTargets(50,207,50,MISSILE.blast).map(([,b]) => b._id);
  assert.deepEqual(targets(), [5,6,7,8]);
  buildings.splice(3);
  assert.deepEqual(targets(), []);
});

function warehouse(t) {
  if (!globalThis.document) {
    globalThis.document = { createElement: () => ({ getContext: () => null }) };
    t.after(() => { delete globalThis.document; });
  }
  const f = { _id:141562714, _home:'5,-2', h:7.4, lv:1, t:'industrial', r:'flat',
    o:[[632.75,-222],[643,-222],[643,-172],[632.75,-172]] };
  const scene = new THREE.Scene(), w = worldAt(f._home, [f]);
  w.city.tile = 4800;
  w.city.manifestTiles = [{ tx:0, tz:-1 }];
  w._initHits();
  w.repairs = new WorldRepairs(() => 1000);
  const sim = w.interiors = new Interiors(scene, w.city, w);
  t.after(() => sim.dispose());
  w.mats = { hidden:sim.hidden, facades:true };
  sim._panic = () => {}; // no delayed audio
  return { scene, w, f, sim };
}

test('a foot rocket opens the rendered wall to people, vehicles and follow-up shots until repair', t => {
  const { scene, w, f, sim } = warehouse(t);
  const m = sim.activate(f, true);
  const gun = new Weapons(scene, w);
  const reports = [];
  gun.reportShotDamage = o => reports.push([o.x,o.z]);
  const start = new THREE.Vector3(616, 199, -198), dir = new THREE.Vector3(1,0,0);
  const ray = new THREE.Raycaster(start, dir, 0, 20);
  const hit = () => ray.intersectObject(m._shell).length > 0;
  const blocked = (z, opts) => w.collide({ x:632.75, z }, .5, opts);
  const foot = { interior:true, yLo:197.49, yHi:198.8, aboveY:197.3 };
  const car = { y:197.3 };
  assert.ok(hit() && blocked(-198, foot) && blocked(-198, car));
  assert.ok(gun.launch(start, dir));
  assert.deepEqual(reports, []);
  for (let n=0; n<60 && gun.live.length; n++) gun.update(1/60, {});
  assert.deepEqual(reports, [[start.x,start.z]]);
  assert.equal(m.hits, 1);
  assert.ok(m.alive < m.pieces.length && m.alive > 0);
  assert.equal(hit(), false);
  assert.equal(gun._trace(616,199,-198,636,199,-198,{},null,true), null);
  assert.equal(blocked(-198, foot), false);
  assert.equal(blocked(-198, car), false);
  // Exactly on a surviving face rotated by pi/2, including round-off.
  assert.equal(blocked(-216, car), true);
  assert.equal(blocked(-216, foot), true);
  const snapshot = structuredClone(w.hitLog);
  assert.equal(w.applyHits(snapshot), 0);
  assert.equal(m.hits, 1);
  w.repairs.tick(start, null, 1000 + UNUSED_MS);
  assert.equal(sim.hidden.has(f._id), false);
  assert.equal(w.hitLog.length, 0);
  assert.ok(blocked(-198, foot) && blocked(-198, car));
});

test('a rocket in open space makes noise but no police report or damage record on the wire', t => {
  const {scene,w} = warehouse(t);
  const gun = new Weapons(scene,w);
  const events=[];
  gun.reportShotDamage=()=>assert.fail('empty blast');
  gun.onDetonate(h=>events.push(h));
  assert.ok(gun.launch({x:616,y:199,z:-198},{x:0,y:1,z:0}));
  for(let n=0;n<600 && gun.live.length;n++) gun.update(1/60,{});
  assert.equal(events.length,1);
  assert.ok(!('damaged' in events[0]) && !('origin' in events[0]));
});

test('a client receiving a blast before the tile loads opens the same hole exactly once', t => {
  const local = warehouse(t), remote = warehouse(t);
  const a = local.sim.activate(local.f, true);
  local.w.applyHit({ x:632.7, y:199, z:-198, r:MISSILE.blast });
  const snapshot = structuredClone(local.w.hitLog);
  const index = remote.w.city.chunkIndex, cell = index.get(remote.f._home);
  index.clear();
  assert.equal(remote.w.applyHits(snapshot), 0);
  assert.equal(remote.w._pendingHits.length, 1);
  assert.equal(remote.sim.models.size, 0);
  index.set(remote.f._home, cell);
  remote.w._flushHits();
  assert.equal(remote.w.applyHits(snapshot), 0);
  const b = remote.sim.models.get(remote.f._id);
  assert.equal(b.hits, 1);
  assert.ok(b.ruinK > 0 && b.ruinK < 1);
  assert.deepEqual(b.pieces.map(p => p.dead), a.pieces.map(p => p.dead));
  assert.equal(remote.w.collide({ x:632.75, z:-198 }, .5, { y:197.3 }), false);
});
