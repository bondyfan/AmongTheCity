import test from 'node:test';
import assert from 'node:assert/strict';
import { bootCity, loadAround } from './flow-harness.mjs';

const city = await bootCity();
const { CityWorld, conformTerrainTile } = await import('../js/city.js');
const { Terrain } = await import('../js/terrain.js');
const { driveStep } = await import('../js/vehicles.js');
const { Player } = await import('../js/player.js');
const { underBridgeY } = await import('../js/roadlevels.js');
const THREE = await import('three');

function worldOf(city, terrain) {
  return Object.assign(Object.create(CityWorld.prototype), {
    city, terrain, ground: { classAt: () => 0 },
    interiors: { supportY: () => -Infinity, hidden: new Set(), pushOut: () => false, isActive: () => false },
  });
}

const dt = 1 / 60;
const coast = { gas: 0.25, steer: 0, brake: 0 };
function car(x, z, y, heading, speed = 13) {
  return { x, z, y, heading, speed, steer: 0, len: 4.7, wid: 1.81, kind: 'octavia', offroad: 0 };
}

const terrain = new Terrain();
await loadAround(city, 1019, -28);
terrain.ensure(1019, -28, 2400);
while (terrain._pending.size) await new Promise(resolve => setTimeout(resolve, 10));
for (const tz of [-1, 0]) {
  assert.ok(terrain.grids.get('0,' + tz));
  conformTerrainTile(terrain, city, 0, tz);
}
const town = worldOf(city, terrain);

test('Kyjevská: keep both lanes of Kapitána Jaroše below the girders in both directions', () => {
  const cx = 2404.09, cz = 24.25;
  for (const dir of [-1, 1]) {
    const lower = car(cx - dir * 24, cz + dir * 2.4, 224, -dir * Math.PI / 2);
    const upper = car(cx - dir * 4.74, cz - dir * 23.53, 230, -Math.atan2(dir * 58.9, -dir * 292.4));
    for (const c of [upper, lower]) c.y = town.heightAt(c.x, c.z, c.y);
    let under = 0;
    for (let frame = 0; frame < 230; frame++) {
      for (const [c, other] of [[lower, upper], [upper, lower]]) {
        const old = c.y;
        driveStep(c, coast, dt, town, [other]);
        assert.ok(Math.abs(c.y - old) < .25, 'changed decks');
        assert.equal(c.impactV, 0);
      }
      if (Math.abs(lower.x - cx) < 3) {
        const gap = town.heightAt(lower.x, lower.z) - lower.y;
        assert.ok(gap > 5.1, 'insufficient clearance: ' + gap);
        under++;
      }
    }
    assert.ok(under > 10 && dir * (lower.x - cx) > 20 && dir * (upper.z - cz) > 20);
  }
});

test('Kyjevská: the mapped bridge railing must not create a fence across the lower road', async () => {
  const { bridgeFenceSpans, bridgeParapet } = await import('../js/mwroadside.js');
  const f = city.barriers.find(b => b.p.some(([x,z]) => x === 2414.2 && z === 43.5));
  assert.ok(f?.se);
  const spans = bridgeFenceSpans(city, f);
  assert.ok(spans?.size);
  for (let z = 18; z < 31; z++) {
    const x = 2414.2 + (z - 43.5) * 7.8 / 38.8;
    assert.ok(bridgeParapet(spans, x, z, .197, .98));
    assert.ok(!bridgeParapet(spans, x, z, 1, 0));
    assert.ok(!bridgeParapet(spans, x + 5, z, .197, .98));
  }
  assert.equal(bridgeFenceSpans(city, { ...f, h: 2.5 }), null);
});

test('Pardubice: the outer wheels can cross the kerb under both flyovers', () => {
  // 17. listopadu below Hlaváčova, S. K. Neumanna below Kapitána Jaroše.
  // The lower ribbon ends under the car for a few metres at both shoulders.
  for (const [x, z, h] of [[1013.2304, -41.8846, -3.08492], [1675.0777, 32.3978, -0.04459]]) {
    for (const dir of [1, -1]) {
      const d = dir === 1 ? 0 : 28;
      const c = car(x - d * Math.sin(h), z - d * Math.cos(h), 217, dir === 1 ? h : h + Math.PI);
      c.y = town.heightAt(c.x, c.z, c.y);
      const startZ = c.z;
      let separation = 0;
      for (let i = 0; i < 135; i++) {
        const y = c.y;
        driveStep(c, coast, dt, town, []);
        assert.ok(Math.abs(c.y - y) < 0.45, `step ${y} to ${c.y} at ${c.x},${c.z}`);
        separation = Math.max(separation, town.surfaceY(c.x, c.z).y - c.y);
      }
      assert.ok(separation > 4, 'did not pass under the deck');
      assert.ok(Math.abs(c.z - startZ) > 25, 'stopped short');
    }
  }
});

test('Hlaváčova: both approaches carry a car over moving traffic in both directions', () => {
  for (const dir of [1, -1]) {
    const upper = car(1019.3 - dir * 27.78, -28.2 - dir * 3.535, 222.5, -1.6974 + (dir < 0 ? Math.PI : 0));
    const lower = car(1019.3 - dir * 1.59, -28.2 - dir * 27.95, 217, -3.08492 + (dir < 0 ? Math.PI : 0));
    for (const c of [upper, lower]) c.y = town.surfaceY(c.x, c.z, c.y).y;
    let closest = Infinity;
    for (let i = 0; i < 244; i++) {
      const y = upper.y;
      driveStep(upper, coast, dt, town, [lower]);
      driveStep(lower, coast, dt, town, [upper]);
      assert.ok(Math.abs(upper.y - y) < 0.25, `deck step at ${upper.x}: ${upper.y - y}`);
      assert.equal(upper.impactV, 0);
      assert.equal(lower.impactV, 0);
      const gap = Math.hypot(upper.x - lower.x, upper.z - lower.z);
      closest = Math.min(closest, gap);
      if (gap < 2) assert.ok(upper.y - lower.y > 4);
    }
    assert.ok(closest < 0.5, `missed crossing by ${closest}`);
    assert.ok(dir * (upper.x - 1019.3) > 24 && dir * (lower.z + 28.2) > 24);
  }
});

