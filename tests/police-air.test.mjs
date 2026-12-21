import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));

const { PoliceAir } = await import('../js/police-air.js');
const { Gunfire } = await import('../js/copfire.js');
const { tierFor } = await import('../js/policetune.js');
const { Scene } = await import('three');

function flight(opts = {}) {
  const ctx = { t: 0, px: 0, pz: 0, py: 230, onFoot: true, pspeed: 5, tier: tierFor(5),
    canFire: true, seen: true, down: false, lying: false };
  const shots = [];
  const air = new PoliceAir({
    groundAt: () => 230, rnd: () => 0.5,
    gunfire: { shoot(x, y, z) {
      const unit = air.units.findIndex(u => Math.hypot(u.x - x, u.z - z) < 5);
      shots.push({ t: ctx.t, x, y, z, unit });
    } },
    ...opts,
  });
  const step = () => {
    ctx.t += 1 / 60;
    ctx.pz -= ctx.pspeed / 60;
    if (ctx.pcar) ctx.pcar.z = ctx.pz;
    air.update(1 / 60, ctx);
  };
  function run(seconds) { for (let i = 0; i < Math.round(60 * seconds); i++) step(); }
  return { air, ctx, shots, step, run };
}

test('air support is exclusive to five stars and tears down its animated scene on reset', () => {
  const scene = new Scene();
  const { air, ctx, run } = flight({ scene });
  for (let stars = 0; stars <= 4; stars++) {
    ctx.tier = tierFor(stars);
    run(1);
    assert.equal(air.units.length, 0);
    assert.equal(scene.children.length, 0);
  }
  ctx.tier = tierFor(5);
  run(0.5);
  assert.equal(air.units.length, 2);
  assert.equal(scene.getObjectsByProperty('name', 'Police gunship').length, 2);
  const blades = scene.getObjectByName('Rotor'), angle = blades.rotation.y;
  run(0.1);
  assert.notEqual(blades.rotation.y, angle);
  assert.ok(scene.getObjectByName('Searchlight').visible);
  for (const u of air.units) assert.ok(u.y > ctx.py + 25 && Number.isFinite(u.heading));
  ctx.tier = tierFor(4);
  run(0.1);
  assert.equal(scene.children.length, 0);
  assert.equal(air.sees, false);
  ctx.tier = tierFor(5);
  run(1);
  air.reset();
  assert.equal(scene.children.length, 0);
  run(1);
  air.dispose();
  assert.equal(scene.children.length, 0);
});

test('both helicopters make staggered, bounded strafing runs and break off before turning', () => {
  const { air, step, shots } = flight();
  const broke = new Set();
  for (let i = 0; i < 16 * 60; i++) {
    step();
    air.units.forEach((u, j) => {
      if (u.away > 0) {
        broke.add(j);
        assert.equal(u.sees, false);
      }
    });
  }
  assert.equal(broke.size, 2);
  const starts = shots.filter((s, i) => !i || s.t - shots[i - 1].t > 1);
  assert.ok(starts.length >= 3);
  assert.deepEqual(starts.slice(0, 2).map(s => s.unit), [0, 1]);
  assert.ok(shots.length <= 6 * starts.length);
  for (let i = 1; i < starts.length; i++) assert.ok(starts[i].t - starts[i - 1].t > 2.7);
  assert.ok(shots.every(s => s.y > 260));
});

test('standstill, ragdoll, aircraft, death and absent or false firing permission all inhibit fire', () => {
  for (const patch of [{ pspeed: 0 }, { lying: true }, { onFoot: false },
    { down: true }, { canFire: undefined }, { canFire: false }, { canFire: 1 }]) {
    const { ctx, shots, run } = flight();
    Object.assign(ctx, patch);
    run(15);
    assert.equal(shots.length, 0, JSON.stringify(patch));
  }
});

