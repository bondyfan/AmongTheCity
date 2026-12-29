// ---- the police: chase, ram, step out, shoot --------------------------------
// The owner asked for police that "drive after me, ram me when I have stars,
// get out and shoot at me, and can kill me". Every one of those is a claim
// about what happens over time on a road, so this file is a road: a long
// straight two-way street (the ambulance test's fixture shape), a player car
// driven by the REAL vehicles.js driveStep (so a ram is the real collision
// solver, not an assertion about intent), and the real vitals module.
//
// three.js is not an npm package here, so the resolver hook is registered
// before anything that imports it. See tests/three-alias.mjs.

import test from 'node:test';
import assert from 'node:assert';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));

const { Police } = await import('../js/police.js');
const { driveStep } = await import('../js/vehicles.js');
const tune = await import('../js/policetune.js');
const { Gunfire } = await import('../js/copfire.js');
const vitals = await import('../js/vitals.js');

// mulberry32: every random draw in these tests is reproducible
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- the world ------------------------------------------------------------

function street({ x0 = -600, seg = 60, n = 60, speed = 13.9, w = 9 } = {}) {
  const N = [];
  for (let i = 0; i <= n; i++) N.push({ x: x0 + i * seg, z: 0, out: [] });
  const road = { w, br: 0, name: 'Testovací' };
  const mk = (a, b) => {
    const dx = Math.sign(b.x - a.x);
    const mid = (a.x + b.x) / 2;
    return {
      a, b, pts: [[a.x, 0], [mid, 0], [b.x, 0]], cum: [0, seg / 2, seg], len: seg, speed,
      oneway: false, road, off0: a.x, offSign: dx, fdx: dx, fdz: 0, ldx: dx, ldz: 0,
      vertAng: [0, 0, 0], mx: mid, mz: 0, twin: null,
    };
  };
  const edges = [];
  for (let i = 0; i < n; i++) {
    const f = mk(N[i], N[i + 1]), r = mk(N[i + 1], N[i]);
    f.twin = r; r.twin = f;
    N[i].out.push(f); N[i + 1].out.push(r);
    edges.push(f, r);
  }
  return edges;
}

const FLAT = { collide: () => false, surfaceY: () => ({ y: 0, road: true }), heightAt: () => 0 };
const EAST = -Math.PI / 2;           // heading whose forward is +x

function rig({ stars = 1, seed = 7 } = {}) {
  const edges = street();
  const built = [];
  const vehicles = {
    add(kind, x, z, heading) {
      const car = { kind, x, z, y: 0, heading, speed: 0, steer: 0, len: 4.6, wid: 1.82,
        mesh: { position: { set() {} }, rotation: { y: 0 }, userData: {} } };
      built.push(car);
      return car;
    },
    remove(car) { const i = built.indexOf(car); if (i >= 0) built.splice(i, 1); },
  };
  const traffic = {
    edges, cars: new Set(), world: null,
    steal(c) { this.cars.delete(c); c.ai = null; return c; },
    setSiren(c, on) { c.siren = on; },
    spawnPatrol(x, z, h) { const c = vehicles.add('octavia', x, z, h); c.police = true; return c; },
  };
  let heat = stars;
  const wanted = { stars: () => heat, add() {} };
  const said = [], orders = [];
  let t = 1000;
  const arrests = [], tackles = [];
  const pol = new Police({ traffic, vehicles, wanted, city: null, scene: null,
    rnd: rng(seed), say: (s, cue) => { said.push(s); orders.push({ s, cue, t }); }, vitals,
    onArrest: (r) => arrests.push(r), onTackle: (r) => tackles.push(r) });
  pol.clock = () => t;
  const me = { kind: 'octavia', x: 0, z: 0, y: 0, heading: EAST, speed: 0, steer: 0,
    len: 4.6, wid: 1.82, _lat: 0, yaw: 0, mesh: { userData: {} } };
  const ctx = { x: 0, z: 0, car: me, onFoot: false, y: NaN };
  return {
    pol, traffic, vehicles, built, me, said, orders, wanted, arrests, tackles,
    advance({ x = me.x, z = me.z, y = 0, car = null, lying = false } = {}) {
      t += 1 / 60;
      pol.update(1 / 60, { x, z, y, car, onFoot: !car, lying });
    },
    setStars(s) { heat = s; },
    now: () => t,
    /** One 1/60 s step: the player's physics first (as in main.js), then the police. */
    step(gas = 0, foot = false) {
      const dt = 1 / 60;
      t += dt;
      if (!foot) driveStep(me, { gas, steer: 0, brake: 0 }, dt, FLAT, pol.cars);
      ctx.car = foot ? null : me; ctx.onFoot = foot;
      ctx.x = me.x; ctx.z = me.z; ctx.y = foot ? 0 : NaN;
      vitals.update(dt, { onFoot: foot, car: foot ? null : me });
      pol.update(dt, ctx);
    },
  };
}

