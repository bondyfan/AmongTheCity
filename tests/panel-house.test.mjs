import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { buildingPlan, planToWorld } from '../js/interiors.js';
import { local } from '../js/panel-plan.js';
register(new URL('./three-alias.mjs', import.meta.url));
const { Scene } = await import('three');
const { BuildingModel } = await import('../js/destructible.js');
const { Interiors } = await import('../js/interiorsim.js');
const { PanelHouse } = await import('../js/panel-house.js');
const { PanelVisit } = await import('../js/panel-visit.js');

const slab = {
  o: [
    [292.1, -2047.5],
    [368.9, -2060.3],
    [370.7, -2049.2],
    [294, -2036.5],
  ],
  t: 'residential',
  lv: 7,
  h: 22.9,
};
const block = (w, d, lv) => ({
  o: [
    [0, 0],
    [w, 0],
    [w, d],
    [0, d],
  ],
  t: 'panel',
  lv,
  h: lv * 3.1 + 0.5,
});
const cases = [
  slab,
  block(21, 19, 12),
  block(15, 10, 4),
  block(17, 8, 5),
  block(10, 9, 3),
  block(9, 5.55, 5),
  { ...block(18, 9, 6), h: 15.8 },
  { ...block(18, 10, 5), h: 21.5 },
  {
    o: [
      [0, 0],
      [42, 0],
      [42, 13],
      [25, 13],
      [25, 11],
      [0, 11],
    ],
    lv: 8,
    t: 'panel',
    h: 23,
  },
];

function setup(f, ledger = new Map()) {
  const scene = new Scene(),
    feature = { ...f, _id: 18 };
  const p = buildingPlan(feature, [], [], 204);
  p.cells = { atlas: null, pin: [0, 0] };
  const m = new BuildingModel(scene, feature, p, {}, { shellOnly: true });
  m.bb = { minX: -100, maxX: 500, minZ: -2200, maxZ: 200 };
  m.addShell();
  m.ensureInterior();
  const house = (m.house = new PanelHouse(m, ledger));
  const visit = new PanelVisit(scene);
  const sim = Object.assign(Object.create(Interiors.prototype), {
    scene,
    visit,
    models: new Map([[18, m]]),
    enabled: true,
    occupants: [],
  });
  const point = (u, v) => planToWorld(p.fr, u, v, {});
  const player = { pos: {}, y: p.floors[0].y, vy: 0 };
  const place = (u, v, fi = 0) => {
    player.pos = point(u, v);
    player.y = p.floors[fi].y;
    house.show(fi, true);
  };
  const walk = (u, v) => {
    const start = local(p.fr, player.pos.x, player.pos.z),
      len = Math.hypot(u - start.u, v - start.v);
    for (let i = 1, n = Math.ceil(len / 0.055); i <= n; i++) {
      const q = point(start.u + ((u - start.u) * i) / n, start.v + ((v - start.v) * i) / n);
      const proposed = { ...q };
      m.pushOut(q, 0.38, player.y + 0.49, player.y + 1.72);
      assert.ok(
        Math.hypot(q.x - proposed.x, q.z - proposed.z) < 0.002,
        'collision ' + JSON.stringify([f.o[1], f.o[2], local(p.fr, proposed.x, proposed.z), player.y]),
      );
      const support = m.supportY(q.x, q.z, player.y + 0.55);
      if (support !== -Infinity) player.y = support;
      player.pos = q;
    }
  };
  const tick = (n = 60) => {
    for (let i = 0; i < n; i++) house.step(1 / 60, player, sim.occupants);
  };
  return { m, p, house, point, sim, place, walk, tick, player, visit };
}

