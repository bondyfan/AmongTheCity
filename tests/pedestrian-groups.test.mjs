import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
const THREE = await import('three');
const { installDummies } = await import('../js/characters/dummy.js');
const { Pedestrians } = await import('../js/pedestrians.js');
const { crowdBudget } = await import('../js/pedestrian-groups.js');
const { streetFrame, readStreet, StreetRoom } = await import('../js/streetroom.js');
const { sharePeople } = await import('../js/room-people.js');
installDummies();

const evening = 589,
  noon = 120,
  night = 990;
const centre = { x: 60, z: 60 };

function city({ square = true, village = false, reverse = false, obstacles = false, kerbs = false } = {}) {
  const roads = [];
  let id = 0;
  if (kerbs) {
    const samples = (v) => new Uint8Array(49).fill(v);
    const pair = (v) => [samples(v), samples(v)];
    roads.push({
      t: 'residential',
      w: 8,
      d: 1,
      p: [
        [0, 60],
        [120, 60],
      ],
      _len: 120,
      _id: ++id,
      _vg: { n: 49, ds: 2.5, u: samples(1), t: pair(1), w: pair(17), d: pair(0) },
    });
  } else {
    for (let z = 10; z <= 110; z += 10) {
      roads.push({
        t: 'footway',
        w: 1.8,
        d: 0,
        s: 'paving',
        _id: ++id,
        n: square ? 'Tržní náměstí' : null,
        p: [
          [1, z],
          [119, z],
        ],
      });
    }
  }
  if (obstacles)
    roads.push({
      t: 'residential',
      d: 1,
      w: 8,
      _id: ++id,
      p: [
        [36, 0],
        [36, 120],
      ],
    });
  if (reverse) roads.reverse();
  const wall = {
    t: 'office',
    o: [
      [66, 0],
      [80, 0],
      [80, 120],
      [66, 120],
    ],
  };
  const buildings = Array.from({ length: village ? 2 : 16 }, (_, i) => ({
    h: 9,
    _id: ++id,
    o: [
      [i * 7, 1],
      [i * 7 + 6, 1],
      [i * 7 + 6, 5],
      [i * 7, 5],
    ],
  }));
  if (obstacles) buildings.push(wall);
  const cell = { roads, buildings, venues: [], crossings: [], furniture: [] };
  return { roads, chunkIndex: new Map([['0,0', cell]]) };
}

function sim(options = {}, time = evening, max = 60) {
  const scene = new THREE.Scene();
  const sys = new Pedestrians(scene, city(options), { heightAt: () => 230 });
  sys.max = max;
  let t = time;
  sys.clock = () => t;
  function step(pos = centre, dt = 1 / 30) {
    t += dt;
    sys.update(dt, pos);
  }
  const groups = () => sys.peds.filter((p) => p.sch?.flow);
  const dispose = () => {
    while (sys.peds.length) sys._drop(sys.peds.length - 1);
    sys.batches.dispose();
  };
  return { sys, scene, groups, step, dispose };
}

test('evening square, ordinary street, village, night and reduced device budgets', (t) => {
  const count = (o, h, max) => {
    const s = sim(o, h, max);
    t.after(s.dispose);
    s.step();
    return s.groups().length;
  };
  const square = count({}, evening);
  const ordinary = count({ square: false }, noon);
  const village = count({ square: false, village: true }, noon);
  assert.ok(square > 250 && ordinary > village && village > 0);
  assert.ok(count({}, night) < square * 0.12);
  assert.ok(count({}, evening, 12) < square * 0.35);
  assert.equal(count({}, evening, 0), 0);
  const cap = (preset, mobile = false) => crowdBudget({ preset }, mobile);
  assert.ok(cap('high', true) < cap('low') && cap('low') < cap('medium') && cap('medium') < cap('high'));
});

