import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));

const T = await import('three');
const { driveStep, kindOf } = await import('../js/vehicles.js');
const { driveMoto, startMotor } = await import('../js/motocross/drive.js');
const { MX, YZ } = await import('../js/motocross/spec.js');
const { offroadWheels, mudAt, soilWetness } = await import('../js/offroad-contact.js');
const { climate, sampleClimate } = await import('../js/climate.js');
const { SURF } = await import('../js/surfaces.js');
const { moisture } = await import('../js/forest-habitat.js');
const { smooth } = await import('../js/ground-contact.js');

const idle = { keys: new Set(), moveZ: 0, moveX: 0 };
const gas = { ...idle, moveZ: -1 };
const rain = () => Object.assign(climate, { rain: 1, wet: 1, soilWet: 1, snow: 0 });
const zero = () => 0;
const field = () => ({ road: false, y: 0 });
const paved = () => ({ road: true, y: 0 });
const dt = 1 / 60;

function rig(surfaceY = field, kind = 'octavia') {
  const { len, wid } = kindOf(kind);
  const world = { surfaceY, supportY: zero, heightAt: zero, collide: () => false };
  const pose = { x: 0, y: 0, z: 0, heading: 0, steer: 0 };
  const car = { ...pose, len, wid, kind, speed: 0 };
  const bike = { ...pose, type: MX, v: 0, scale: .9, floor: 0, grade: 0,
    gear: 0, stand: 1, spin: 0 };
  startMotor(bike);
  const env = { world };
  function step(ctl = {}, input = idle, delta = dt) {
    driveStep(car, ctl, delta, world);
    driveMoto(bike, delta, input, env);
  }
  return { car, bike, world, step };
}

function plane(world, id) {
  const g = new T.PlaneGeometry(30, 30).rotateX(-Math.PI / 2);
  g.setAttribute('surf', new T.Uint8BufferAttribute([id, id, id, id], 1));
  const group = new T.Group().add(new T.Mesh(g, new T.MeshBasicMaterial()));
  world.built = new Map([['0,0', group]]);
}

test('a single rain history soaks and dries the field, even with no vehicles', t => {
  const region = { czech: true, origin: { lat: 50, lon: 15 } };
  function series(step) {
    delete climate.soilTime;
    delete climate.soilWet;
    const readings = [];
    for (let sec = 0; sec <= 240; sec += step) {
      const weather = sec > 0 && sec <= 30 ? 'rain' : 'clear';
      Object.assign(climate, sampleClimate(Date.UTC(2026, 6, 3) + sec * 1000, region, { weather }));
      if ([0, 5, 30, 45, 120, 240].includes(sec)) readings.push(soilWetness());
    }
    return readings;
  }
  const a = series(.5), b = series(5);
  assert.ok(a.every((v, i) => Math.abs(v - b[i]) < 1e-10));
  assert.ok(a[0] === 0 && a[1] > .2 && a[1] < a[2] && a[2] > .9);
  assert.ok(a[2] > a[3] && a[3] > a[4] && a[4] > a[5] && a[5] < .11);
  t.diagnostic('Soil at 0, 5, 30, 45, 120 and 240 s: ' + a.map(v => v.toFixed(3)));
});

test('rare dry pockets, woodland shade and stable absolute coordinates including negative tiles', t => {
  let dry = 0, wet = 0, woods = 0;
  for (let x = -50; x < 50; x++) for (let z = -50; z < 50; z++) {
    const m = mudAt(x, z, SURF.meadow, 0, 0);
    const r = mudAt(x, z, SURF.meadow, 1, 0);
    const f = mudAt(x, z, SURF.forest, 0, 0);
    const moistureHere = moisture(x, z) + .075 * Math.sin(1.37 * x + 1.91 * z);
    assert.equal(f, smooth(.74, 1.07, moistureHere + .11));
    assert.ok(r >= m && f >= m && f <= 1 && r <= 1);
    assert.equal(mudAt(x, z, SURF.meadow, 0, 0), m);
    dry += m > .1; wet += r > .1; woods += f > .1;
  }
  assert.ok(dry > 40 && dry < 1000 && woods > dry && wet > woods && wet < 9000);
  t.diagnostic('Patches above 10% per 10000 (dry meadow, dry forest, rain): ' + [dry, woods, wet]);
});

