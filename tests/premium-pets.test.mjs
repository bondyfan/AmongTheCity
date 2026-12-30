import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { companion } from '../js/premium/pets/companion.js';
import { dogName, petStore } from '../js/premium/pets/model.js';
import { DOG_BREEDS, DOG_TINTS } from '../js/pedprops.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { Scene, Vector3 } = await import('three');
const { SceneDraws } = await import('../js/webgpu/scene.js');
const { DOG } = await import('../js/webgpu/dog-coat.js');
const { POSE_SIZE } = await import('../js/dog-rig.js');
const motion = await import('../js/premium/pets/dog.js');

const draft = { name: '  Bárny  ', breed: 'low', tint: DOG_TINTS[3] };
const flat = { id: 'flat', region: 'cz', name: 'Byt', x: 70, z: 120 };
const cottage = { id: 'house', region: 'cz', name: 'Chata', x: 30, z: 22 };

function setup(t, overrides = {}) {
  const values = new Map(), events = new EventTarget();
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  const subscribers = new Set();
  const run = { paid: true, busy: false, key: 'cz:realistic:alice', selected: flat, list: [flat], calls: 0 };
  const abort = new AbortController();
  const ctx = {
    profileKey: () => run.key, regionId: () => 'cz', isBusy: () => run.busy, signal: abort.signal,
    scene: new Scene(), graphicsApi: 'webgpu', game: { mode: 'play' },
    player: { heading: 0, speed: 0, pos: { x: 40, z: 20 }, y: 8, grounded: true },
    waterPlay: { waters: { entry: () => false } },
    world: { supportY: () => 8, collide: () => { run.calls++; return false; } },
  };
  const access = {
    hasPremium: () => run.paid, premiumStatus: () => ({ ready: true }),
    onPremiumChange(fn) { subscribers.add(fn); return () => subscribers.delete(fn); },
  };
  const homes = {
    activeHome: () => run.paid ? run.selected : null,
    ownedHomes: () => run.paid ? run.list : [], insideHome: () => run.inside,
  };
  const mount = () => {
    const dog = companion(ctx, { access, homes, events, storage, ...overrides });
    t.after(dog.dispose);
    return dog;
  };
  const dog = mount();
  return { ctx, values, storage, run, dog, mount, abort, subscribers,
    event: name => events.dispatchEvent(new Event('atc:' + name)),
    paid(value) { run.paid = value; for (const fn of subscribers) fn(); },
    tick(n = 1) { for (let i = 0; i < n; i++) dog.step(1/30); },
  };
}

test('name, profile and record validation preserve future, damaged and concurrently updated data', () => {
  assert.equal(dogName('  Vašek   I. '), 'Vašek I.');
  for (const text of ['', 'a'.repeat(21), '<img src=x>', 'Mína\u202e', 8]) assert.equal(dogName(text), null);
  let value = null;
  const store = petStore('cz:solo:a', { getItem: () => value, setItem: (_, next) => { value = next; } });
  assert.equal(store.read().pet, null);
  value = 'external';
  assert.ok(store.save(draft));
  assert.equal(value, 'external');
  for (const raw of ['{', '{"v":7}', '{"v":1,"breed":"large","name":"Rex","tint":-5}']) {
    value = raw;
    assert.ok(store.read().error);
    assert.ok(store.save(draft));
    assert.equal(value, raw);
  }
});

test('one identity per profile, no entitlement in storage, no adoption on missing ownership or failed save', t => {
  const { dog, run, values, storage, mount, paid, ctx } = setup(t);
  paid(false);
  assert.ok(dog.save(draft));
  paid(true);
  run.list = [];
  assert.ok(dog.save(draft));
  run.list = [flat];
  run.busy = true;
  assert.ok(dog.save(draft));
  run.busy = false;
  assert.ok(dog.save({ ...draft, breed: 'wolf' }));
  assert.ok(dog.save({ ...draft, tint: 1 }));
  assert.equal(values.size, 0);
  assert.ok(!dog.save(draft));
  assert.ok(dog.save(draft));
  assert.ok(!dog.save({ name: 'Fík' }));
  const key = 'atc-pets:' + run.key;
  assert.deepEqual(JSON.parse(values.get(key)), { ...draft, v: 1, name: 'Fík' });
  assert.equal(mount().view().pet.name, 'Fík');
  run.key = 'cz:realistic:bob';
  assert.ok(dog.view().error);
  assert.ok(dog.save({ name: 'Pepa' }));
  const bob = mount();
  assert.equal(bob.view().pet, null);
  storage.setItem = () => { throw Error('QuotaExceeded'); };
  assert.ok(bob.save(draft));
  assert.equal(bob.view().pet, null);
  assert.equal(ctx.scene.children.length, 0);
});