// Hold the player's car at `v` m/s eastward along the street (a cruise
// control on top of the real physics: whatever a ram does to the speed is
// measured BEFORE this correction each step).
function cruise(R, v, secs, onStep) {
  const n = Math.round(secs * 60);
  for (let i = 0; i < n; i++) {
    const err = v - R.me.speed;
    R.step(Math.max(-1, Math.min(1, err * 0.5)));
    // keep the car in its lane: this test is about the police, not steering
    R.me.z = 2.2; R.me.heading = EAST + (R.me.heading - EAST) * 0.9;
    onStep?.(i);
  }
}

// ---- 1. the ladder ----------------------------------------------------------

test('each star buys more cars, and the fastest never outruns a car', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(s => tune.tierFor(s).units), [1, 2, 5, 7, 9]);
  assert.equal(tune.tierFor(0), null);
  assert.equal(tune.tierFor(9).units, tune.MAX_UNITS);
  assert.equal(tune.tierFor(NaN), null);
  assert.ok(!tune.tierFor(1).ram && tune.tierFor(2).ram, 'ramming starts at two stars');
  assert.ok(!tune.tierFor(2).pit && tune.tierFor(3).pit && tune.tierFor(3).box, 'PIT and box at three');
  for (let s = 1; s <= 5; s++) assert.ok(tune.tierFor(s).vmax < 56, 'slower than the slowest car (fabia 56)');
  assert.ok(tune.tierFor(4).vmax > tune.tierFor(3).vmax && tune.tierFor(4).react < tune.tierFor(3).react,
    'four stars is faster and quicker on the trigger');
});

// ---- 2. fair shooting -------------------------------------------------------

test('a pistol is a threat close and noise far, and worse on the move', () => {
  const at = (d, mv = false, tv = 0) => tune.hitChance(d, tune.aimSigma(mv, tv, 1));
  const p10 = at(10), p25 = at(25), p50 = at(50);
  assert.ok(p10 > 0.4 && p10 < 0.65, `10 m: ${p10.toFixed(2)}`);
  assert.ok(p25 > 0.08 && p25 < 0.25, `25 m: ${p25.toFixed(2)}`);
  assert.ok(p50 < 0.07, `50 m: ${p50.toFixed(3)}`);
  assert.ok(at(10, true) < p10 * 0.6, 'a walking shooter is much worse');
  assert.ok(at(10, false, 6) < p10 * 0.75, 'a running target is harder');
});

test('the traced rounds hit as often as the model says they should', () => {
  const rnd = rng(3);
  const hurt = { n: 0, damage(v) { this.n += v; }, down: () => false };
  for (const d of [10, 25, 50]) {
    const g = new Gunfire({ scene: null, city: null, vitals: hurt, rnd });
    const N = 4000;
    let hits = 0;
    const tgt = { foot: true, x: 0, y: 0, z: 0, speed: 0 };
    for (let i = 0; i < N; i++) if (g.shoot(d, 1.42, 0, tgt, false, 1, 1) === 'foot') hits++;
    const want = tune.hitChance(d, tune.aimSigma(false, 0, 1));
    const got = hits / N;
    // the cylinder is not exactly the box the model integrates: a loose band
    assert.ok(Math.abs(got - want) < Math.max(0.06, want * 0.35),
      `${d} m: traced ${got.toFixed(3)} vs model ${want.toFixed(3)}`);
  }
});