test('same tyre location, same mud on both vehicles, no sampling or consumption by readers', () => {
  rain();
  let reads = 0;
  const { car, bike, world, step } = rig(() => { reads++; return field(); });
  plane(world, SURF.forest);
  car.x = car.wid * .42;
  car.z = car.len * .3;
  bike.z = YZ.frontF * bike.scale;
  assert.deepEqual(offroadWheels(car), []);
  assert.deepEqual(offroadWheels(null), []);
  step();
  const c = offroadWheels(car), b = offroadWheels(bike), n = reads;
  assert.equal(c.length, 4);
  assert.equal(b.length, 2);
  assert.equal(c[0].id, SURF.forest);
  assert.equal(c[0].mud, b[0].mud);
  assert.ok(c[0].mud > .7 && c[0].grass > 0);
  assert.equal(c[0].mud, mudAt(0, 0, SURF.forest));
  for (let i = 0; i < 10; i++) {
    assert.equal(c, offroadWheels(car));
    assert.equal(b, offroadWheels(bike));
  }
  assert.equal(reads, n);
  assert.ok([...c, ...b].every(p => p.grounded && p.treadSpeed === 0 && !p.slip));
  step();
  assert.equal(c, offroadWheels(car));
  assert.equal(b, offroadWheels(bike));
});

test('hard surfaces, an occupied bridge deck, interior and snow exclude vegetation and mud', () => {
  rain();
  for (const id of [SURF.concrete, SURF.paving, SURF.asphalt, SURF.gravel, SURF.paint,
    'bridge', 'indoor', 'garage', 'snow', 'water']) {
    const { car, bike, world, step } = rig(id === 'bridge' ? (x,z,y,p) => {
      if (p) { p.span = 1; p.loose = .6; }
      return paved();
    } : field);
    plane(world, typeof id === 'number' ? id : SURF.forest);
    if (id === 'indoor') world.stores = { covered: () => true };
    if (id === 'garage') world.interiors = { modelAt: () => ({}) };
    if (id === 'water') world.mats = { water: world.built.get('0,0').children[0].material };
    climate.snow = id === 'snow' ? 1 : 0;
    step({ gas: 1 }, gas);
    for (const p of [...offroadWheels(car), ...offroadWheels(bike)]) {
      assert.equal(p.mud, 0, String(id));
      assert.equal(p.grass, 0, String(id));
    }
  }
});

test('a split verge separates drive, braking and reverse by wheel and driven axle', () => {
  rain();
  const split = x => x > 0 ? field() : paved();
  for (const kind of ['octavia', 'bmw']) for (const sign of [-1, 1]) {
    const { car, step } = rig(split, kind);
    for (let i = 0; i < 9; i++) step({ gas: sign });
    const p = offroadWheels(car);
    assert.deepEqual(p.map(w => !!w.grass), [false, true, false, true]);
    const driven = kind === 'octavia' ? 1 : 3;
    assert.ok(sign * p[driven].treadSpeed > Math.abs(car.speed) + 1);
    assert.equal(p[driven - 1].treadSpeed, car.speed);
    assert.ok(p[driven].slip > p[4 - driven].slip);
    assert.ok(car.offroad > 0 && car.offroad < .5);
    car.speed = sign * 12;
    step({ gas: -sign });
    assert.ok(Math.abs(p[1].treadSpeed) < Math.abs(p[0].treadSpeed));
    step({ brake: true });
    assert.ok(p[0].treadSpeed !== 0 && p[2].treadSpeed === 0 && p[3].slip > .9);
  }
});