function emptyCell() { return { roads: [], rails: [], buildings: [], water: [], paved: [] }; }

test('a late bridge extends over the cell boundary, leaving its lower floor usable', () => {
  const local = emptyCell(), next = emptyCell();
  const t = { heightAt: () => 210, ready: () => true };
  const w = worldOf({ chunkIndex: new Map([['0,0', local], ['1,0', next]]) }, t);
  const c = car(119, 60, 210, 0, 0);
  driveStep(c, coast, dt, w, []);
  next.roads.push({ br: 1, d: 1, w: 9, t: 'residential', p: [[121, 10], [121, 110]], _len: 100,
    _bridgeProfile: { terrain: t, ready: true, start: 216, end: 216, deck: 216, m0: 0, m1: 0, r0: 6, r1: 6 } });
  driveStep(c, coast, dt, w, []);
  assert.ok(c.y < 210.2 && !c.air, 'the tile lifted a stationary car onto its deck');
  assert.equal(w.surfaceY(119, 60, 210).road, false);
  assert.equal(w.surfaceY(119, 60).y, 216.2);
  assert.equal(w.surfaceY(119, 60, 216).y, 216.2);
  assert.ok(w.heightAt(119, 60, 216) >= 216);
  next.roads = [];
  assert.ok(w.surfaceY(119, 60, 216).y < 211, 'evicted span still present');
});

test('an overhead car cannot push the driver away from the door during exit', () => {
  const c = car(1019.3, -28.2, 217, 0, 0);
  c.y = town.surfaceY(c.x, c.z, c.y).y;
  const exit = hulls => {
    const scene = new THREE.Scene();
    const p = new Player(scene, c.x, c.z, 0, 'test:exit');
    c.mesh = new THREE.Group();
    scene.add(c.mesh);
    p._world = town;
    town.carHulls = () => hulls;
    p.setInCar(c);
    assert.ok(p.beginExit());
    const landing = [p.exiting.tx, p.exiting.tz, p.exiting.ty];
    const input = { moveX: 0, moveZ: 0, keys: new Set() };
    for (let i = 0; i < 300; i++) {
      if (i > 90) input.moveZ = -1;
      p.update(dt, { world: town, input, camYaw: 0 });
      assert.ok(p.y < 220);
    }
    assert.ok(!p.exiting && p.pos.z < -35, JSON.stringify(p.pos));
    return landing;
  };
  try {
    const alone = exit([c]);
    const above = car(alone[0], alone[1] + 0.15, town.surfaceY(c.x, c.z).y, Math.PI / 2, 0);
    assert.deepEqual(exit([c, above]), alone);
  } finally { delete town.carHulls; }
});

test('the boom stays below the soffit even with both endpoints outside the bridge', () => {
  const lens = { x: 1019.3, z: -39, y: 228 };
  const y = underBridgeY(town, 1019.3, 218.2, -19, lens);
  assert.ok(y < 223 && y > 218, `lens at ${y}`);
  assert.equal(underBridgeY(town, 1019.3, 224, -28, lens), lens.y);
});

test('a tile re-fitting an occupied span keeps only its own car on it', () => {
  const local = emptyCell();
  const t = { heightAt: () => 210, ready: () => true };
  const w = worldOf({ chunkIndex: new Map([['0,0', local]]) }, t);
  const profile = { terrain: t, ready: true, start: 216, end: 216, deck: 216, m0: 0, m1: 0, r0: 6, r1: 6 };
  local.roads.push({ _id: 42, br: 1, d: 1, w: 9, t: 'residential', p: [[10, 60], [110, 60]], _len: 100,
    _bridgeProfile: profile });
  const a = car(60, 60, 216.2, 0, 0), b = car(60, 60, 210, 0, 0);
  const tick = () => {
    driveStep(a, coast, dt, w, [b]);
    driveStep(b, coast, dt, w, [a]);
  };
  tick();
  profile.deck = profile.start = profile.end = 219;
  tick();
  assert.equal(a.y, 219.2);
  assert.equal(a.air, 0);
  assert.ok(b.y < 211);
});

test('the cutting continues outside the span as its shoulder meets the terrain grid', () => {
  // Western cycle track of 17. listopadu, approaching the edge of Hlaváčova.
  const c = car(1010.45, -43, 217, -3.077);
  c.y = town.heightAt(c.x, c.z, c.y);
  for (let i = 0; i < 122; i++) {
    const y = c.y;
    driveStep(c, coast, dt, town, []);
    assert.ok(Math.abs(c.y - y) < 0.55, `step at ${c.z}: ${y} to ${c.y}`);
  }
});

test('Kyjevská and Štrossova: a bump under the span is not an approach ramp', () => {
  // Crossing a cell boundary with the wheels briefly clear of the ground.
  const contact = { x: 2400.11, z: -19.09, y: 222.25 };
  const top = town.surfaceY(2399.89, -19.05).y;
  const below = town.surfaceY(2399.89, -19.05, 223.08, contact).y;
  assert.ok(top > 224 && below < 222.5, `deck ${top}, ground ${below}`);
  // It is still possible to land on that same span from above.
  assert.equal(town.surfaceY(2399.89, -19.05, top + 0.1, contact).y, top);
});