test('each round requires a fresh clear path and continued flight by the player', () => {
  for (const stop of ['stop', 'withdraw', 'cover', 'roof', 'los', 'wall', 'death']) {
    let hidden = false;
    const { shots, ctx, run, step } = flight({
      los: () => !(hidden && stop === 'los'),
      city: {
        supportY: () => hidden && stop === 'roof' ? 234 : 230,
        buildingAt(x, z) {
          if (!hidden) return null;
          if (stop === 'cover') return Math.hypot(x - ctx.px, z - ctx.pz) < 0.4;
          if (stop === 'wall') return Math.abs(Math.hypot(x - ctx.px, z - ctx.pz) - 7) < 2;
          return null;
        },
      },
    });
    while (!shots.length && ctx.t < 6) step();
    assert.equal(shots.length, 1);
    hidden = true;
    if (stop === 'stop') ctx.pspeed = 0;
    if (stop === 'withdraw') ctx.canFire = false;
    if (stop === 'death') ctx.down = true;
    run(9);
    assert.equal(shots.length, 1, stop);
  }
});

test('real gunfire injures a runner and damages a fleeing car', () => {
  for (const car of [null, { x: 0, y: 230, z: 0, speed: 18, heading: 0 }]) {
    let hurt = 0;
    // At 0.25 the Box-Muller cosine is zero, so this checks actual ray intersections.
    const gunfire = new Gunfire({ rnd: () => 0.25, vitals: { damage(n) { hurt += n; } } });
    const { ctx, run } = flight({ gunfire });
    if (car) Object.assign(ctx, { pcar: car, pspeed: car.speed, onFoot: false });
    run(8);
    assert.ok(hurt > 0);
    if (car) assert.ok(car.damage > 0);
    else assert.ok(gunfire.stats.hitFoot > 0);
  }
});

test('losing sight leaves a finite search at the last fix, no tracking or automatic respawn', () => {
  const { air, ctx, run, shots } = flight();
  run(1);
  assert.ok(air.sees);
  const last = air.tz;
  ctx.seen = false;
  ctx.px = 900;
  run(3);
  assert.equal(air.sees, false);
  assert.equal(air.tz, last);
  assert.ok(air.units.every(u => Math.abs(u.x) < 200));
  run(15);
  assert.equal(air.units.length, 0);
  assert.equal(shots.length, 0);
  ctx.seen = true;
  run(1);
  assert.equal(air.units.length, 2);
});

test('the first airborne burst follows both shared warnings, even with no patrol in sight', async () => {
  const { PoliceOrders } = await import('../js/police-orders.js');
  const { air, ctx, shots, step } = flight();
  const warnings = [];
  const orders = new PoliceOrders((text, cue) => warnings.push({ t: ctx.t, cue }));
  ctx.seen = false;
  while (!shots.length && ctx.t < 18) {
    ctx.canFire = orders.update(1 / 60, ctx, air.sees);
    step();
  }
  assert.deepEqual(warnings.map(w => w.cue), ['voice_police_stop', 'voice_police_last_warning']);
  assert.ok(shots.length && shots[0].t > warnings[1].t + 3);
});

test('a bridge deck provides cover below but leaves an open street and the upper road exposed', async () => {
  const { CityWorld } = await import('../js/city.js');
  const terrain = { ready: () => true, res: 20, tile: 4800, _loads: 1,
    heightAt: x => 225 + Math.min(5, Math.max(0, Math.abs(x - 60) - 25)) };
  const roads = [{ _id: 1, t: 'primary', w: 9, br: 1, d: 1, p: [[20, 60], [100, 60]], _len: 80 }];
  const cell = { roads, rails: [], buildings: [], water: [], paved: [] };
  const city = { roads, chunkIndex: new Map([['0,0', cell]]) };
  const world = Object.assign(Object.create(CityWorld.prototype), {
    city, terrain, interiors: { supportY: () => -Infinity, hidden: new Set() },
  });
  const { air, ctx } = flight({ city: world });
  Object.assign(ctx, { px: 60, pz: 60, py: 225 });
  const deck = world.supportY(60, 60, 325);
  assert.ok(deck > 228);
  assert.equal(air._clear(60, 64, ctx, true), false);
  ctx.py = deck;
  assert.equal(air._clear(60, 64, ctx, true), true);
  ctx.py = 225;
  ctx.pz = 84;
  assert.equal(air._clear(60, 94, ctx, true), true);
});