test('parties keep their identity and pace across tile order and frame rates', (t) => {
  const a = sim(),
    b = sim({ reverse: true });
  t.after(a.dispose);
  t.after(b.dispose);
  const rows = (s) =>
    s
      .groups()
      .map((p) => [p.sch.key, p.pid, p.cit.avatar.id, p.x, p.z])
      .sort();
  for (let i = 0; i < 60; i++) a.step(centre, 1 / 60);
  for (let i = 0; i < 20; i++) b.step(centre, 1 / 20);
  const ar = rows(a),
    br = rows(b);
  assert.ok(ar.length > 250);
  assert.equal(ar.length, br.length);
  for (let i = 0; i < ar.length; i++) {
    assert.deepEqual(ar[i].slice(0, 3), br[i].slice(0, 3));
    assert.ok(Math.hypot(ar[i][3] - br[i][3], ar[i][4] - br[i][4]) < 1e-6);
  }
  let pairs = 0;
  for (const g of a.sys.groups.active) {
    if (g.members.length < 2) continue;
    const [p, q] = g.members.map((s) => a.sys._pool.get(s.key)?.body);
    if (!p || !q) continue;
    assert.notEqual(p.pid, q.pid);
    assert.ok(Math.hypot(p.x - q.x, p.z - q.z) < 1.5);
    assert.equal(p.sch.speed, q.sch.speed);
    pairs++;
  }
  assert.ok(pairs > 50);
});

test('cut walks at walls and traffic lanes, honour story clearance and the off switch', (t) => {
  const a = sim({ obstacles: true });
  t.after(a.dispose);
  a.step();
  assert.ok(a.groups().length > 150);
  for (let i = 0; i < 210; i++) {
    a.step(centre, 0.1);
    for (const p of a.groups()) {
      assert.equal(a.sys._inBuilding(p.x, p.z), false);
      assert.equal(a.sys.drive.on(p.x, p.z, 0, 0.32), null);
      assert.equal(p.mesh.position.y, 230);
    }
  }
  a.sys.keepOut = { ...centre, r: 25 };
  a.step(centre, 0.26);
  assert.equal(a.groups().filter((p) => Math.hypot(p.x - 60, p.z - 60) < 25).length, 0);
  a.sys.max = 0;
  a.step(centre, 0.26);
  assert.equal(a.groups().length, 0);
  assert.equal(a.sys.groups.active.size, 0);
  assert.equal(a.sys.batches.batches.size, 0);
  assert.equal(a.sys._movingCars.grid.size + a.sys._parkedCars.grid.size, 0);
});

test('a street with only generated paved verges has walkers safely behind both kerbs', (t) => {
  const s = sim({ kerbs: true }, noon);
  t.after(s.dispose);
  s.step();
  const walkers = s.groups();
  assert.ok(walkers.some((b) => b.z < 60) && walkers.some((b) => b.z > 60));
  for (const p of walkers) assert.ok(Math.abs(p.z - 60) > 4.4 && Math.abs(p.z - 60) < 5.7);
  let pairs = 0;
  for (const g of s.sys.groups.active) {
    if (g.members.length < 2) continue;
    const [a, b] = g.members;
    assert.ok(a.phase - b.phase > 0.85 && Math.abs(a.offset - b.offset) < 0.1);
    pairs++;
  }
  assert.ok(pairs > 0);
});

test('switching off clears visible retired walkers and enabling again fills the street', (t) => {
  const s = sim();
  t.after(s.dispose);
  s.step();
  const visible = s.groups().find((p) => Math.hypot(p.x - 60, p.z - 60) < 15);
  s.sys._toGhost(visible.sch);
  assert.ok(visible.free);
  s.sys.max = 0;
  s.step(centre, 0.27);
  assert.equal(s.sys.peds.length, 0);
  s.sys.max = 60;
  s.step(centre, 0.27);
  assert.ok(s.groups().length > 250);
});

test('a thin fence between two samples interrupts the route', (t) => {
  const s = sim({ kerbs: true }, noon);
  t.after(s.dispose);
  s.sys.city.chunkIndex.get('0,0').barriers = [
    {
      k: 'fence',
      p: [
        [60, 0],
        [60, 120],
      ],
    },
  ];
  s.step();
  assert.ok(s.groups().length > 0);
  for (const b of s.groups()) {
    const path = b.steps[0].r.p;
    assert.ok(path[0][0] > 60 || path.at(-1)[0] < 60);
  }
});

