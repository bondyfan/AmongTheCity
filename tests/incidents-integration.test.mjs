import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { existsSync } from 'node:fs';
import { createIncidents } from '../js/incidents/index.js';
import { MISSILE } from '../js/config.js';
import { WorldRepairs, UNUSED_MS } from '../js/world-repairs.js';

register(new URL('./three-alias.mjs', import.meta.url));
const THREE = await import('three');
const { CityWorld } = await import('../js/city.js');
const { Interiors } = await import('../js/interiorsim.js');
const { Weapons } = await import('../js/weapons.js');

const site = (buildingId, x = 0) => ({ buildingId, x, y:12, z:3, groundY:8, radius:7 });

test('a single clock owns ignition, water, smouldering, extinction and removal', () => {
  const c = createIncidents({});
  c.ignite(site(10));
  const [f] = c.active;
  assert.equal(f.phase, 'ignite');
  c.update(2);
  assert.equal(f.phase, 'burn');
  assert.equal(f.intensity, 1);
  f.suppress(.25);
  f.suppress(-1);
  f.suppress(NaN);
  assert.equal(f.intensity, .75);
  assert.ok(f.wetness > 0);
  c.update(1);
  f.suppress(.8);
  assert.equal(f.intensity, 0);
  assert.equal(f.phase, 'smoulder');
  assert.equal(f.wetness, 1);
  c.update(12);
  assert.equal(f.phase, 'out');
  c.update(3);
  assert.equal(c.active.length, 0);
  c.ignite(site(10));
  const [other] = c.active;
  assert.notEqual(other.id, f.id);
  c.update(170);
  assert.equal(other.phase, 'smoulder');
  assert.ok(other.intensity > 0 && other.intensity < 1);
  c.update(11);
  assert.equal(other.phase, 'out');
  c.update(4);
  assert.deepEqual(c.active, []);
});

test('separate breaches, repeated hits, capacity, reset and repair stay bounded', () => {
  const c = createIncidents({});
  c.ignite(site(3));
  const [f] = c.active;
  c.update(45);
  f.suppress(.95);
  c.ignite(site(3, 5));
  assert.equal(c.active.length, 1);
  assert.equal(c.active[0], f);
  assert.equal(f.age, 45);
  assert.ok(f.intensity > .25 && f.wetness > 0);
  c.update(161);
  assert.equal(c.active.length, 0);
  for (const x of [0,30,60]) c.ignite(site(3, x));
  assert.equal(c.active.length, 2);
  c.ignite(site(4));
  c.repair(3);
  assert.deepEqual(c.active.map(f => f.buildingId), [4]);
  for (let k=5; k<50; k++) c.ignite(site(k));
  assert.equal(c.active.length, 6);
  const old = c.active.at(-1);
  c.reset();
  assert.equal(old.phase, 'out');
  assert.equal(c.active.length, 0);
});

test('layer contract, ordering, empty updates, isolated failures and late resolution', async t => {
  const ctx = { world:{} }, calls = [], errors = [];
  t.mock.method(console, 'warn', (...args) => errors.push(args[1]));
  const module = name => async () => ({createLayer(host) {
    assert.equal(host, ctx);
    return {
      update(dt, list) {
        assert.equal(list, c.active);
        if (name === 'water') list[0]?.suppress(.5);
        if (name === 'broken') throw Error('simulation');
        calls.push([name,dt,list[0]?.intensity]);
      },
      reset() { calls.push(name+' reset'); },
      dispose() { calls.push(name+' dispose'); },
    };
  }});
  const c = ctx.world.incidents = createIncidents(ctx, {
    './flames.js':module('fire'), './smoke.js':module('broken'), './fire-service.js':module('water'),
    './medical.js':async () => { throw Error('module'); },
  });
  await c.ready;
  c.update(.1);
  c.ignite(site(1));
  c.update(2);
  assert.deepEqual(calls, [['water',.1,undefined],['fire',.1,undefined],'broken dispose',['water',2,.5],['fire',2,.5]]);
  assert.deepEqual(errors, ['./medical.js','./smoke.js']);
  c.reset();
  c.dispose();
  c.dispose();
  assert.equal(ctx.world.incidents, null);
  assert.deepEqual(calls.slice(5), ['fire reset','water reset','fire dispose','water dispose']);
  let created = false;
  const next = createIncidents(ctx, { './smoke.js':async () => ({createLayer() { created = true; }}) });
  next.dispose();
  await next.ready;
  assert.equal(created, false);
});