test('a wall between stops the round', () => {
  const wallAt = { buildingAt: (x, z) => x > 4 && x < 6 };
  const hurt = { n: 0, damage(v) { this.n += v; }, down: () => false };
  const g = new Gunfire({ scene: null, city: wallAt, vitals: hurt, rnd: rng(1) });
  let through = 0;
  for (let i = 0; i < 300; i++) if (g.shoot(10, 1.42, 0, { foot: true, x: 0, y: 0, z: 0, speed: 0 }) === 'foot') through++;
  assert.equal(through, 0);
  assert.equal(hurt.n, 0);
});

// ---- 3. the chase -----------------------------------------------------------

test('one star: a unit is called in behind you and catches up at town speed', () => {
  const R = rig({ stars: 1 });
  cruise(R, 1, 0.2);                                 // let the recruiter run
  assert.equal(R.pol.units.length, 1, 'no unit drafted');
  assert.ok(R.pol.stats.spawned >= 1, 'it was not called in');
  const u = R.pol.units[0];
  const d0 = Math.hypot(u.x - R.me.x, u.z - R.me.z);
  assert.ok(d0 > 150, `called in at ${d0.toFixed(0)} m, in plain view`);
  let dMin = d0;
  cruise(R, 13, 40, () => { dMin = Math.min(dMin, Math.hypot(u.x - R.me.x, u.z - R.me.z)); });
  assert.ok(dMin < 30, `at 47 km/h it never got closer than ${dMin.toFixed(0)} m`);
  assert.equal(R.pol.stats.rams, 0, 'one star never rams');
});

test('three stars: five cars, and one of them gets AHEAD of you', () => {
  const R = rig({ stars: 3, seed: 11 });
  let maxUnits = 0, ahead = 0;
  cruise(R, 14, 45, () => {
    maxUnits = Math.max(maxUnits, R.pol.units.length);
    for (const u of R.pol.units) if (u.x > R.me.x + 10 && Math.abs(u.x - R.me.x) < 80) ahead++;
  });
  assert.equal(maxUnits, 5);
  assert.ok(ahead > 60, `no unit got in front (${ahead} steps)`);
});

test('two stars: the tail car rams you through the collision solver, and telegraphs it', () => {
  vitals.reset();
  const R = rig({ stars: 2, seed: 5 });
  let shoves = 0, prev = 0;
  cruise(R, 15, 70, () => {
    if (R.pol.P.giveSpace) assert.ok(!R.pol.units.some(u=>u.sub==='ram'));
    // a ram is visible as the player's speed being kicked UP between steps
    if (R.me.speed - prev > 0.8) shoves++;
    prev = R.me.speed;
  });
  const st = R.pol.stats;
  assert.ok(st.rams >= 2, `rams ${st.rams} (tries ${st.ramTries}, contacts ${st.contacts})`);
  assert.ok(st.ramTries >= st.rams, 'every ram was announced (horn) before contact');
  assert.ok(shoves >= 1, 'the rams never moved the player car');
});

test('three stars: a PIT turns the player car on a one-way approach', () => {
  vitals.reset();
  const R = rig({ stars: 3, seed: 21 });
  // Call the tail cars in from behind. On a two-way street five units
  // can box the driver to a standstill before a tail car catches up.
  R.traffic.edges = R.traffic.edges.filter(e => e.fdx > 0);
  let maxYaw = 0;
  cruise(R, 16, 90, () => {
    if (R.pol.P.giveSpace) assert.ok(!R.pol.units.some(u=>u.sub==='pit' || u.sub==='pitAlign'));
    maxYaw = Math.max(maxYaw, Math.abs(R.me.yaw ?? 0));
  });
  const st = R.pol.stats;
  assert.ok(st.pits >= 1, `pits ${st.pits} (tries ${st.pitTries}, rams ${st.rams})`);
  assert.ok(maxYaw > 0.8, `the PIT never spun the car (yaw ${maxYaw.toFixed(2)})`);
});

// ---- 4. stop, step out, shoot, die -----------------------------------------

