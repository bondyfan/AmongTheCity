import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
const THREE = await import('three');
const { Player } = await import('../js/player.js');
const { installDummies } = await import('../js/characters/dummy.js');
const { WALK } = await import('../js/config.js');
installDummies();

function setup() {
  const scene = new THREE.Scene();
  const p = new Player(scene, 0, 0, 0, 'runner:1');
  const input = { moveX: 0, moveZ: 0, keys: new Set() };
  const world = { collide: () => false, supportY: () => 0 };
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) p.update(1 / 60, { input, world, camYaw: 0 });
  };
  step(2);
  return { p, input, step, scene };
}

test('held Shift stays at 5.6, a double tap reaches the midpoint and keeps the recorded arms', () => {
  const { p, input, step } = setup();
  input.moveZ = -1;
  input.keys.add('ShiftLeft');
  step(50);
  assert.equal(p.speed, 5.6);
  input.keys.delete('ShiftLeft');
  step(2);
  input.keys.add('ShiftLeft');
  step(3);
  input.keys.delete('ShiftLeft');
  step(2);
  input.keys.add('ShiftLeft');
  step(35);
  assert.equal(p.sprinting, true);
  assert.equal(p.speed, (5.6 + 12) / 2);
  const z = p.pos.z;
  for (let i = 0; i < 60; i++) {
    step();
    p._cit.pose();
    assert.equal(p._cit.clipKey, 'move');
    assert.notEqual(p._cit.parts.elbowL.rotation.x, 1.7);
  }
  assert.ok(Math.abs(z - p.pos.z - WALK.sprint) < 1e-6);
  step(6 * 60);
  assert.equal(p.sprinting, false);
  assert.equal(p.speed, WALK.tired);
});

for (const run of [false, true]) test('jump, knee drive, compression and recovery ' + (run ? 'running' : 'standing'), () => {
  const { p, input, step } = setup();
  if (run) { input.keys.add('ShiftRight'); input.moveZ = -1; }
  step(40);
  const events = [];
  p.onLeap = e => events.push(e);
  input.keys.add('Space');
  step(14);
  const j = p._cit.parts;
  assert.ok(!p.grounded && p.y > .55);
  assert.equal(p._cit.state.airWeight, 1);
  assert.equal(p.jumpRun, +run);
  if (run) assert.ok(Math.abs(j.legR.rotation.x - j.legL.rotation.x) > .85);
  assert.ok(Math.min(j.kneeL.rotation.x, j.kneeR.rotation.x) < -1.2);
  assert.ok(p._cit.pose().every(Number.isFinite));
  step(22);
  assert.ok(p.grounded && j.body.position.y < -.075);
  step(5);
  assert.ok(p._cit.state.airWeight > 0 && p._cit.state.airWeight < 1);
  step(25);
  assert.equal(p._cit.state.airWeight, 0);
  assert.deepEqual(events, ['jump', 'land']);
});

for (const seat of [0, 1]) test('front seat ' + seat + ' turns out, steps over sill and releases control once', () => {
  const { p, step, scene } = setup();
  const car = { kind: 'octavia', mesh: new THREE.Group(), x: 0, z: 0, y: 0, heading: .38, len: 4.65, wid: 1.82, seats: [] };
  scene.add(car.mesh);
  p.inCar = car;
  p.seat = seat;
  car.seats[seat] = p;
  const events = [];
  assert.ok(p.beginExit({ onOut: () => events.push('out'), onShut: () => events.push('shut') }));
  const { tx, ty, tz, door } = p.exiting;
  assert.equal(car.seats[seat], null);
  step(17);
  assert.equal(p.exiting.phase, 'out');
  step(23);
  assert.ok((p.heading - car.heading) * door.side < -1.1);
  const j = p._cit.parts;
  assert.ok(j.torso.rotation.x < -.45);
  assert.ok((j.legL.rotation.x - j.legR.rotation.x) * door.side > .22);
  step(27);
  assert.equal(p.exiting, null);
  assert.deepEqual(events, ['out']);
  assert.ok(Math.abs(p.heading - car.heading) < .001);
  assert.deepEqual([p.pos.x, p.y, p.pos.z], [tx, ty, tz]);
  step(30);
  assert.deepEqual(events, ['out', 'shut']);
  assert.equal(p.doorAnim, null);
});