test('four actual WebGPU skinned dog batches, one private animal at a time, no changes to other dogs', t => {
  const { ctx } = setup(t);
  const crowd = ctx.world.dogs = { visible: [], loose: new Map() };
  const draws = new SceneDraws();
  for (const { key } of DOG_BREEDS) {
    const body = motion.createBody(ctx, { ...draft, breed: key });
    assert.ok(body.step(1/30, 'follow'));
    const group = ctx.scene.getObjectByName('domaci-pes');
    assert.equal(group.count, 1);
    ctx.scene.updateMatrixWorld();
    const batch = group.getObjectByName('dog-' + key + '-near');
    draws.count = draws.boneCount = 0;
    draws.instance(batch, batch.geometry, batch.material, 0, new Vector3());
    assert.equal(draws.boneCount, POSE_SIZE);
    assert.equal(draws.instances[27], DOG);
    assert.ok(batch.userData.dogPoses[0].every(Number.isFinite));
    body.dispose();
    assert.equal(ctx.scene.children.length, 0);
  }
  assert.deepEqual(crowd, { visible: [], loose: new Map() });
});

test('no work at home away from owner, wait at exact spot, continuous recall, return on distance', async t => {
  const { dog, run, ctx, tick } = setup(t);
  dog.save(draft);
  tick(300);
  assert.equal(run.calls, 0);
  assert.equal(await dog.command('call'), undefined);
  const p = ctx.player, group = ctx.scene.children[0];
  p.speed = 2.3;
  for (let i = 0; i < 90; i++) { p.pos.z -= p.speed / 30; tick(); }
  assert.ok(Math.abs(group.position.z - p.pos.z) < 2);
  dog.command('wait');
  const stay = group.position.clone();
  p.pos.z -= 10;
  p.speed = 0;
  run.calls = 0;
  tick(90);
  assert.ok(group.position.equals(stay));
  assert.ok(run.calls <= 7);
  dog.command('call');
  tick();
  assert.ok(group.position.distanceTo(stay) < .5);
  tick(120);
  assert.ok(Math.abs(group.position.z - p.pos.z) < 1.5);
  dog.command('wait');
  p.pos.x += 26;
  tick(4);
  assert.equal(dog.view().mode, 'home');
  assert.equal(ctx.scene.children.length, 0);
});

test('home visit follows actual active home and floor, not forged events or a guest visit', async t => {
  let loading;
  const { dog, ctx, run, event, tick } = setup(t, {
    loadBody: () => loading = import('../js/premium/pets/dog.js'),
  });
  dog.save(draft);
  run.inside = cottage;
  event('home-enter');
  tick(12);
  assert.equal(loading, undefined);
  assert.equal(ctx.scene.children.length, 0);
  run.list.push(cottage);
  run.selected = cottage;
  event('homes-change');
  tick(12);
  assert.ok(loading);
  await loading;
  tick(4);
  assert.equal(ctx.scene.children[0].position.y, 8);
  assert.equal(dog.view().mode, 'home');
  run.inside = null;
  event('home-leave');
  assert.equal(ctx.scene.children.length, 0);
  assert.equal(dog.view().pet.name, 'Bárny');
});

