import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';
import './car-canvas.mjs';
import { openFront } from './open-front.mjs';

register(new URL('./three-alias.mjs', import.meta.url));
const { Scene, PerspectiveCamera, Vector3 } = await import('three');
const { Player } = await import('../js/player.js');
const { makeCitizen } = await import('../js/citizen.js');
const { installDummies } = await import('../js/characters/dummy.js');
const { vasekHouse, house, DEPTH } = await import('../js/prologue-house.js');
const { buildingPlan } = await import('../js/interiors.js');
const { local } = await import('../js/panel-plan.js');
const { BuildingModel } = await import('../js/destructible.js');
const { InteriorVisit } = await import('../js/interior-visit.js');
const { storyLights } = await import('../js/prologue-lights.js');
const { tableScene } = await import('../js/prologue-table.js');
const { packRoom, roomSize } = await import('../js/webgpu/room-light.js');
installDummies();

function kitchen(t) {
  const scene = new Scene(), world = { terrain: { heightAt: () => 218.5 } };
  const set = vasekHouse(scene, world);
  const lights = storyLights(scene), camera = new PerspectiveCamera();
  const room = scene.getObjectByName('Pardubice • Vaškova kuchyň');
  const data = new Float32Array(roomSize);
  const pack = () => {
    packRoom(data, 0, camera.position, 2.5, 2.5, null, scene.userData.interiorVisit);
    return data.slice(76, 104);
  };
  let release;
  t.after(() => { release?.(); set.dispose(); lights.dispose(); });
  function start(done = () => assert.fail('Unexpected completion')) {
    const player = new Player(scene, 0, 0, 0, 'father');
    const friend = makeCitizen({ uid: 'vasek', archetype: 'man' });
    const hud = { action() {}, say() {}, phone() {}, veil() {}, cinema() {} };
    const film = tableScene({ scene, world, player, hud, lights, set, friend, done });
    release = () => { film.dispose(); player.dispose(); friend.dispose(); };
    return { film, player, cancel() { release(); release = null; } };
  }
  return { scene, room, set, camera, lights, pack, start };
}

test('7B and the street approach keep the hidden set out of the WebGPU room lights', t => {
  const { room, scene, pack } = kitchen(t);
  assert.equal(room.visible, false);
  assert.equal(scene.userData.interiorVisit, undefined);
  assert.ok(pack().every(v => v === 0));
});

function mappedHouse(t, scene, ground, id = 164627345) {
  // The actual gabled footprint in public/data/tiles/0_0.json, west entrance.
  const f = { _id: id, h: 7.4, t: 'yes', r: 'gabled',
    o: [[1215.7,1442.4],[1215.2,1453.5],[1222,1457.3],[1226.7,1449.1],[1223.9,1447.3],[1224,1442.8]] };
  const plan = buildingPlan(f, [], [], ground);
  plan.facades = false;
  const model = new BuildingModel(scene, f, plan, {}, { shellOnly: true });
  const visit = new InteriorVisit(scene);
  t.after(() => { visit.dispose(); model.dispose(); });
  model.addShell();
  model.ensureInterior();
  openFront(model);
  return { plan, visit, model };
}

test('opening the mapped front door at 119 uses its own floor and lamps during 7B', t => {
  const { scene, room, set, camera } = kitchen(t);
  const { plan, visit, model } = mappedHouse(t, scene, set.ground);
  const e = plan.entrance, y = plan.floors[0].y;
  assert.ok(Math.hypot(e.x - house.x, e.z - house.z) < .1);
  visit.visitRooms(model, { x: e.x + 1.85 * e.nx, z: e.z + 1.85 * e.nz }, y);
  const porch = visit.lights.find(l => l.userData.room?.kind === 'porch');
  assert.ok(porch?.intensity > 0);
  assert.ok(porch.userData.room.v1 <= -plan.fr.hv + .05);
  camera.position.set(e.x - 1.65 * e.nx, y + 1.6, e.z - 1.65 * e.nz);
  visit.visitRooms(model, camera.position, y);
  const data = new Float32Array(roomSize);
  packRoom(data, 0, camera.position, 2.5, 2.5, null, scene.userData.interiorVisit ?? visit);
  assert.ok(!room.visible && data[83] > 0);
  assert.ok(Math.abs(data[87] + 1.6) < 1e-4);
  assert.equal(plan.floors.length, 2);
  for (const [fi, floor] of plan.floors.entries()) {
    assert.equal(floor.rooms.length, 4);
    visit.visitRooms(model, camera.position, floor.y);
    const stair = visit.rooms.lights.find(l => l.room.kind === 'stair');
    assert.ok(stair);
    const { u, v } = local(plan.fr, stair.x, stair.z), { land } = plan.core;
    assert.ok(u > land.u0 && u < land.u1 && v > land.v0 && v < land.v1);
    visit.visitRooms(model, stair, floor.y);
    assert.ok(visit.lights.some(l => l.userData.room === stair.room && l.intensity > 5));
    for (const target of floor.rooms) {
      const fixture = visit.rooms.lights.find(l => l.room === target && l.y > floor.y + 2.2);
      assert.ok(fixture, 'Missing ceiling fixture in ' + fi + ' ' + target.kind);
      assert.ok(plan._foot(fixture.x, fixture.z, .55));
      visit.visitRooms(model, fixture, floor.y);
      assert.ok(visit.lights.some(l => l.userData.room === target && l.intensity > 0));
    }
  }
});