test('one through three stars: stopped suspects are arrested without gunfire, first-star drivers get no PA', () => {
  for (const stars of [1, 2, 3]) for (const foot of [true, false]) {
    vitals.reset();
    const R = rig({ stars });
    for (let i = 0; i < 60 * 45 && !R.arrests.length; i++) R.advance({ car: foot ? null : R.me });
    const label = stars + (foot ? ' on foot' : ' in car');
    assert.ok(R.arrests.length, label + ': no arrest');
    assert.equal(R.pol.gunfire.stats.shots, 0, label);
    assert.equal(R.orders.length, stars === 1 && !foot ? 0 : 1, label);
    assert.equal(R.orders[0]?.cue, stars === 1 ? (foot ? 'voice_police_stop' : undefined)
      : foot ? 'voice_police_last_warning' : 'voice_police_driver_stop');
    assert.ok(R.pol.blockers.length >= 1 + R.pol.officers.out.length, 'all off-duty cars and officers block traffic');
    assert.equal(vitals.hp(), 100);
    R.pol.dispose();
  }
});

test('one star never fires or threatens to shoot, even at a fleeing driver', () => {
  vitals.reset();
  const R = rig({ stars: 1 });
  cruise(R, 12, 45);
  assert.deepEqual(R.orders, []);
  assert.equal(R.pol.gunfire.stats.shots, 0);
  assert.equal(tune.tierFor(1).lethal, false);
  assert.equal(tune.tierFor(2).lethal, true);
});

for (const stars of [2,3]) test('fleeing driver gets two commands, fire and surrender at ' + stars + ' stars', () => {
  vitals.reset();
  const R = rig({ stars, seed: 9 });
  let firstShot = null;
  cruise(R, 13, 30, () => {
    if (R.pol.gunfire.stats.shots && firstShot === null) firstShot = R.now();
  });
  assert.deepEqual(R.orders.map(o => o.cue), ['voice_police_driver_stop', 'voice_police_driver_warning']);
  assert.ok(R.orders[1].t - R.orders[0].t >= 2.7);
  assert.ok(firstShot > R.orders[1].t + 5.75, 'no time to respond');
  assert.ok(R.pol.stats.passengerShots > 0);
  const shots = R.pol.gunfire.stats.shots, hp = vitals.hp();
  R.me.speed = 0;
  for (let i = 0; i < 60 * 25 && !R.arrests.length; i++) R.advance({ car: R.me });
  assert.equal(R.pol.gunfire.stats.shots, shots);
  assert.ok(R.arrests.length > 0);
  assert.equal(vitals.hp(), hp);
  vitals.reset();
});

test('a runner can be tackled before the final warning', () => {
  vitals.reset();
  const R = rig({ stars: 1 });
  for (let i = 0; i < 60 * 30 && !R.tackles.length; i++) R.advance({ x: i * 3 / 60 });
  assert.ok(R.tackles.length > 0);
  assert.equal(R.pol.gunfire.stats.shots, 0);
  assert.equal(R.arrests.length, 0);
});

test('two stars: an officer shoots only after the warning, stopping interrupts a burst', () => {
  vitals.reset();
  const R = rig({ stars: 2 });
  let x = 0;
  for (let i = 0; i < 60 * 45 && !R.pol.gunfire.stats.shots; i++) {
    x += 5.5 / 60;
    R.advance({ x });
  }
  assert.deepEqual(R.orders.map(o => o.cue), ['voice_police_last_warning']);
  assert.equal(R.said[0], 'Zastavte, nebo budeme střílet!');
  assert.ok(R.pol.gunfire.stats.shots > 0);
  assert.ok(R.now() > R.orders[0].t + 3.4);
  const shots = R.pol.gunfire.stats.shots;
  for (let i = 0; i < 60 * 15 && !R.arrests.length; i++) R.advance({ x });
  assert.equal(R.pol.gunfire.stats.shots, shots);
  assert.ok(R.arrests.length);
  vitals.reset();
});

