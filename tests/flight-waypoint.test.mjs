import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';
import './car-canvas.mjs';
import { WorldMap } from '../js/worldmap.js';
import { airportMarks } from '../js/airport-marks.js';
import { FRAME, LANES, toWorld } from '../js/airport-plan.js';
import { terminalSteps } from '../js/flight-terminal.js';
import { directions, distance, STATION, toStation, TURN } from '../js/welcome/kuba/route.js';
import { lane } from '../js/welcome/story/m2/drive/lane.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { Scene } = await import('three');
const { createFlight } = await import('../js/flight.js');

// Use the real flight update, map and mission pin. The HUD needs only a few
// text fields. There is no renderer in this test.
function fixture(t) {
  const previous = document;
  const node = () => ({
    style: {}, classList: { add() {}, toggle() {}, remove() {} }, append() {}, remove() {},
    querySelector: () => ({}), querySelectorAll: () => Array.from({ length: 6 }, () => ({ parentElement: {} })),
  });
  globalThis.document = {
    createElement: tag => tag === 'canvas' ? previous.createElement(tag) : node(),
    head: node(), body: node(),
  };
  let flight;
  function dispose() {
    flight?.dispose();
    flight = null;
  }
  t.after(() => {
    try { dispose(); }
    finally { globalThis.document = previous; }
  });
  const map = Object.assign(Object.create(WorldMap.prototype), { waypoint: null, minimap: {} });
  const player = { pos: { x: -2084.9, z: 1225.4 }, y: 0 };
  const world = { heightAt: () => 0 };
  const wallet = { canPay: () => true, pay: () => true };
  flight = createFlight({ scene: new Scene(), world, player, map, wallet });
  const tick = () => flight.update(.21);
  return { map, player, flight, tick, dispose };
}

test('Kuba keeps the station approach through the Pardubice airport streaming area', t => {
  const { map, player, tick, dispose } = fixture(t);
  const route = directions({ worldMap: map });
  route.point(toStation(player.pos), true);
  const station = map.waypoint;
  assert.deepEqual(station, TURN);
  let closest = Infinity;
  for (const [x, z] of lane) {
    const d = distance({ x, z }, FRAME);
    if (d >= 2500) continue;
    closest = Math.min(closest, d);
    Object.assign(player.pos, { x, z });
    tick();
    assert.equal(map.waypoint, station);
    assert.equal(map.minimap.waypoint, station);
  }
  assert.ok(closest < 400);
  dispose();
  assert.ok(route.active);
  route.point(toStation(STATION));
  assert.deepEqual(map.waypoint, STATION);
});

test('passing the airport leaves free roam, deliberate airport pins and cancellation alone', t => {
  const { map, player, tick, dispose } = fixture(t);
  tick();
  assert.equal(map.waypoint, null);
  const airport = airportMarks().find(p => p.label === 'Letiště Pardubice');
  map.setWaypoint(airport.x, airport.z);
  const manual = map.waypoint;
  tick();
  Object.assign(player.pos, terminalSteps().target({ state: 'none' }));
  tick();
  assert.equal(map.waypoint, manual);
  map.cancelWaypoint();
  tick();
  tick();
  assert.equal(map.waypoint, null);
  map.followUid = 'friend';
  map._followPeer([{ uid: 'friend', ...STATION }]);
  tick();
  dispose();
  assert.equal(map.followUid, 'friend');
  assert.deepEqual(map.waypoint, STATION);
});

test('a ticket starts guidance through security, and a manual cancellation sticks', t => {
  const { map, player, flight, tick } = fixture(t);
  Object.assign(player.pos, terminalSteps().target({ state: 'none' }));
  assert.ok(flight.book('pedPrg'));
  tick();
  const lane = LANES[0];
  assert.deepEqual(map.waypoint, toWorld(lane.u, lane.arch - 3.1));
  Object.assign(player.pos, map.waypoint);
  assert.ok(flight.use());
  tick();
  assert.deepEqual(map.waypoint, toWorld(lane.u, lane.arch + 1.25));
  map.cancelWaypoint();
  tick();
  tick();
  assert.equal(map.waypoint, null);
});

test('a manual pin at the same coordinates survives flight refresh and disposal', t => {
  const { map, flight, tick, dispose } = fixture(t);
  assert.ok(flight.book('pedPrg'));
  tick();
  map.setWaypoint(map.waypoint.x, map.waypoint.z);
  const replacement = map.waypoint;
  tick();
  dispose();
  assert.equal(map.waypoint, replacement);
});

test('security hands the route to the gate and disposal removes the flight pin', t => {
  const { map, player, flight, tick, dispose } = fixture(t);
  const steps = terminalSteps();
  Object.assign(player.pos, steps.target({ state: 'none' }));
  assert.ok(flight.book('pedPrg'));
  tick();
  Object.assign(player.pos, map.waypoint);
  assert.ok(flight.use());
  const { u, arch } = LANES[0];
  Object.assign(player.pos, toWorld(u, arch + 2.6));
  for (let i = 0; i < 21; i++) tick();
  assert.ok(flight.use());
  tick();
  assert.equal(flight.trip.state, 'airside');
  assert.deepEqual(map.waypoint, steps.target(flight.trip, flight.trip.gate));
  dispose();
  assert.equal(map.waypoint, null);
});