test('rotated slab, tower, low, narrow, small and stepped blocks have usable return flights', () => {
  const types = new Set();
  for (const f of cases) {
    const { p, place, walk, player, m } = setup(f);
    types.add(p.block.type);
    assert.ok(p.occupants > 0);
    for (const c of p.block.cores) {
      const u = c.stairU,
        v = p.block.middle,
        end = p.block.back - 0.61;
      place(u - 0.71, v);
      for (let i = 1; i < p.storeys; i++) {
        walk(u - 0.71, end);
        walk(u + 0.71, end);
        walk(u + 0.71, v);
        assert.ok(Math.abs(player.y - p.floors[i].y) < 0.01);
        walk(u - 0.71, v);
      }
      walk(u + 0.71, v);
      walk(u + 0.71, end);
      walk(u - 0.71, end);
      walk(u - 0.71, v);
      assert.ok(Math.abs(player.y - p.floors[p.storeys - 2].y) < 0.01);
    }
    m.dispose();
  }
  assert.equal(types.size, 4);
});

test('call and ride to the last landing, disembark and call back from ground', () => {
  for (const f of cases) {
    const { p, m, house, place, walk, player, tick } = setup(f);
    const u = p.core.liftU,
      v = p.block.front,
      cab = house.cabs.get(p.core);
    place(u, v - 1);
    assert.equal(house.near(player).d.role, 'lift');
    house.use(player, 'use');
    tick();
    walk(u, v + 1);
    for (let i = 1; i < p.storeys; i++) house.use(player, 1);
    house.use(player, 'use');
    tick(1200);
    assert.equal(player.y, p.floors.at(-1).y);
    house.show(p.storeys - 1, true);
    walk(u, v - 1);
    place(u, v - 1);
    house.use(player, 'use');
    tick(1200);
    assert.equal(cab.at, 0);
    assert.equal(cab.gate, 1);
    m.dispose();
  }
});

test('all three exterior doors and vestibules lead to the same corridor', () => {
  const { p, house, m, place, walk, tick, player } = setup(slab);
  const entries = p.floors[0].doors.filter((d) => d.entry);
  assert.equal(entries.length, 3);
  for (const d of entries) {
    place(d.u, d.v - 1);
    assert.equal(house.near(player).d, d);
    house.use(player, 'use');
    tick();
    const inner = p.floors[0].doors.find((i) => i.role === 'vestibule' && i.u === d.u);
    walk(d.u, inner.v - 0.72);
    assert.equal(house.near(player).d, inner);
    house.use(player, 'use');
    tick();
    walk(d.u, p.block.middle);
  }
  m.dispose();
});

test('trace respects solid occlusion, range, melee, bullets, failed stale hits and streaming', () => {
  const ledger = new Map();
  const { p, house, m, sim, place, walk, player, visit } = setup(slab, ledger);
  const d = p.floors[1].units[0].door;
  place(d.u, p.block.middle, 1);
  const origin = { ...player.pos, y: player.y + 1.3 },
    dir = { x: p.fr.vx, y: 0, z: p.fr.vz };
  const hit = () => sim.traceImpact(origin, dir, 2);
  assert.equal(hit().kind, 'door');
  assert.equal(sim.traceImpact(origin, dir, 0.3), null);
  assert.ok(Math.abs(hit().normal.x * dir.x + hit().normal.z * dir.z + 1) < 0.001);
  assert.equal(ledger.size, 0);
  const wall = { ...origin, x: origin.x + 1.4 * p.fr.ux, z: origin.z + 1.4 * p.fr.uz };
  assert.equal(sim.traceImpact(wall, dir, 22).kind, 'solid');
  for (let i = 0; i < 4; i++) {
    const result = sim.applyImpact(hit(), { damage: 25, kind: i % 2 ? 'bullet' : 'melee', direction: dir });
    assert.deepEqual(result, { handled: true, destroyed: i === 3 });
  }
  assert.notEqual(hit()?.kind, 'door');
  walk(d.u, d.v + 1);
  const l = house.lights[0],
    up = { x: 0, y: 1, z: 0 };
  visit.house = house;
  visit.pos = { x: l.x, z: l.z };
  visit.illuminate();
  assert.ok(visit.lights[0].intensity > 0);
  const ray = sim.traceImpact({ ...visit.pos, y: player.y + 1 }, up, 3);
  assert.equal(ray.kind, 'light');
  assert.ok(sim.applyImpact(ray, { damage: 5, kind: 'bullet', direction: up }).destroyed);
  visit.illuminate();
  assert.ok(!visit.lights.some((a) => a.intensity > 0 && a.position.x === l.x && a.position.z === l.z));
  assert.equal(sim.applyImpact(ray, { damage: 5, kind: 'bullet' }).handled, false);
  m.dispose();
  const b = setup(slab, ledger);
  b.house.show(1, true);
  assert.equal(b.house.read(d).hp, 0);
  assert.equal(b.house.lights.filter((l) => !l.target.d.cab).length, p.floors[1].lamps.length - 1);
  b.m.dispose();
});