test('reinforcements retain their identity and withdraw at the right level', () => {
  vitals.reset();
  const R = rig();
  R.pol.gunfire.vitals = {down:()=>false,damage(){}};
  for (const stars of [1, 2, 3, 4, 5, 4, 3, 2, 1]) {
    R.setStars(stars);
    for (let i = 0; i < 60 * 6; i++) R.advance();
    const fleet = R.pol.units.map(u => u.kind).sort();
    assert.deepEqual(fleet, tune.FLEET.slice(0, tune.tierFor(stars).units).sort());
    assert.equal(R.pol.air.units.length, stars === 5 ? 2 : 0);
    if (stars === 5) assert.ok(R.pol.gunfire.stats.shots > 0);
    assert.ok(!R.pol.units.some(u => u.kind === 'tank' && u.mode === 'parked'));
  }
  R.pol.reset();
  assert.equal(R.built.length, 0);
  assert.equal(R.pol.officers.out.length, 0);
  assert.equal(R.pol.air.units.length, 0);
});

test('five stars: tanks and officers can kill a fleeing player but cease when down', () => {
  vitals.reset();
  const R = rig({ stars: 5, seed: 9 });
  for (let i = 0; i < 60 * 60 && !vitals.down(); i++) {
    const a = i / 60 * 0.6;
    R.advance({ x: Math.cos(a) * 10, z: Math.sin(a) * 10 });
  }
  assert.ok(R.pol.stats.cannonShots > 0, 'ground armour never fired');
  assert.ok(R.pol.gunfire.stats.hitFoot > 0);
  assert.ok(vitals.down(), 'not lethal');
  const shots = R.pol.gunfire.stats.shots;
  for (let i = 0; i < 120; i++) R.advance({ x: i * 0.1 });
  assert.equal(R.pol.gunfire.stats.shots, shots);
  assert.equal(R.pol.air.units.length, 0);
  vitals.revive();
  vitals.reset();
});

test('no stars, no police: everything goes away', () => {
  const R = rig({ stars: 2, seed: 2 });
  cruise(R, 14, 20);
  assert.ok(R.pol.units.length > 0);
  R.setStars(0);
  cruise(R, 25, 40);
  assert.equal(R.pol.units.length, 0);
  assert.equal(R.pol.officers.out.length, 0);
});

// Review, 25 Nov 2026: a two-man unit parks, one officer is killed (a fist,
// js/copfists.js, or a car), his partner walks back and gets in. The car used
// to read that as nobody left to drive: it went silent, `dead`, and stood
// there with the partner inside until you were far away. The survivor drives
// off and rejoins, and the next time it stops he gets out again.
test('a unit that lost one of two men drives off with the other, and puts him out again', async () => {
  const { CopTargets, copBody } = await import('../js/copfists.js');
  vitals.reset();
  const R = rig({ stars: 2, seed: 4 });
  cruise(R, 12, 30);
  R.me.speed = 0;
  const O = R.pol.officers;
  let u = null;
  for (let i = 0; i < 60 * 40 && !u; i++) {
    R.step(0, true);
    const crew = O.out.filter((r) => r.state !== 'down');
    if (crew.length >= 2 && crew[0].unit === crew[1].unit) u = crew[0].unit;
  }
  assert.ok(u, 'no two-man crew got out');
  const [a, b] = O.out.filter((r) => r.unit === u);
  // A is punched dead
  const cops = new CopTargets(O);
  cops.hurt(copBody(a), { dmg: 999 });
  cops.react(copBody(a), 'dead', { hit: 'hitChest' }, R.me.x, R.me.z);
  // B is called back to the car (as the chase would when you drive off)
  const partnerGeneration = b.gen;
  O.recall(u);
  let left = false, wentDead = false, siren = true;
  for (let i = 0; i < 60 * 10 && !left; i++) {
    R.step(0, true);
    if (u.dead) wentDead = true;
    if (u.car && u.car.siren === false) siren = false;
    if (u.mode !== 'parked') left = true;
  }
  // A second patrol can reuse the released slot while this car waits to leave.
  assert.ok(b.free || b.gen !== partnerGeneration, 'the partner never got back in');
  assert.equal(O.allIn(u), true);
  assert.equal(O.dead(u), 1);
  assert.equal(wentDead, false, 'a car with a live man at the wheel was written off');
  assert.equal(siren, true, 'the siren went quiet with a man still in the car');
  assert.ok(left, `the car is still standing there (${u.mode})`);
  // the chase goes on: the next time it stops by a man on foot, he gets out
  let again = false;
  for (let i = 0; i < 60 * 60 && !again; i++) {
    R.step(0, true);
    again = O.out.some((r) => r.unit === u && r.state !== 'down');
  }
  assert.ok(again, 'the survivor never got out again: the dead record blocked the deploy');
  vitals.reset();
});