test('an unrelated house with the same footprint gets no story porch light', t => {
  const { plan, visit, model } = mappedHouse(t, new Scene(), 218.5, 164627346);
  visit.visitRooms(model, plan.entrance, plan.floors[0].y);
  assert.ok(!visit.rooms.lights.some(l => ['porch', 'stair'].includes(l.room?.kind)));
});

test('Last Train / 7A lights follow the kitchen, including the first frame and reverse shot', t => {
  const { room, scene, set, camera, lights, pack, start } = kitchen(t);
  const floor = set.ground - DEPTH;
  let ended = false;
  const { film } = start(() => { ended = true; });
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-4, a + ' vs ' + b);
  function inspect() {
    film.camera(camera, .016);
    const p = pack();
    assert.ok(room.visible);
    assert.deepEqual([...p.slice(0, 4)], [1, 0, 0, 1]);
    near(p[11] + camera.position.y, floor);
    near(p[23] + camera.position.y, floor + 2.67);
    for (const [k, lamp] of [[4, lights.a], [16, lights.b]]) {
      near(p[k] + camera.position.x, lamp.position.x);
      near(p[k + 1] + camera.position.y, lamp.position.y);
      near(p[k + 2] + camera.position.z, lamp.position.z);
      near(p[k + 3], lamp.intensity);
      near(p[k + 8] + p[k + 10], 6);
      near(p[k + 9] + p[k + 11], 5);
    }
    assert.ok(p[7] > p[19] && p[19] > 0);
    assert.ok(p[8] > p[10] && p[20] < p[22]);
    return p;
  }
  const first = inspect();
  film.update(3.5);
  film.use();
  film.update(1.6);
  film.update(25);
  const reverse = inspect();
  assert.ok(first[6] > 0 && reverse[6] < 0);
  assert.equal(first[7], reverse[7]);
  assert.notEqual(first[19], reverse[19]);
  film.skip();
  film.update(5);
  assert.ok(ended && !room.visible);
  assert.equal(scene.userData.interiorVisit, undefined);
  assert.ok(pack().every(v => v === 0));
});

test('cancelling the scene restores the previous visit and never clears a new owner', t => {
  const { scene, room, lights, set, start } = kitchen(t);
  const previous = scene.userData.interiorVisit = {};
  const { cancel } = start();
  assert.notEqual(scene.userData.interiorVisit, previous);
  cancel();
  assert.equal(scene.userData.interiorVisit, previous);
  assert.equal(room.visible, false);
  for (const lamp of [lights.a, lights.b]) {
    assert.equal(lamp.intensity, 0);
    assert.equal(lamp.userData.room, undefined);
  }
  set.show(lights);
  const next = scene.userData.interiorVisit = {};
  set.hide();
  assert.equal(scene.userData.interiorVisit, next);
});

test('lit calendar and framed close-up stay visible until normal completion', t => {
  const { room, camera, start, pack } = kitchen(t);
  const calendar = room.children.find(o => o.material?.map?.isCanvasTexture);
  assert.ok(calendar?.material.isMeshLambertMaterial);
  let ended = false;
  const { film, player } = start(() => { ended = true; });
  film.update(3.5);
  film.use();
  film.pose(1.4);
  film.update(1.6);
  for (let i = 0; i < 6; i++) film.update(25);
  film.update(7);
  film.pose(.016);
  film.camera(camera, .016);
  camera.updateMatrixWorld();
  const { parts, eye } = player._cit;
  const mouth = parts.head.localToWorld(new Vector3(0, eye.lipY, eye.z)).project(camera);
  assert.ok(Math.abs(mouth.x) < .5 && Math.abs(mouth.y) < .45 && mouth.z < 1);
  assert.ok(room.visible && pack()[7] > 0);
  film.update(25);
  film.update(5);
  assert.ok(ended && !room.visible && pack().every(v => v === 0));
});
