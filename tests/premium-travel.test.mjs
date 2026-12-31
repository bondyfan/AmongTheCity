import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { bindJourney, requestTrip } from '../js/premium/travel/journey.js';
import { asHome, destination } from '../js/premium/travel/destinations.js';
import { activityRegistry, travelBlocked } from '../js/premium/runtime.js';
import { beginChallenge } from '../js/premium/challenges/state.js';
import { stopId, transitDestination } from '../js/premium/transit/network.js';
import { catalog } from '../js/premium/homes/catalog.js';
import { SPAWN } from '../js/config.js';
import { doors, point } from '../js/praha-nadrazi/plan.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { createController } = await import('../js/premium/travel/controller.js');
const { install } = await import('../js/premium/travel/install.js');
const origin = { x:SPAWN.x, z:SPAWN.z };
const home = asHome(catalog[0]);
const line = { id: 8, stops: [{ x: 30, z: 40 }, { n: 'Park', x: 450, z: 103 }] };
const key = (p,T) => Math.floor(p.x/T)+','+Math.floor(p.z/T);

function setup(t, target = home) {
  const events = [], activities = activityRegistry();
  const controller = new AbortController();
  const flags = { film: true, ready: true, allowed: true, home: catalog[0], owner: 'solo' };
  const cell = { roads: [] };
  const tile = { tx: Math.floor(target.x/4800), tz: Math.floor(target.z/4800), state: 2 };
  const world = {
    city: {
      tile: 4800, manifestTiles: [tile], tileAt: () => tile, chunkIndex: { get: () => cell },
      holdTiles() {
        events.push('hold');
        return { ready: flags.wait ?? Promise.resolve(), release: () => events.push('release') };
      },
    },
    terrain: {
      tile:4800, grids: new Map(), _conformed: new Set([key(target,4800)]),
      ensure(x,z,r,opts) { assert.ok(opts.prefetch); events.push('survey'); },
      ready: () => flags.ready,
    },
    ready: () => flags.ready, _detail: { get: () => 'full' }, _stale: new Set(), _inflight: new Map(),
    walkY: () => 204, supportY: () => 204.12, buildingHitAt: () => false, collide: () => false,
  };
  const ctx = {
    signal: controller.signal, graphicsApi:'webgpu', profileKey: () => flags.owner, regionId: () => 'cz',
    game: { mode:'play' }, wanted:{ stars: () => 0 }, world, vitals:{ down: () => false },
    career: { multiplayerKey: () => null, isFreePlay: () => true, transferred: () => events.push('transfer') },
    player: { pos: { ...origin }, y:220, vy:0, speed:0, grounded:true, heading:Math.PI },
    isBusy: ({except}={}) => travelBlocked(flags.mission,except) || activities.busy(except),
    cityLife: { buses: { lines:[line] } }, registerActivity: activities.register,
    camReset: () => events.push('camera'), hint: msg => events.push(msg),
  };
  const session = createController(ctx, {
    allowed: () => flags.allowed, activeHome: () => flags.home,
    offer: () => events.push('offer'),
    showFilm(ctx,p,cancel) {
      flags.cancel = cancel;
      return { finished: () => flags.film, close: () => events.push('close') };
    },
  });
  const unbind = bindJourney(session);
  t.after(unbind);
  activities.register('travel', () => session.active);
  return { ctx, session, flags, events, world, controller, tile, cell };
}

test('world binding and actual Free policy never start an unauthorised transfer', async t => {
  assert.equal(await requestTrip(home), false);
  const { ctx, controller, events } = setup(t);
  ctx.phone = {};
  let app;
  ctx.phoneHome = { registerApp(a) { app = a; return () => { app = null; }; } };
  const installed = install(ctx);
  assert.equal(app.id,'travel');
  assert.equal(await requestTrip(home), false);
  assert.ok(!events.includes('hold'));
  controller.abort();
  assert.equal(app,null);
  assert.equal(await requestTrip(home),false);
  installed.dispose();
});