test('far stride rows are batched and the same actor gets a full rig up close', (t) => {
  const a = sim();
  t.after(a.dispose);
  a.step();
  a.step();
  const batches = a.sys.batches.batches;
  const compact = a.groups().filter((p) => p.cit.compact);
  assert.ok(compact.length > 200);
  assert.equal(batches.size, 2);
  assert.equal(
    [...batches.values()].reduce((sum, m) => sum + m.count, 0),
    compact.length
  );
  for (const m of batches.values()) {
    assert.ok(m.instanceColor.array[0] > 0 && m.count <= m.instanceMatrix.count);
    assert.equal(m.parent === a.scene, true);
  }
  const b = compact.find((p) => p.x > 100);
  const pid = b.pid,
    av = b.cit.avatar.id,
    x = b.x,
    z = b.z,
    phase = b.cit.phase;
  a.step({ x, z });
  assert.equal(b.pid, pid);
  assert.equal(b.cit.avatar.id, av);
  assert.ok(b.cit.human && b.mesh.parent === a.scene && b.hand);
  assert.ok(Math.hypot(x - b.x, z - b.z) < 0.11);
  assert.ok(Math.abs(Math.sin(Math.PI * (phase - b.cit.state.phase))) < 0.22);
  a.step();
  assert.ok(b.cit.compact && !b.mesh.parent);
  assert.equal(b.cit.avatar.id, av);
});

test('a distant collision uses the car grid, respects height and releases the actual pedestrian', (t) => {
  const a = sim();
  t.after(a.dispose);
  a.step();
  const b = a.groups().find((p) => p.cit.compact && p.x > 95);
  const s = b.sch;
  const car = { x: b.x, z: b.z, y: 238, speed: 10, heading: 0, len: 4.5, wid: 1.8 };
  a.sys.cars = [car];
  a.step();
  assert.ok(a.sys._useGrid);
  assert.equal(b.state, 'walk');
  car.y = 230;
  a.step();
  assert.ok(b.cit.human && b.dead && b.free);
  assert.equal(b.state, 'rag');
  assert.equal(s.held, 1);
  assert.equal(s.body, null);
  assert.ok(b.by === car);
  a.sys.cars = [];
  a.step({ x: 500, z: 500 }, 0.27);
  assert.equal(a.sys._pool.has(s.key), false);
  a.step(centre, 0.27);
  const slot = a.sys._pool.get(s.key);
  assert.equal(slot.gen, s.gen);
  assert.equal(slot.held, 1);
  assert.equal(slot.body, null);
});

test('shared motion and damage refer to the same party member on both clients', (t) => {
  const a = sim(),
    b = sim({ reverse: true });
  t.after(a.dispose);
  t.after(b.dispose);
  a.step();
  b.step();
  const time = a.sys.now();
  const ev = streetFrame(centre, { cars: [] }, a.sys, null, time);
  const f = readStreet(ev, centre, time);
  assert.ok(f && f.sets[1].size > 100);
  b.sys.street = new StreetRoom();
  b.sys.street.frame = f;
  b.sys.street.reconcile(b.sys, 1, time, centre);
  const key = [...f.sets[1].keys()].find((k) => k.startsWith('w'));
  const leader = a.sys._pool.get(key),
    follower = b.sys._pool.get(key);
  assert.equal(leader.body.pid, follower.body.pid);
  let deliver;
  const changes = {
    rows: new Map(),
    register(kind, validate, apply) {
      deliver = apply;
    },
  };
  sharePeople(changes, b.sys);
  deliver(key + '#' + leader.gen, [73, 0, 0, 0, false], false);
  assert.equal(follower.body.hp, 73);
});

test('moving the observer never pops a new party into the protected view', (t) => {
  const s = sim();
  t.after(s.dispose);
  s.sys.street = new StreetRoom();
  let prev = null,
    events = 0;
  for (let i = 0; i < 450; i++) {
    const pos = { x: -240 + i * 1.35, z: 57 };
    s.sys.setViewer({ ...pos, dirX: 1, dirZ: 0 });
    s.step(pos, 0.05);
    const live = new Set(s.groups());
    function check(p) {
      events++;
      assert.ok(s.sys._hidden(p.x, p.z, pos.x, pos.z));
    }
    if (prev) {
      for (const p of live) if (!prev.has(p)) check(p);
      for (const p of prev) if (!live.has(p)) check(p);
    }
    prev = live;
  }
  assert.ok(events > 300);
});