// Same warehouse geometry as the R-1 demolition regression. Real simulation
// and meshes, no renderer, user data or network transport.
function fixture(t) {
  if (!globalThis.document) {
    globalThis.document = { createElement: () => ({ getContext: () => null }) };
    t.after(() => { delete globalThis.document; });
  }
  const f = { _id:141562714, _home:'5,-2', h:7.4, lv:1, t:'industrial', r:'flat',
    o:[[632.75,-222],[643,-222],[643,-172],[632.75,-172]] };
  const cell = { buildings:[f], roads:[], rails:[], green:[], water:[] };
  const city = { chunkIndex:new Map([[f._home,cell]]), tile:4800, manifestTiles:[{tx:0,tz:-1}] };
  const terrain = { ready:() => true, heightAt:() => 197 };
  const clock = { now:1000 };
  const world = Object.assign(Object.create(CityWorld.prototype), {
    city, terrain, heightAt:terrain.heightAt, built:new Map(), repairs:new WorldRepairs(() => clock.now),
  });
  world._initHits();
  const scene = new THREE.Scene();
  const sim = world.interiors = new Interiors(scene,city,world);
  world.mats = { hidden:sim.hidden, facades:true };
  sim._panic = () => {};
  const c = world.incidents = createIncidents({scene, world});
  t.after(() => { c.dispose(); sim.dispose(); });
  const hit = { x:632.75, y:199, z:-198, r:MISSILE.blast };
  return { c, f, sim, scene, world, cell, clock, hit };
}

test('a foot rocket ignites the actual breach once, secondary collapse settles and repair clears it', t => {
  const { c, f, sim, scene, world } = fixture(t);
  const m = sim.activate(f, true);
  const gun = new Weapons(scene, world, { dust:sim.dust });
  const start = new THREE.Vector3(616,199,-198);
  assert.ok(gun.launch(start,new THREE.Vector3(1,0,0)));
  for (let i=0; i<60 && gun.live.length; i++) gun.update(1/60,{});
  assert.equal(m.hits, 1);
  assert.ok(m._wreck.moving.length && sim.debris.mesh.count);
  assert.equal(c.active.length, 1);
  const [fire] = c.active, [hit] = world.hitLog;
  assert.deepEqual([fire.x,fire.y,fire.z,fire.groundY,fire.buildingId], [hit.x,hit.y,hit.z,197,f._id]);
  assert.equal(world.applyHit(hit), false);
  assert.equal(world.applyHits(structuredClone(world.hitLog)), 0);
  for (let i=0; i<300; i++) { sim.advanceDamage(1/60); c.update(1/60); }
  assert.equal(m._wreck.moving.length, 0);
  assert.equal(fire.phase, 'burn');
  fire.suppress(.5);
  world.applyHit({ ...hit, id:'same-hole' });
  assert.equal(fire.intensity, .5);
  assert.equal(c.active.length, 1);
  world.repairs.tick(start,null,1000+UNUSED_MS);
  assert.equal(c.active.length, 0);
  assert.equal(sim.hidden.has(f._id), false);
});

test('a car impact, raw damage, missing radius, near miss, snapshot and protected landmark never ignite', t => {
  for (const mode of ['car','raw','default','near','snapshot','protected']) {
    const { c, f, sim, world, hit } = fixture(t);
    if (mode === 'protected') f._lm = 'nadrazi';
    if (mode === 'car') hit.r = 3.2;
    if (mode === 'default') delete hit.r;
    if (mode === 'near') hit.x -= 4;
    if (mode === 'snapshot') world.applyHits([hit]);
    else if (mode === 'raw') world.damageBuilding(null,hit.x,hit.y,hit.z,hit.r);
    else world.applyHit(hit);
    if (mode === 'protected') assert.equal(sim.models.size, 0);
    else assert.ok(sim.models.get(f._id).ruinK > 0, mode);
    assert.equal(c.active.length, 0, mode);
  }
});

test('collateral damage does not kindle the opposite wall, two distant breaches clear together', t => {
  const { c, f, sim, world, cell, hit } = fixture(t);
  const neighbour = { ...f, _id:42, o:f.o.map(([x,z]) => [x-16,z]) };
  cell.buildings.push(neighbour);
  world.applyHit(hit);
  assert.ok(sim.models.get(neighbour._id).ruinK > 0);
  assert.deepEqual(c.active.map(fire=>fire.buildingId), [f._id]);
  const first = c.active[0];
  world.applyHit({ ...hit, id:'other-end', z:-216 });
  assert.equal(c.active.length, 2);
  assert.equal(c.active[0], first);
  assert.equal(c.active[1].z, -216);
  sim.rebuild(neighbour._id);
  assert.equal(c.active.length, 2);
  sim.rebuild(f._id);
  assert.equal(c.active.length, 0);
});