test('old station selections fail on both platforms and elsewhere, including with Premium', async t => {
  const { ctx, session, flags, events, world } = setup(t);
  const [x,z] = point(doors[2],102);
  const legacy = [
    { kind:'rail', id:'praha', name:'Praha hlavní nádraží', region:'cz', x,z },
    { kind:'rail', id:'pardubice', name:'Pardubice hlavní nádraží', region:'cz', ...SPAWN },
  ];
  for (const allowed of [true,false]) {
    flags.allowed = allowed;
    for (const pos of [origin, {x,z}, {x:2415,z:3100}]) {
      ctx.player.pos = { ...pos };
      for (const target of legacy) {
        assert.equal(destination(ctx,target,()=>flags.home),null);
        assert.equal(await requestTrip(target),false);
        assert.equal(await session.request(target),false);
        assert.deepEqual(ctx.player.pos,pos);
        assert.equal(session.active,false);
        assert.equal(world._streamHold,undefined);
      }
    }
  }
  assert.ok(!events.some(e=>['hold','offer','survey','transfer'].includes(e)));
});

test('one trip home at a time, no position change until the film and terrain are ready', async t => {
  const { ctx, session, flags, events, world } = setup(t);
  assert.deepEqual(ctx.player.pos,origin);
  flags.ready = flags.film = false;
  const result = requestTrip(home);
  assert.equal(await requestTrip(home),false);
  assert.ok(ctx.isBusy());
  session.step();
  flags.ready = true;
  session.step();
  assert.deepEqual(ctx.player.pos,origin);
  assert.equal(world._streamHold.cells.size,9);
  flags.film = true;
  session.step();
  assert.equal(await result,true);
  assert.deepEqual(ctx.player.pos,{ x:home.x,z:home.z });
  assert.equal(ctx.player.y,204.12);
  assert.equal(ctx.player.heading,Math.PI);
  assert.equal(ctx.isBusy(),false);
  assert.equal(world._streamHold,undefined);
  assert.deepEqual(events,['survey','hold','camera','transfer','release','close',home.name]);
});

test('in-flight loads, grading, stale cells and shell meshes cannot be skipped', async t => {
  const { ctx, session, world, flags } = setup(t);
  const deferred = Promise.withResolvers();
  flags.wait = deferred.promise;
  const result = requestTrip(home);
  session.step();
  assert.equal(world._streamHold.cells.size,0);
  deferred.resolve();
  await deferred.promise;
  const k = key(home,4800);
  world.terrain._conformed.delete(k);
  session.step();
  assert.equal(world._streamHold.cells.size,0);
  world.terrain._conformTried = new Map([[k,0]]);
  world._detail = { get: () => 'shell' };
  session.step();
  world._detail = { get: () => 'full' };
  world._stale.add(key(home,120));
  session.step();
  assert.deepEqual(ctx.player.pos,origin);
  world._stale.clear();
  session.step();
  assert.equal(await result,true);
});

test('use the active home entrance and a live MHD platform, reject forged inputs and stale calls', async t => {
  const { ctx, flags, session } = setup(t,home);
  const stop = transitDestination(ctx, stopId(line,1));
  assert.deepEqual(destination(ctx, stop),stop);
  assert.equal(destination(ctx, { ...stop, id:'other' }),null);
  for (const bad of [{...home,x:Infinity},{...home,z:0},{...home,region:'mahe'},
    {...home,kind:'transit'}, {...home,id:'invented'}, {...home,kind:'car'}, {}, null])
    assert.equal(await requestTrip(bad),false);
  const changed = requestTrip(home);
  flags.home = catalog[1];
  await Promise.resolve();
  session.step();
  assert.equal(await changed,false);
  flags.home = catalog[0];
  const result = requestTrip(home);
  await Promise.resolve();
  session.step();
  assert.equal(await result,true);
  assert.deepEqual(ctx.player.pos,{ x:home.x,z:home.z });
});

test('MHD sidesteps a blocked stop but cannot use a withdrawn line', async t => {
  const stop = transitDestination({ cityLife:{buses:{lines:[line]}},regionId:()=>'cz' },stopId(line,1));
  const { ctx, session, world } = setup(t,stop);
  world.collide = p => p.x === stop.x;
  const withdrawn = requestTrip(stop);
  ctx.cityLife.buses.lines = [];
  await Promise.resolve();
  session.step();
  assert.equal(await withdrawn,false);
  ctx.cityLife.buses.lines = [line];
  const result = requestTrip(stop);
  await Promise.resolve();
  session.step();
  assert.equal(await result,true);
  assert.ok(ctx.player.pos.x>stop.x && ctx.player.pos.x<stop.x+2);
});