test('two-way road: a late blocker can intercept a fleeing driver after the warning, ahead of the tail', () => {
  vitals.reset();
  const R = rig({ stars: 3, seed: 21 });
  let blocked = false;
  cruise(R, 16, 30, () => {
    // The usual first oncoming car passes during the order. Bring in the
    // third unit only once the driver has ignored the full warning.
    if (R.pol.P.giveSpace) {
      if (R.pol.units.length === 2) R.pol._recruitAt = R.now() + .1;
      assert.ok(!R.pol.units.some(u => u.sub === 'block'));
    }
    if (!blocked && R.pol.units.some(u => u.sub === 'block' && u.car._rammedT > 0)) {
      assert.ok(R.me.x - R.pol.units[0].x > 7);
      assert.ok(R.me.speed < 8);
      blocked = true;
    }
  });
  assert.ok(blocked);
  assert.equal(R.arrests.length, 0);
  assert.ok(R.pol.gunfire.stats.shots > 0);
  for (let i=0; i<60*10 && !R.pol.stats.deploys; i++) R.step(-1);
  assert.ok(R.pol.stats.deploys > 0);
  vitals.reset();
});

test('pursuit cars keep their own surface through a player jump, then remain grounded with crew out', () => {
  vitals.reset();
  const R = rig({ stars: 1 });
  const base = 220;
  const surface = (x, z) => base + x * 0.02;
  R.traffic.world = {
    terrain: { heightAt: surface },
    surfaceY(x, z, near) {
      // An overpass exists over this street. No hint may select its deck.
      return { y: surface(x, z) + (near > surface(x, z) + 4 ? 6 : 0.2), road: true };
    },
  };
  let free = 0, parked = 0;
  for (let i = 0; i < 60 * 25; i++) {
    R.advance({ y: base + 0.2 + Math.abs(Math.sin(i * 0.06)) * 1.65 });
    const u = R.pol.units[0];
    assert.ok(u);
    assert.ok(Math.abs(u.y - surface(u.x,u.z) - 0.2) < 1e-5, u.mode + ' followed the jumping player');
    assert.equal(u.car.y, u.y);
    if (u.mode === 'free') free++;
    if (u.mode === 'parked') parked++;
  }
  assert.ok(free > 30 && parked > 60);
  const u = R.pol.units[0];
  u.y = u.car.y = surface(u.x, u.z) + 6;
  R.pol.P.y = base;
  assert.equal(R.pol._freeY(u), u.y, 'a car already on the overpass fell to the player below');
  R.traffic.world = null;
  assert.equal(R.pol._freeY(u), u.y, 'a missing surface copied the player height');
  R.pol.reset();
});

test('reinforcements respect a stationary tank and can drive out of an overlap', async () => {
  const { blockedMove } = await import('../js/police-clearance.js');
  const tank = { x: 0, z: 0, y: 1, heading: 0, len: 6.4, wid: 3.12 };
  const pol = { _pool: [{car: tank}] };
  const car = { x: -5.2, z: 0, y: 1, heading: EAST, len: 5.4, wid: 2.32 };
  assert.equal(blockedMove(pol, car, -4, 0, EAST), true);
  car.x = -3;
  assert.equal(blockedMove(pol, car, -4, 0, EAST), false);
  car.y = 7;
  assert.equal(blockedMove(pol, car, -2, 0, EAST), false);
});

test('four and five: real shots on a stationary valid target, no cuffs or warnings, silence after death', () => {
  for (const stars of [4,5]) for (const driving of [false,true]) {
    vitals.reset();
    const R=rig({stars});
    const step=()=>R.advance({car:driving ? R.me : null});
    for(let i=0;i<60*50 && !vitals.down();i++) step();
    const n=R.pol.gunfire.stats.shots;
    assert.ok(n>0,stars+' stars, driving '+driving);
    assert.ok(vitals.down());
    for(let i=0;i<120;i++) step();
    assert.equal(R.pol.gunfire.stats.shots,n);
    assert.deepEqual([R.arrests.length,R.tackles.length,R.orders.length],[0,0,0]);
    R.pol.dispose();
    vitals.revive();
  }
  vitals.reset();
});

