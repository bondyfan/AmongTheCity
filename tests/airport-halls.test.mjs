import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { register } from 'node:module';
import { decodeMap } from '../js/mapcodec.js';
import { PRG, SEZ, inHall } from '../js/airport-halls.js';
import { prague } from '../js/flight-lkpr.js';
import { seychelles } from '../js/flight-airports.js';
import { sezPassage, doorToward } from '../js/flight-sez.js';
import { REGIONS } from '../js/regions.js';
import { airportMarks } from '../js/airport-marks.js';
import { STAMPS, stampHeight } from '../js/terrainstamps.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { landmarkOf, landmarkSolids, solidHas, landmarkClear, LandmarkBatch } = await import('../js/landmarks.js');
const read = (path) => readFileSync(new URL('../public/data/regions/' + path, import.meta.url));
const cz = decodeMap(gunzipSync(read('cz/tiles/-23_-2.atc')));
const mahe = JSON.parse(read('mahe/tiles/1_-20.json'));

for (const [plan, tile, port] of [
  [PRG, cz, prague()],
  [SEZ, mahe, seychelles(REGIONS.mahe.airport)],
]) {
  const match = (name) => tile.buildings.filter((f) => landmarkOf(f)?.id === plan.id + '-' + name);
  const title = port.iata;
  test(title + ' replaces just the terminal and canopy, keeping their mapped rings', () => {
    const [main] = match('terminal'),
      [roof] = match('awning');
    assert.equal(match('terminal').length, 1);
    assert.equal(match('awning').length, 1);
    assert.deepEqual(landmarkSolids(roof), []);
    assert.ok(landmarkClear(plan.desk.x, plan.desk.z));
    const mesh = new LandmarkBatch();
    mesh.add(landmarkOf(main), main, plan.floor);
    assert.ok(mesh.sink.tris > 20 && mesh.sink.tris < 40000);
    assert.ok(mesh.sink.pos.every(Number.isFinite));
    const ray = landmarkSolids(main).filter((s) => s.bot <= 0.5);
    assert.ok(ray.some((s) => solidHas(s, ...plan.point(plan.left + 1, plan.row - 6.1))));
    assert.ok(ray.some((s) => solidHas(s, ...plan.point(0, plan.back + 0.1))));
    for (const x of [plan.left - 15, plan.right + 15])
      assert.ok(
        ray.some((s) => solidHas(s, ...plan.point(x, -70))),
        'solid wings'
      );
  });

  test(title + ' street furniture and check-in barriers reach above the passenger floor', () => {
    const main = match('terminal')[0];
    const solids = landmarkSolids(main).filter((s) => s.bot <= 0.5 && s.top + plan.foundation > plan.floor + 0.3);
    const blocked = (u, v) => solids.some((s) => solidHas(s, ...plan.point(u, v)));
    for (const [u, v] of [
      [0, plan.row],
      [1.55, plan.row + 4],
      [plan.seats[0], plan.front - 6],
      [0, plan.row - 6.1],
      plan === PRG ? [-6, -8] : [-13, -0.44],
    ])
      assert.ok(blocked(u, v));
    assert.ok(!blocked(0, plan.row + 1.23));
  });

  test(title + ' entrance to desks, apron passage and the reverse direction', () => {
    const main = match('terminal')[0],
      solids = landmarkSolids(main).filter((s) => s.bot <= 0.5);
    const blocked = (u, v) => solids.some((s) => solidHas(s, ...plan.point(u, v)));
    for (let v = 1; v > plan.row + 0.7; v -= 0.15)
      for (const offset of [-0.25, 0, 0.25]) assert.ok(!blocked(offset, v), 'blocked approach at ' + v);
    if (plan === PRG) assert.ok(blocked(5, plan.front - 0.1));
    const player = { pos: {} };
    const world = { heightAt: () => plan.floor - 0.18, supportY: () => plan.floor };
    const through = sezPassage(player, world, { veil() {} }, port);
    const pier = plan === PRG ? tile.buildings.find((b) => b.n === 'Prst B') : main;
    const door = doorToward(pier.o, port.stand);
    through.setAirside(door);
    for (const u of [-2.95, 0, 2.95]) {
      const [x, z] = plan.point(u, plan.row + 1.15);
      assert.ok(inHall(plan, x, z));
      assert.ok(!blocked(u, plan.row + 1.15) && blocked(u, plan.row));
      assert.ok(through.nearDesk({ x, z }));
      assert.ok(Math.abs(stampHeight(STAMPS, x, z, plan.floor + 4) - (plan.floor - 0.18)) < 1e-5);
    }
    assert.ok(!through.nearDesk({ x: plan.x, z: plan.z }));
    assert.ok(through.through(true));
    through.update(1.3, port.stand);
    assert.ok(through.nearAirside(player.pos));
    assert.ok(through.through(false));
    through.update(1.3, port.stand);
    assert.ok(through.nearDesk(player.pos));
    assert.ok(!blocked(...plan.local(player.pos.x, player.pos.z)));
    assert.equal(stampHeight(STAMPS, port.stand.x, port.stand.z, 42), 42);
    assert.equal(stampHeight(STAMPS, port.land.x, port.land.z, 42), 42);
  });
}

test('Prague map marker follows the active counters', () => {
  assert.ok(airportMarks().some((p) => p.x === PRG.desk.x && p.z === PRG.desk.z));
});

test('the Pardubice waypoint lands within reach of an open counter', async () => {
  const { terminalSteps } = await import('../js/flight-terminal.js');
  const steps = terminalSteps();
  const { x, z } = steps.target({ state: 'none' });
  assert.equal(steps.counterAt(x, z)?.no, 3);
});

test('B6 guides the player around the tail and wing and back to the real pier', async () => {
  const { apronPath, nextOnApron } = await import('../js/airport-apron.js');
  const prg = prague(),
    { stand } = prg;
  const pier = cz.buildings.find((b) => b.n === 'Prst B');
  const door = doorToward(pier.o, stand);
  const path = apronPath(prg, door);
  assert.equal(landmarkOf(pier).id, 'prg-pier-b');
  const batch = new LandmarkBatch();
  batch.add(landmarkOf(pier), pier, 355);
  assert.ok(batch.sink.tris > 20 && batch.sink.pos.every(Number.isFinite));
  for (const p of path) assert.ok(landmarkClear(p.x, p.z));
  assert.equal(path.length, 4);
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i],
      b = path[i + 1];
    assert.equal(nextOnApron(path, a, true), b);
    assert.equal(nextOnApron(path, b, false), a);
    for (let j = 0; j < 20; j++) {
      const dx = a.x + ((b.x - a.x) * j) / 20 - stand.x,
        dz = a.z + ((b.z - a.z) * j) / 20 - stand.z;
      const u = dx * Math.cos(stand.heading) - dz * Math.sin(stand.heading);
      const v = dx * Math.sin(stand.heading) + dz * Math.cos(stand.heading);
      assert.ok(Math.abs(u) > 18 || v > 20 || v < -10);
    }
  }
});