test('all first-floor apartments allow walking through opened doors and back', () => {
  for (const f of cases) {
    const { p, place, walk, house, player, tick, m } = setup(f);
    for (const unit of p.floors[1].units) {
      const d = unit.door;
      place(d.u, d.v - d.side * 0.74, 1);
      house.viewYaw = p.fr.yaw + (d.side === 1 ? 0 : Math.PI);
      assert.equal(house.near(player)?.d.id, d.id);
      house.use(player, 'use');
      tick(22);
      walk(d.u, d.v + d.side * 1.2);
      walk(d.u, d.v - d.side * 0.74);
    }
    m.dispose();
  }
});

test('a panel block only creates neighbours on the visited floor, one per frame', () => {
  const { p, m, sim, place, house, visit, player } = setup(slab);
  sim._populate(m, true);
  assert.equal(sim.occupants.length, 0);
  assert.ok(!sim._popQ?.length);
  const units = p.floors[1].units;
  const { u, v } = units[Math.floor(units.length / 2)].door;
  place(u, v, 1);
  visit.house = house;
  visit.pos = player.pos;
  const near = units.filter(unit => Math.abs(unit.door.u - u) < 12);
  const count = Math.min(6, near.length);
  assert.ok(count > 1);
  for (let frame = 1; frame <= count + 3; frame++) {
    visit.populate(house, sim);
    assert.equal(sim.occupants.length, Math.min(frame, count));
  }
  assert.equal(new Set(sim.occupants.map(o => o.unit)).size, count);
  for (const o of sim.occupants) {
    assert.equal(o.fi, 1);
    assert.ok(near.includes(o.unit));
    o.dispose();
  }
  m.dispose();
});

test('a knock sends a resident to the matching flat and damage cancels the invitation', () => {
  const { p, m, sim, place, house, visit, point, player, tick } = setup(slab);
  const unit = p.floors[1].units.find((u) => (p.block.seed + u.door.num) % 4 !== 3),
    d = unit.door;
  place(d.u, d.v - 0.74, 1);
  visit.house = house;
  visit.pos = player.pos;
  const start = point(d.u, d.v + unit.depth - 0.82);
  const o = {
    ...start,
    y: player.y,
    tx: start.x,
    tz: start.z,
    unit,
    model: m,
    fi: 1,
    wait: 2,
    speed: 0.88,
    heading: 0,
    walkT: 0,
    mesh: { position: { set() {} }, rotation: {} },
    animate() {},
  };
  sim.occupants.push(o);
  assert.ok(house.use(player, 'knock'));
  for (let i = 0; i < 206; i++) {
    visit.resident(o, 1 / 60);
    tick(1);
  }
  assert.ok(house.read(d).open);
  assert.ok(house.hint(player).includes(d.name));
  assert.ok(Math.hypot(o.x - start.x, o.z - start.z) > 1);
  const facesVisitor = () => {
    const dx=o.x-player.pos.x, dz=o.z-player.pos.z;
    return (dx*Math.sin(o.heading)+dz*Math.cos(o.heading))/Math.hypot(dx,dz);
  };
  assert.ok(facesVisitor()>.98);
  const before = o.walkT;
  Object.assign(player.pos,point(d.u,d.v+d.side*.42));
  for (let i=0;i<42;i++) visit.resident(o,1/60);
  assert.ok(o.walkT < before && facesVisitor()>.98,'backing into the room while facing the guest');
  Object.assign(player.pos,point(d.u,d.v-.74));
  house.use(player, 'use');
  tick(28);
  assert.ok(house.use(player, 'knock'));
  const dir = { x: p.fr.vx, y: 0, z: p.fr.vz };
  const hit = sim.traceImpact({ ...player.pos, y: player.y + 1.4 }, dir, 1.3);
  assert.ok(sim.applyImpact(hit, { kind: 'melee', damage: 25 }).handled);
  tick(340);
  assert.equal(house.read(d).open, false);
  assert.equal(house.read(d).hp, 75);
  visit.leave();
  m.dispose();
});