test('rear spin at launch, front lift, locked rear, flight and teleport never leave stale emitters', () => {
  rain();
  const { car, bike, step } = rig(x => x > 50 ? paved() : field());
  step({ gas: 1 }, gas);
  const p = offroadWheels(bike);
  assert.ok(p[1].treadSpeed > bike.v && p[1].slip > p[0].slip);
  bike.v = 8; bike.lift = .4;
  step({}, gas);
  assert.ok(!p[0].grounded && !p[0].mud && p[1].grounded);
  step({}, { ...idle, keys: new Set(['Space']) });
  assert.equal(p[1].treadSpeed, 0);
  assert.ok(p[1].slip > .65);
  car.y = bike.y = bike.height = 1;
  car.air = .1; bike.air = true;
  step({ gas: 1 }, gas);
  for (const v of [car, bike]) {
    assert.ok(offroadWheels(v).every(w => !w.grounded && !w.slip && !w.grass && !w.mud && !w.treadSpeed));
    v.x = 100;
    assert.deepEqual(offroadWheels(v), []);
    v.y = 0; v.air = 0;
  }
  bike.v = bike.height = bike.lift = car.speed = 0;
  step();
  for (const v of [car, bike]) {
    assert.ok(offroadWheels(v).every(w => w.x > 98 && w.grounded && !w.slip && !w.grass && !w.mud && !w.treadSpeed));
  }
});

test('mud reduces acceleration and increases coasting resistance without changing a road', t => {
  function run(soilWet, fps, surface) {
    rain();
    climate.soilWet = soilWet;
    const { car, bike, step } = rig(surface);
    for (let i = 0; i < fps * 2; i++) step({ gas: 1 }, gas, 1 / fps);
    const speeds = [car.speed, bike.v];
    car.speed = bike.v = 14; car.z = bike.z = 3;
    for (let i = 0; i < fps / 2; i++) step({}, idle, 1 / fps);
    return [...speeds, car.speed, bike.v];
  }
  const dry = run(0, 120, field), mud = run(1, 120, field);
  assert.ok(mud.every((v, i) => v < dry[i] && v > dry[i] * .55), JSON.stringify({ dry, mud }));
  assert.deepEqual(run(0, 60, paved), run(1, 60, paved));
  for (const fps of [20, 30, 60]) {
    const r = run(1, fps, field);
    assert.ok(r.every((v, i) => Math.abs(v - mud[i]) < .16), JSON.stringify({ fps, r, mud }));
  }
  t.diagnostic('Car and MX speeds after launch and coast (m/s): ' + JSON.stringify({dry, mud}));
});

test('service brakes slip on soft ground but still stop both vehicles without creep', () => {
  function run(soilWet) {
    rain();
    climate.soilWet = soilWet;
    const { car, bike, step } = rig();
    car.z = bike.z = 5;
    car.speed = bike.v = 12;
    car.offroad = 1;
    const brake = { ...idle, moveZ: 1 };
    step({ gas: -1 }, brake);
    const slip = offroadWheels(bike)[0].slip;
    for (let i = 0; i < 180; i++) step({ gas: -1 }, brake);
    assert.ok(!car.speed && !bike.v);
    for (const p of [...offroadWheels(car), ...offroadWheels(bike)]) {
      assert.equal(p.slip, 0);
      assert.equal(p.treadSpeed, 0);
    }
    return [5 - car.z, 5 - bike.z, slip];
  }
  const dry = run(0), soaked = run(1);
  assert.ok(soaked.every((v, i) => v > dry[i]), JSON.stringify({dry, soaked}));
  assert.ok(soaked[0] < 13 && soaked[1] < 13);
});

test('airborne first step keeps finite positions without a false contact', () => {
  rain();
  const { car, bike, step } = rig();
  car.y = bike.y = bike.height = 1;
  car.air = .1; bike.air = true;
  step({ gas: 1 }, gas);
  assert.ok(Number.isFinite(bike.spin + bike.rearSpin));
  for (const p of [...offroadWheels(car), ...offroadWheels(bike)]) {
    assert.ok(Number.isFinite(p.x + p.y + p.z + p.treadSpeed + p.slip));
    assert.ok(!p.grounded && !p.grass && !p.mud);
  }
});