test('a live tram track is not a landing even with the platform point on the centreline', async t => {
  const stop = transitDestination({ cityLife:{buses:{lines:[line]}},regionId:()=>'cz' },stopId(line,1));
  const { ctx, session, cell } = setup(t,stop);
  cell.rails = [{t:'tram',p:[[stop.x,stop.z-25],[stop.x,stop.z+25]]}];
  const result = requestTrip(stop);
  await Promise.resolve();
  session.step();
  assert.equal(await result,true);
  assert.ok(Math.abs(ctx.player.pos.x-stop.x) >= 1.9);
});

test('a timeout while suspended releases the area even if no more frames arrive',async t => {
  const { ctx, flags, session, world } = setup(t);
  const pending = Promise.withResolvers();
  flags.wait = pending.promise;
  t.mock.timers.enable({ apis:['setTimeout'] });
  const result = requestTrip(home);
  t.mock.timers.tick(60001);
  assert.equal(await result,false);
  assert.equal(world._streamHold,undefined);
  pending.resolve();
  await pending.promise;
  session.step();
  assert.deepEqual(ctx.player.pos,origin);
});

test('no departure in network games, vehicles, pursuits, missions or races, no contextual offer on a block', async t => {
  const {ctx, flags, events} = setup(t);
  flags.allowed = false;
  for (const [obj,prop,val] of [
    [ctx,'net',{}], [ctx.career,'multiplayerKey',()=> 'room'], [ctx.career,'isFreePlay',()=>false],
    [ctx,'graphicsApi',null], [ctx,'waterPlay',{active:true}], [ctx,'trains',{riding:{}}],
    [ctx.game,'car',{}], [ctx.player,'held',0], [ctx.player,'grounded',false], [ctx.player,'transitRide',{}],
    [ctx.wanted,'stars',()=>1], [ctx.wanted,'searching',()=>true], [ctx.vitals,'down',()=>true],
    [flags,'mission',{stage:'pickup'}], [flags,'mission',{continuation:{number:6}}],
  ]) {
    const old = obj[prop]; obj[prop] = val;
    assert.equal(await requestTrip(home),false,prop);
    obj[prop] = old;
  }
  const end = beginChallenge();
  try { assert.equal(await requestTrip(home),false); } finally { end(); }
  assert.ok(!events.includes('hold') && !events.includes('offer'));
  assert.equal(await requestTrip(home),false);
  assert.equal(events.at(-1),'offer');
});

for (const [name,change] of Object.entries({
  cancel: s => s.flags.cancel(),
  world: s => { s.ctx.world = {}; },
  profile: s => { s.flags.owner = 'other'; },
  subscription: s => { s.flags.allowed = false; },
  mission: s => { s.flags.mission = {stage:'drive'}; },
  race: s => { s.ctx.registerActivity('race',()=>true); },
  pursuit: s => { s.ctx.wanted.stars = () => 2; },
  network: s => { s.ctx.net = {}; },
  dispose: s => s.session.dispose(),
  void: s => { s.world.supportY = () => -Infinity; },
  survey: s => s.world.terrain.grids.set(key(home,4800),null),
  water: s => { s.ctx.waterPlay = {waters:{entry:()=>true}}; },
  blocked: s => { s.world.collide = () => true; },
  camera: s => { s.ctx.camReset = () => { throw Error('reset'); }; },
  load: s => { s.flags.reject(new Error('offline')); },
})) test('restore original pose, release the hold and ignore late completions on '+name,async t => {
  const s = setup(t);
  const before = structuredClone(s.ctx.player);
  const deferred = Promise.withResolvers();
  s.flags.wait = deferred.promise;
  s.flags.reject = deferred.reject;
  const result = requestTrip(home);
  change(s);
  deferred.resolve();
  await Promise.resolve();
  s.session.step();
  assert.equal(await result,false);
  s.session.step();
  assert.deepEqual(s.ctx.player,before);
  assert.equal(s.world._streamHold,undefined);
  assert.equal(s.events.filter(e=>e==='release').length,1);
  assert.ok(!s.events.includes('transfer'));
});