test('the seam between glazed panels stops a shot and an open entry remains open after reloading', () => {
  const ledger = new Map();
  const { p, m, sim, house, player, place, tick } = setup(slab, ledger);
  const d = p.floors[0].doors.find((d) => d.entry);
  place(d.u, d.v - 1);
  const dir = { x: p.fr.vx, y: 0, z: p.fr.vz };
  const hit = sim.traceImpact({ ...player.pos, y: player.y + 1.5 }, dir, 1.6);
  assert.equal(hit?.kind, 'door');
  assert.equal(hit.box.target.d, d);
  house.use(player, 'use');
  tick(30);
  house.leave();
  m.dispose();
  const b = setup(slab, ledger);
  assert.equal(b.house.read(d).open, true);
  b.m.dispose();
});

test('the second lift in a real Polabiny tower skips intermediate furniture and keeps its stop', () => {
  const tower = {
    o: [
      [211.2, -2133.2],
      [210, -2140.1],
      [210.3, -2143.1],
      [210.2, -2146.4],
      [209.9, -2148.7],
      [208.6, -2148.5],
      [206, -2163.6],
      [202.8, -2163],
      [202.8, -2163.1],
      [188.9, -2160.7],
      [191, -2148.6],
      [185.9, -2147.8],
      [185.9, -2147.4],
      [186.7, -2147.5],
      [187.7, -2141.4],
      [192.1, -2142.1],
      [194.1, -2130.4],
    ],
    h: 29.1,
    lv: 9,
    t: 'residential',
  };
  const ledger = new Map();
  const { m, p, place, walk, player, visit, sim, house, tick } = setup(tower, ledger);
  assert.equal(p.block.lifts.length, 2);
  const c = p.block.lifts[1];
  place(c.liftU, p.block.front - 1.08);
  house.use(player, 'use');
  tick();
  walk(c.liftU, p.block.front + 1);
  for (let i = 0; i < 6; i++) house.use(player, 1);
  house.use(player, 'use');
  m.quiet = true;
  for (let i = 0; i < 650; i++) {
    visit.step(1 / 60, player, sim);
    if (house.fi > 0 && house.fi < 6) assert.equal(house.static.length, 0);
  }
  assert.equal(house.fi, 6);
  assert.ok(house.static.length > 0);
  walk(c.liftU, p.block.front - 1.08);
  visit.leave();
  m.dispose();
  const reloaded = setup(tower, ledger);
  assert.deepEqual(
    [...reloaded.house.cabs.values()].map((l) => l.at),
    [0, 6],
  );
  reloaded.m.dispose();
});

test('a destroyed block leaves no hanging lamps, furnishings or cabin collisions', () => {
  const { m, p, house, place, point } = setup(block(15, 10, 4));
  const u = p.core.liftU,
    v = p.block.front + 1;
  place(u, v, 1);
  const { x, z } = point(u, v);
  m.blast(x, p.floors[1].y, z, 50);
  assert.equal(house.static.length, 0);
  assert.equal(house.lights.length, 0);
  assert.equal(house.solids.length, 0);
  assert.equal(house.support(x, z, p.top), -Infinity);
  m.dispose();
});