test('a stopped car beyond the reach of the road still takes fire at four stars', () => {
  vitals.reset();
  const R = rig({ stars:4 });
  R.me.z = 72;
  for (let i=0; i<60*50 && !R.pol.gunfire.stats.hitCar; i++) R.advance({car:R.me});
  assert.ok(R.pol.stats.deploys > 0);
  assert.ok(R.pol.gunfire.stats.hitCar > 0);
  assert.deepEqual([R.arrests.length,R.tackles.length,R.orders.length],[0,0,0]);
  R.pol.dispose();
  vitals.reset();
});

test('three to four interrupts cuffing, even without contact, and lowering to three permits surrender', () => {
  vitals.reset();
  const R=rig({stars:3});
  const O=R.pol.officers;
  for(let i=0;i<60*50 && !O.out.some(r=>r.cuffT>.35);i++) R.advance();
  assert.ok(O.out.some(r=>r.cuffT>.35));
  assert.equal(R.arrests.length,0);
  R.pol.city={buildingAt:()=>true};
  R.setStars(4);
  for(let i=0;i<90;i++) R.advance();
  assert.ok(O.out.every(r=>!r.cuffT && r.state!=='seize'));
  assert.equal(R.pol.gunfire.stats.shots,0);
  assert.equal(R.arrests.length,0);
  R.pol.city=null;
  for(let i=0;i<120 && !R.pol.gunfire.stats.shots;i++) R.advance();
  assert.ok(R.pol.gunfire.stats.shots>0);
  assert.equal(R.orders.length,1);
  const n=R.pol.gunfire.stats.shots;
  R.setStars(3);
  for(let i=0;i<60*15 && !R.arrests.length;i++) R.advance();
  assert.equal(R.pol.gunfire.stats.shots,n);
  assert.ok(R.arrests.length);
  assert.equal(R.orders.length,2);
  R.pol.reset();
  assert.equal(R.pol.orders.order,null);
  assert.equal(O.out.length,0);
  vitals.reset();
});

test('two stars: a stationary shooter who keeps firing gets a warning and actual return fire', () => {
  vitals.reset();
  const R=rig({stars:2});
  for(let i=0;i<60*50 && !R.pol.gunfire.stats.shots;i++) {
    if(i%30===0) R.pol.orders.fired();
    R.advance();
  }
  assert.ok(R.pol.gunfire.stats.shots>0);
  assert.equal(R.orders.length,1);
  assert.ok(R.now()>=R.orders[0].t+3.4);
  assert.equal(R.arrests.length,0);
  vitals.reset();
});

test('after cuffing, a muzzle inside the player can hit, but cannot bypass a close door', () => {
  const city = { interiors:{ traceImpact:o=>o.z < -.4 ? { distance:.2, kind:'door', point:{} } : null } };
  const gun = new Gunfire({city, rnd:rng(7), vitals:{damage(){}}});
  const target = {foot:true,x:0,y:0,z:0,speed:0};
  const shoulder = {x:0,y:1.88,z:-.47};
  const fire = () => gun.shoot(0,1.42,-.23,target,false,1,1,false,null,{shoulder});
  assert.equal(fire(),'blocked');
  assert.equal(gun.stats.shots,0);
  city.interiors = null;
  assert.equal(fire(),'foot');
  assert.equal(gun.stats.hitFoot,1);
  assert.ok(gun.stats.dmg > 0);
});

test('an intervening car or door blocks the actual shot before it is counted', () => {
  const door = {traceImpact:()=>({distance:2,kind:'door',point:{x:0,y:1,z:2}})};
  const cars=[{x:0,y:0,z:4,heading:0}];
  const city={interiors:door};
  const gun=new Gunfire({city, cars:()=>cars,rnd:()=>.25,vitals:{damage(){}}});
  const fire=()=>gun.shoot(0,1.3,0,{foot:true,x:0,y:0,z:10,speed:0},false);
  assert.equal(fire(),'blocked');
  city.interiors=null;
  assert.equal(fire(),'blocked');
  assert.equal(gun.stats.shots,0);
  cars.length=0;
  assert.equal(fire(),'foot');
  assert.equal(gun.stats.shots,1);
});