test('one impact on a party wall can demolish two buildings but starts only one fire', t => {
  const { c, f, sim, world, cell, hit } = fixture(t);
  const neighbour = { ...f, _id:42, o:f.o.map(([x,z]) => [x-10.25,z]) };
  cell.buildings.push(neighbour);
  world.applyHit(hit);
  for (const b of [f,neighbour]) assert.ok(sim.models.get(b._id)._wreck.cursor > 0);
  assert.equal(c.active.length, 1);
  assert.equal(world.hitLog[0].x, hit.x);
});

test('a remote live rocket uses the same demolition path and a replay cannot rekindle it', t => {
  const { scene, world, hit, c } = fixture(t);
  const gun = new Weapons(scene,world);
  const send = () => gun.detonate(hit.x, hit.y, hit.z, null, {}, { remote:true, id:'net:1', born:1000 });
  send();
  assert.equal(c.active.length,1);
  const [fire] = c.active;
  fire.suppress(1);
  send();
  assert.equal(fire.phase,'smoulder');
  assert.equal(fire.intensity,0);
  c.update(16);
  assert.equal(c.active.length,0);
  world.applyHits(structuredClone(world.hitLog));
  assert.equal(c.active.length,0);
});

test('glass or zero losses alone cannot ignite even on an exact rocket contact', t => {
  const { c, f, sim, world, hit } = fixture(t);
  Object.assign(f, { t:'residential', lv:3, h:10.2 });
  const m = sim.activate(f,true);
  const glass = m.pieces.find(p => p.kind === 'glass');
  assert.ok(glass);
  const point = { ...hit, x:glass.x, y:glass.y, z:glass.z };
  m.blast = () => Number(m.breakPane(glass));
  world.applyHit(point);
  assert.ok(glass.dead);
  world.applyHit({...point,id:'empty'});
  assert.equal(c.active.length, 0);
});

test('only a fresh live rocket survives the tile queue, never a restart or a historical replay', t => {
  for (const mode of ['live','restart','snapshot','stale']) {
    const { c, f, sim, world, cell, hit, clock } = fixture(t);
    world.city.chunkIndex.clear();
    if (mode === 'snapshot') world.applyHits([hit]);
    else world.applyHit(hit);
    assert.equal(c.active.length, 0);
    if (mode === 'restart') c.reset();
    if (mode === 'stale') clock.now += 60000;
    world.city.chunkIndex.set(f._home,cell);
    world._flushHits();
    assert.ok(sim.models.get(f._id).ruinK > 0);
    assert.equal(c.active.length, mode === 'live' ? 1 : 0, mode);
  }
});

test('real layers on a controlled clear street, from structural loss through water to departure', async t => {
  const loaders = {};
  for (const name of ['fire-service','flames','smoke','police-scene','medical']) {
    const file = new URL('../js/incidents/'+name+'.js', import.meta.url);
    if (!existsSync(file)) return t.skip('Awaiting '+name);
    loaders['./'+name+'.js'] = () => import(file);
  }
  const { world, scene, hit, sim, c } = fixture(t);
  c.dispose();
  const { Traffic } = await import('../js/traffic.js');
  const vehicles = { scene, cars:new Set() };
  const roads = [{t:'primary', w:7, d:1, v:50, ow:1, p:[[613,-528],[613,132]]}];
  const traffic = new Traffic({roads, signals:[]}, vehicles, world);
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(600,199,-200);
  camera.lookAt(hit.x,hit.y,hit.z);
  const system = world.incidents = createIncidents({world,scene,traffic,vehicles,camera,relaxed:true},loaders);
  t.after(() => system.dispose());
  await system.ready;
  assert.equal(system.layers.length,5);
  world.applyHit(hit);
  const [fire] = system.active;
  let lit=false, wet=false, steam=false, left=false;
  const phases = new Set();
  for (let i=0; i<1800; i++) {
    sim.advanceDamage(.05);
    system.update(.05);
    const truck = scene.getObjectByName('HZS');
    const flames = scene.getObjectByName('Building flames')?.visible;
    const plume = scene.getObjectByName('Fire smoke and steam')?.visible;
    phases.add(fire.phase);
    lit ||= !!(flames && plume && !fire.wetness);
    wet ||= !!(truck?.getObjectByName('HZS stream')?.count && fire.wetness && fire.intensity < 1);
    steam ||= !!(!flames && plume && fire.wetness > 0 && !fire.intensity);
    left ||= !system.active.length && !!truck;
  }
  assert.equal(system.layers.length,5);
  assert.deepEqual([...phases],['ignite','burn','smoulder','out']);
  assert.deepEqual({lit,wet,steam,left},{lit:true,wet:true,steam:true,left:true});
  assert.equal(system.active.length,0);
  assert.ok(!scene.getObjectByName('HZS'));
  assert.ok(sim.models.size && sim.debris.mesh.count===0);
});