test('end flats have physical walls on both sides, including behind the last bedroom', () => {
  for (const f of cases) {
    const { p, m, point } = setup(f);
    for (const floor of p.floors.slice(1)) {
      for (const unit of floor.units) {
        const { door, depth, side, u0, u1 } = unit;
        for (const u of [u0, u1]) {
          for (const z of [0.24, depth * 0.55, depth - 0.14]) {
            const pos = point(u, door.v + side * z);
            assert.ok(m.occupied(pos.x, floor.y + 1.49, pos.z, 0.045),
              JSON.stringify([p.block.type, door.id, u, z]));
          }
        }
        // A stepped facade may be far beyond the footprint chosen for flats.
        const v = door.v + side * depth;
        for (const u of [u0 + 0.3, door.u, u1 - 0.3]) {
          const pos = point(u, v);
          assert.ok(m.occupied(pos.x, floor.y + 0.34, pos.z, 0.29), JSON.stringify([door.id, u, v]));
        }
      }
    }
    m.dispose();
  }
});

test('one detailed home is reused while walking and retired on exit or damage', () => {
  const { p, m, house, place, tick, point } = setup(slab);
  const a = p.floors[1].units[0], b = p.floors[1].units.at(-1);
  place(a.door.u, a.door.v + a.side, 1);
  tick(2);
  assert.equal(house.flat, a);
  const decor = house.home.meshes.paint;
  const picture = house.home.meshes[a.variation % 2 ? 'print' : 'lake'];
  assert.ok(decor.count > 30 && picture.visible);
  const version = decor.instanceMatrix.version;
  tick(10);
  assert.equal(decor.instanceMatrix.version, version);
  place(b.door.u, b.door.v + b.side, 1);
  tick(1);
  assert.equal(house.flat, b);
  assert.equal(picture.visible, a.variation % 2 === b.variation % 2);
  assert.ok(house.home.meshes.fabric.visible);
  const pos = point(b.door.u, b.door.v);
  m.blast(pos.x, p.floors[1].y, pos.z, 3);
  assert.ok(Object.values(house.home.meshes).every(o => !o.visible));
  house.leave();
  assert.equal(house.flat, undefined);
  m.dispose();
  assert.equal(decor.parent, null);
});

test('a moving lift keeps the same light and camera height between floors', () => {
  const { m, p, house, visit, sim, place, tick, walk, player } = setup(slab);
  const core = p.core, cab = house.cabs.get(core), u = core.liftU, v = p.block.front;
  place(u, v - 1);
  house.use(player, 'use');
  tick();
  walk(u, v + 1);
  for (let i = 0; i < 4; i++) house.use(player, 1);
  house.use(player, 'use');
  m.quiet = true;
  let frames = 0;
  const camera = { position: { set(x, y) { this.y = y; } }, rotation: { set() {} } };
  for (let i = 0; i < 450; i++) {
    visit.step(1 / 60, player, sim);
    if (!cab.rider || cab.gate > 0) continue;
    visit.frame(camera, player, 1 / 60, 0, 0);
    assert.ok(Math.abs(camera.position.y - cab.y - 1.55) < 0.001);
    assert.equal(visit.lights[0].intensity, 1.42);
    assert.equal(visit.lights[1].intensity, 0);
    assert.ok(house.moving.meshes.rubber.visible);
    frames++;
  }
  assert.ok(frames > 160);
  assert.equal(cab.at, 4);
  m.dispose();
});

test('the resident steps away from an arriving visitor inside the flat', () => {
  const { p, m, sim, house, visit, place, point, player } = setup(slab);
  const a = p.floors[1].units[0], d = a.door;
  place(d.u, d.v + d.side * 0.62, 1);
  visit.house = house;
  visit.pos = player.pos;
  const pos = point(d.u, d.v + d.side * 0.83);
  const person = {
    ...pos, model: m, unit: a, fi: 1, y: player.y, tx: pos.x, tz: pos.z, wait: 0, speed: 0.88,
    walkT: 0, heading: 0, stage: 0, mesh: { position: { set() {} }, rotation: {} }, animate() {},
  };
  sim.occupants.push(person);
  for (let n = 0; n < 180; n++) visit.resident(person, 1 / 60);
  assert.ok(Math.hypot(person.x - player.pos.x, person.z - player.pos.z) > 1);
  assert.equal(m.occupied(person.x, person.y + 1.15, person.z, 0.17), false);
  visit.leave();
  m.dispose();
});