test('blocked, steep, wet, unready and road locations cannot spawn a pet', async t => {
  const { dog, ctx } = setup(t);
  dog.save(draft);
  const world = ctx.world;
  const clear = world.collide;
  world.collide = p => { p.x++; return true; };
  assert.ok(await dog.command('call'));
  world.collide = clear;
  world.supportY = () => 4;
  assert.ok(await dog.command('call'));
  world.supportY = () => 8;
  ctx.waterPlay.waters.entry = () => true;
  assert.ok(await dog.command('call'));
  ctx.waterPlay.waters.entry = () => false;
  world.terrain = { ready: () => false };
  assert.ok(await dog.command('call'));
  world.terrain = null;
  world.surfaceY = () => ({ road: true, y: 8 });
  world.city = { chunkIndex: new Map([['0,0', { roads: [{ d: 1, w: 6, p: [[0,20],[80,20]] }] }]]) };
  assert.ok(await dog.command('call'));
  assert.equal(ctx.scene.children.length, 0);
  assert.deepEqual(ctx.player.pos, { x: 40, z: 20 });
});

test('a wall on recall stops the dog without pulling it through or moving its owner', async t => {
  const { dog, ctx, tick } = setup(t);
  dog.save(draft);
  await dog.command('call');
  tick();
  dog.command('wait');
  ctx.player.pos.z = 12;
  ctx.world.collide = p => p.z < 17 && p.z > 16;
  dog.command('call');
  for (let i = 0; i < 120; i++) {
    tick();
    if (ctx.scene.children.length) assert.ok(ctx.scene.children[0].position.z >= 17);
  }
  assert.equal(ctx.player.pos.z, 12);
  assert.equal(dog.view().mode, 'home');
});

test('expiry preserves an outing, blocks a new outing, and renewal recovers the dog', async t => {
  const { dog, paid, ctx, tick, values } = setup(t);
  dog.save(draft);
  await dog.command('call');
  paid(false);
  tick(40);
  assert.equal(dog.view().mode, 'follow');
  assert.ok(dog.save({ name: 'Změna' }));
  dog.command('home');
  assert.ok(await dog.command('call'));
  assert.equal(values.size, 1);
  paid(true);
  assert.equal(dog.view().pet.name, 'Bárny');
  await dog.command('call');
  assert.equal(ctx.scene.children.length, 1);
  ctx.player.inCar = {};
  tick();
  assert.equal(ctx.scene.children.length, 0);
  assert.ok(await dog.command('call'));
});

test('dispose and late access changes cancel pending imports and release the app resources', async t => {
  let complete;
  const { dog, ctx, run, subscribers, tick } = setup(t, {
    loadBody: () => new Promise(resolve => { complete = () => resolve(motion); }),
  });
  dog.save(draft);
  const first = dog.command('call');
  assert.ok(dog.command('call'));
  run.busy = true;
  complete();
  await first;
  assert.equal(ctx.scene.children.length, 0);
  run.busy = false;
  const last = dog.command('call');
  dog.dispose();
  complete();
  await last;
  tick(150);
  assert.equal(subscribers.size, 0);
  assert.equal(ctx.scene.children.length, 0);
});

test('the real install contract registers one phone app, then cleans up on abort and dispose', async t => {
  const { install } = await import('../js/premium/pets/install.js');
  const { ctx, abort } = setup(t);
  const old = globalThis.window;
  globalThis.window = new EventTarget();
  t.after(() => { if (old) globalThis.window = old; else delete globalThis.window; });
  let registered, cleanup = 0;
  ctx.phone = { isOpen: false };
  ctx.phoneHome = { registerApp(app) { registered = app; return () => { cleanup++; }; } };
  const entry = install(ctx);
  assert.equal(registered.id, 'pets');
  assert.equal(registered.title, 'Můj pes');
  assert.equal(typeof registered.open, 'function');
  entry.step(.05);
  abort.abort();
  entry.dispose();
  assert.equal(cleanup, 1);
  assert.equal(ctx.scene.children.length, 0);
});