test('one responding unit escalates exactly once, then both PA orders precede gunfire', async () => {
  const wanted = await import('../js/wanted.js');
  vitals.reset();
  wanted.reset();
  wanted.add('kradez');
  const R = rig({seed:9});
  R.pol.wanted = wanted;
  const horns = [], changes = [], shots = [];
  R.pol.warning.update = (u,bark) => { if (bark) horns.push(R.pol.orders.sirenTime); };
  cruise(R,12,42,i=>{
    if (R.pol.orders.escalate) changes.push([R.pol.orders.sirenTime,wanted.stars(),R.now()]);
    if (R.pol.gunfire.stats.shots && !shots.length) shots.push(R.now());
    if (i%15===0) R.pol.orders.fired();
  });
  assert.deepEqual(horns.map(Math.round),[4]);
  assert.equal(changes.length,1);
  assert.ok(Math.abs(changes[0][0]-10)<1e-8);
  assert.equal(changes[0][1],2);
  assert.deepEqual(R.orders.map(x=>x.cue),['voice_police_driver_stop','voice_police_driver_warning']);
  assert.ok(R.orders[0].t >= changes[0][2]);
  assert.ok(shots[0] > R.orders[1].t+5.75);
  R.pol.dispose();
  wanted.reset();
});

test('the first-star clock requires a moving, responding tail, not just a sight flag', async () => {
  const {followingPatrol} = await import('../js/police-siren.js');
  const player={x:0,z:0,car:{speed:10},fx:1,fz:0};
  const u={x:-10,z:0,speed:12,heading:EAST,sees:true,car:{siren:true}};
  for (const patch of [{speed:0},{heading:-EAST},{x:20},{x:-89},{sees:false},
    {mode:'parked'},{car:{siren:false}},{dead:true},{release:true},{cordon:{}}]) {
    const other={...u,...patch};
    assert.equal(followingPatrol([other],player),null);
    assert.equal(followingPatrol([other,u],player),u);
  }
});

test('the synthesized wail wraps smoothly and the short horn is bounded',async()=>{
  const {sirenBuffer} = await import('../js/police-siren.js');
  const ctx={createBuffer:(_,n,rate)=>{
    const data=new Float32Array(n);
    return {getChannelData:()=>data,duration:n/rate};
  }};
  const wail=sirenBuffer(ctx),horn=sirenBuffer(ctx,true);
  assert.equal(sirenBuffer(ctx),wail);
  assert.equal(wail.duration,4);
  assert.equal(horn.duration,.52);
  const x=wail.getChannelData(0);
  // The seam lies on the steep rising edge, one sample before phase zero.
  // Its slope should continue into the next sample without a sudden jump.
  const across=x[0]-x.at(-1), after=x[1]-x[0];
  assert.ok(across>0 && Math.abs(across-after)<.025);
  for (const buf of [wail,horn]) {
    const y=buf.getChannelData(0);
    assert.ok(y.every(v=>Number.isFinite(v) && Math.abs(v)<=1));
    assert.ok(y.some(v=>Math.abs(v)>.65));
  }
});

test('refusing a stop never blocks an actual crime or promotes a new search',async()=>{
  const w=await import('../js/wanted.js');
  w.reset();
  assert.equal(w.ignoreStopOrder(),false);
  w.add('kradez');
  w.update(.25); w.update(.25);
  assert.equal(w.ignoreStopOrder(),true);
  assert.equal(w.heat(),45);
  assert.equal(w.lastStarEvent().reason,'neuposlechnuti');
  assert.equal(w.ignoreStopOrder(),false);
  assert.equal(w.add('naraz'),50);
  assert.equal(w.stars(),3);
  assert.equal(w.ignoreStopOrder(),false);
  w.clear();
  w.add('kradez');
  w.update(.25); w.update(.25);
  w.add('strelba');
  assert.equal(w.stars(),2);
  assert.equal(w.ignoreStopOrder(),false);
  assert.equal(w.heat(),48);
  w.reset();
});