test('Polabiny flats have a clear view through the actual glass on both stepped and straight elevations', () => {
  const tile = JSON.parse(readFileSync(new URL('../public/data/tiles/0_-1.json', import.meta.url)));
  for (const [x, z] of [[281.8, -1523.2], [228.6, -1588], [211.2, -2133.2]]) {
    const f = tile.buildings.find(b => b.o[0][0] === x && b.o[0][1] === z);
    const { p, m, point } = setup(f);
    for (const floor of p.floors.slice(1)) {
      const panes = m.pieces.filter(q => !q.dead && q.kind === 'glass' && q.leaf === 'ext'
        && q.y > floor.y && q.y < floor.y + floor.h);
      assert.ok(floor.units.length > 0);
      assert.equal(floor.doors.filter(d => d.role === 'cellar').length, 0);
      for (const unit of floor.units) {
        const { door, depth, side, windows } = unit;
        const v = door.v + side * depth;
        assert.ok(windows.length > 0);
        for (const { left, right, base, top, reach } of windows) {
          const u = door.u + (left + right) / 2;
          const y = floor.y + (base + top) / 2;
          const start = point(u, v);
          assert.ok(m.occupied(start.x, floor.y + 0.32, start.z, 0.27), 'solid sill');
          const msg = JSON.stringify([x, door.num, u, v]);
          for (let d = 0; d < reach + 0.45; d += 0.07) {
            const pt = point(u, v + side * d);
            assert.ok(!m.occupied(pt.x, y, pt.z, 0.01), 'covered opening ' + msg);
          }
          assert.ok(panes.some(q => {
            const at = local(p.fr, q.x, q.z);
            const outward = m._glass.geometry.attributes.normal.getZ(0) * (Math.sin(q.yaw) * p.fr.vx + Math.cos(q.yaw) * p.fr.vz);
            return side * outward > 0.9 && Math.abs(at.u - u) < q.hx
              && Math.abs((at.v - v) * side - reach) < 0.52 && Math.abs(q.y - y) < 0.01;
          }), 'matching outward-facing pane ' + msg);
        }
      }
    }
    m.dispose();
  }
});

test('terraced blocks face the exposed elevations and never put a flat against a blind wall', () => {
  for (const party of [[20, 0, 20, 0], [20, 20, 0, 20]]) {
    const { m, p } = setup({ ...block(18, 14, 6), _pw: party });
    const f = p.floors[1];
    assert.ok(f.units.length);
    assert.ok(f.units.every(u => u.windows.some(w => w.right - w.left > 0.45)));
    if (!party[1]) assert.equal(f.doors.filter(d => d.role === 'cellar').length, 0);
    else assert.ok(f.doors.some(d => d.name === 'Komora'));
    m.dispose();
  }
});

test('a shallow terrace with only a street frontage keeps its flats and an open path to the lift', () => {
  const { p, m, house, place, walk, tick, player } = setup({ ...block(17, 8, 5), _pw: [0, 20, 20, 20] });
  const door = p.floors[0].doors.find(d => d.entry);
  assert.ok(p.floors.slice(1).every(f => f.units.length && f.units.every(t => t.windows.length)));
  assert.ok(door.v > p.block.front);
  place(door.u, door.v + 1);
  assert.equal(house.near(player).d, door);
  house.use(player, 'use');
  tick();
  walk(door.u, p.block.middle);
  walk(p.core.liftU, p.block.middle);
  assert.equal(house.near(player).d.role, 'lift');
  m.dispose();
});

const { RoomChanges } = await import('../js/room-changes.js');
const { shareInteriors } = await import('../js/room-interiors.js');

function connectedBlock(uid, clock) {
  const block = setup(slab);
  const { house, sim, visit, p, player, place } = block;
  const out = [];
  const room = new RoomChanges({ uid, remotes:new Map(), net:{sendEvent:ev=>out.push({...ev,from:uid})} });
  sim.windows = {records:new Map()};
  visit.ledger = house.ledger;
  visit.house = house;
  shareInteriors(room,{interiors:sim},clock);
  const core = p.core;
  const stand = (fi, depth, offset=0) => {
    place(core.liftU+offset,p.block.front+depth,fi);
    visit.pos = player.pos;
  };
  stand(0,-1);
  return { ...block, room, out, stand, cab:house.cabs.get(core), use:act=>house.use(player,act),
    relay(to) { for (const ev of out.splice(0)) to.room.receive(ev); } };
}