test('actual access and homes modules expose the initial studio and archive on logout', async t => {
  const access = await import('../js/premium/access.js');
  const homes = await import('../js/premium/homes/model.js');
  const { ctx, storage } = setup(t);
  const uid = 'test-pets-profile';
  ctx.account = () => ({ uid });
  ctx.career = { homeState: () => undefined };
  t.mock.method(globalThis, 'fetch', async path => {
    assert.equal(path, '/account/premium/status');
    return Response.json({ active: true, uid, mode: 'test', plan: 'monthly', serverTime: Date.now(),
      expiresAt: Date.now() + 3600000 });
  });
  const session = homes.bindHomes(ctx);
  t.after(() => { session.dispose(); return access.bindPremiumAccount(null, false); });
  const dog = companion(ctx, { access, homes, events: new EventTarget(), storage });
  t.after(dog.dispose);
  assert.ok(dog.save(draft));
  await access.bindPremiumAccount(uid, true);
  assert.equal(dog.view().home.id, 'stavarov-96-3');
  assert.ok(!dog.save(draft));
  assert.equal(await dog.command('call'), undefined);
  dog.command('home');
  await access.bindPremiumAccount(null, false);
  assert.ok(await dog.command('call'));
  assert.equal(dog.view().home, null);
  assert.equal(dog.view().pet.name, 'Bárny');
});

test('the initial studio on the local CZ map has room for a pet on the correct side of the door', async t => {
  const { readFile } = await import('node:fs/promises');
  const { loadCity, chunkKey, pointInPolygon } = await import('../js/geo.js');
  const { buildingPlan, planToWorld } = await import('../js/interiors.js');
  const { BuildingModel } = await import('../js/destructible.js');
  const { PanelHouse } = await import('../js/panel-house.js');
  const { containsPlayer, homeById } = await import('../js/premium/homes/model.js');
  const studio = homeById('stavarov-96-3');
  t.mock.method(globalThis, 'fetch', async url => new Response(await readFile(new URL('../public/' + url, import.meta.url))));
  const city = await loadCity('data/regions/cz/manifest.json');
  const hold = city.holdTiles(studio.x, studio.z, 1);
  t.after(() => hold.release());
  await hold.ready;
  const building = city.buildings.find(b => b._id === studio.buildingId);
  const cell = city.chunkIndex.get(chunkKey(...building.o[0]));
  const plan = buildingPlan(building, cell.roads, cell.buildings, 222);
  plan.facades = false;
  const scene = new Scene();
  const model = new BuildingModel(scene, building, plan, {}, { shellOnly: true });
  t.after(() => model.dispose());
  model.addShell();
  model.ensureInterior();
  model.house = new PanelHouse(model, new Map());
  model.house.show(studio.floor, true);
  const sim = {
    models: new Map([[plan.id, model]]),
    modelAt: (x, z) => pointInPolygon(x, z, plan.ring) ? model : null,
  };
  const floor = plan.floors[studio.floor];
  const { door } = floor.units.find(u => u.door.id === studio.flat);
  const pos = planToWorld(plan.fr, door.u, door.v + door.side * 1.2, {});
  const player = { pos, y: floor.y, heading: plan.fr.yaw, speed: 0 };
  const world = {
    supportY: (x, z, max) => model.supportY(x, z, max),
    collide: (p, r, o) => model.pushOut(p, r, o.yLo, o.yHi),
  };
  const inStudio = p => containsPlayer(sim, p, studio);
  assert.ok(inStudio(player));
  const body = motion.createBody({ scene, player, world }, draft, inStudio);
  assert.ok(body);
  t.after(body.dispose);
  assert.ok(body.step(.1, 'home'));
  assert.ok(body.isInside(inStudio));
  assert.equal(scene.getObjectByName('domaci-pes').position.y, floor.y);
});

test('briefly stepping off a kerb is fine, taking a vehicle or entering danger ends the outing', async t => {
  const { dog, ctx, tick, run } = setup(t);
  dog.save(draft);
  await dog.command('call');
  ctx.player.grounded = false;
  tick(5);
  assert.equal(dog.view().mode, 'follow');
  ctx.player.grounded = true;
  tick();
  ctx.player.transitRide = {};
  tick();
  assert.equal(dog.view().mode, 'home');
  ctx.player.transitRide = null;
  await dog.command('call');
  run.busy = true;
  tick();
  assert.equal(ctx.scene.children.length, 0);
  assert.equal(dog.view().mode, 'home');
});