test('two passengers, landing caller, streaming and a trip with nobody left at the controls', () => {
  let now=10000;
  const [a,b,c]=['a','b','c'].map(uid=>connectedBlock(uid,()=>now));
  b.use('use');
  b.relay(a);
  now+=700;
  for (const client of [a,b]) client.tick(1);
  a.stand(0,1,-.38);
  b.stand(0,1,.38);
  a.use(3);
  a.relay(b);
  assert.equal(b.cab.selected,3);
  a.use('use');
  now+=720;
  a.tick(1);
  a.relay(b);
  b.tick(1);
  assert.equal(a.cab.y,b.cab.y);
  assert.equal(a.player.y,b.player.y);
  assert.equal(a.house.ride,a.cab);
  assert.equal(b.house.ride,b.cab);
  assert.ok(Math.hypot(a.player.pos.x-b.player.pos.x,a.player.pos.z-b.player.pos.z)>.7);
  const row=[...a.room.rows.values()][0];
  c.visit.leave();
  c.sim.models.clear();
  now+=900;
  c.room.accept(row,false,true);
  const restored = new PanelHouse(c.m,c.visit.ledger);
  a.tick(1);
  assert.equal(restored.cabs.get(c.p.core).y,a.cab.y);
  restored.dispose();
  a.visit.leave();
  now+=6000;
  b.tick(1);
  assert.equal(b.cab.at,3);
  assert.equal(b.cab.gate,1);
  assert.equal(b.player.y,b.p.floors[3].y);
  assert.ok(!b.house.ride);
  assert.equal(b.out.length,0);
  a.stand(0,-1);
  a.visit.step(.01,a.player,a.sim,0);
  assert.equal(a.cab.at,3);
  assert.equal(a.cab.gate,1);
  a.use('use');
  a.relay(b);
  now+=1100;
  a.tick(1);
  b.tick(1);
  assert.equal(b.house.ride,b.cab);
  assert.ok(!a.house.ride);
  now+=6000;
  b.tick(1);
  assert.equal(b.player.y,b.p.floors[0].y);
  for (const x of [a,b,c]) x.m.dispose();
});

test('public doors, collisions, reversed swing, cabin light and silent history', () => {
  let now=500;
  const [a,b]=['a','b'].map(uid=>connectedBlock(uid,()=>now));
  const entry=x=>x.house.floor.doors.find(d=>d.role==='entry');
  const occupied=x=>{
    const d=entry(x),q=x.point(d.u,d.v);
    return x.house.occupied(q.x,x.house.floor.y+1,q.z,.1);
  };
  assert.ok(occupied(b));
  a.house.toggle(entry(a));
  now+=110;
  a.relay(b);
  a.tick(1);
  b.tick(1);
  assert.equal(b.house.opening(entry(b)),a.house.opening(entry(a)));
  b.house.toggle(entry(b));
  b.relay(a);
  now+=150;
  a.tick(1);
  b.tick(1);
  assert.ok(occupied(a) && occupied(b));
  b.visit.leave();
  a.house.toggle(entry(a));
  a.relay(b);
  assert.equal(b.house.moves.size,0);
  assert.ok(!occupied(b));
  const fixture = {id:'cab'+a.cab.id};
  a.house.change(fixture).hp=0;
  a.house.ledger.publish(a.house,fixture);
  a.relay(b);
  assert.equal(b.house.read(fixture).hp,0);
  assert.ok(!b.room.accept(['lift',b.house.key+':V0',90,'a',[0,99,false]]));
  assert.ok(!b.room.accept(['fixture',b.house.key+':D0.3',91,'a',[1,true,1,now,2]]));
  for (const x of [a,b]) x.m.dispose();
});
