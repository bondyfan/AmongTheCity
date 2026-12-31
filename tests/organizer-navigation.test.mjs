import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { START, FINISH, distance } from '../server-city/races/course.js';
import { FRAME } from '../js/airport-plan.js';
import { loadCity } from '../js/geo.js';
import { Navigation } from '../js/navigation.js';
import { organizerRoad } from '../js/race/organizer-road.js';
import { organizerWaypoint } from '../js/race/organizer-waypoint.js';
import { prepareRaceMap } from '../js/race/traffic.js';
import { mapUrl, REGIONS } from '../js/regions.js';
import { sliceAhead } from '../js/routeahead.js';
import { WorldMap } from '../js/worldmap.js';

const goal = { x: FINISH.x, z: FINISH.z };
function raceMap() {
  const map = Object.assign(Object.create(WorldMap.prototype), {
    minimap: { setWaypoint(pin) { this.waypoint = pin; } },
    waypoint: null, followUid: null,
  });
  return { map, waypoint: organizerWaypoint(map) };
}

test('the organizer owns a pin only between grid and finish, including a retry', () => {
  const { map, waypoint } = raceMap();
  assert.equal(waypoint.sync(), false);
  waypoint.start();
  const initial = map.waypoint;
  assert.equal(waypoint.sync(), true);
  assert.equal(map.waypoint, initial);
  map.followUid = 'friend';
  map._setWaypoint(1, 2);
  assert.equal(waypoint.sync(), true);
  assert.equal(map.followUid, null);
  assert.deepEqual(map.waypoint, goal);
  assert.equal(map.minimap.waypoint, map.waypoint);
  waypoint.clear();
  assert.equal(waypoint.sync(), false);
  assert.equal(map.minimap.waypoint, null);
  waypoint.start();
  assert.deepEqual(map.waypoint, goal);
  // A later pin at identical coordinates belongs to its new owner.
  map.setWaypoint(goal.x, goal.z);
  waypoint.clear();
  waypoint.clear();
  assert.equal(waypoint.sync(), false);
  assert.deepEqual(map.waypoint, goal);
});

test('station to Lidl in metre steps, lost and overwritten pins, then a missed turn', async t => {
  const root = new URL('../public/', import.meta.url);
  t.mock.method(globalThis, 'fetch', async url => {
    assert.match(url, /^\/?data\//);
    return new Response(await readFile(new URL(url.replace(/^\//, ''), root)));
  });
  const city = await loadCity(mapUrl('manifest', REGIONS.cz));
  await city.ensureTiles(START.x, START.z);
  const nav = new Navigation(city, { deferGraph: true });
  assert.ok(await prepareRaceMap(city));
  const road = organizerRoad(city);
  assert.ok(road.end > 4400 && road.end < 4500);
  const { map, waypoint } = raceMap();
  const writes = t.mock.method(map, 'setWaypoint');
  const searches = t.mock.method(nav, 'reroute');
  const car = { speed: 25, heading: START.heading };
  waypoint.start();
  nav.setDestination(goal.x, goal.z);
  nav.update(.04, START.x, START.z, car, waypoint.sync());
  await nav._tiles.pending;
  const first = nav.route;
  const slice = { x: [], z: [], s: [] };
  let droppedAt = 0, samples = 0;
  for (let s = 0; s <= road.end; s++) {
    const p = road.at(s);
    if (distance(p.x, p.z) <= FINISH.radius) break;
    if (!droppedAt && Math.hypot(p.x - FRAME.x, p.z - FRAME.z) > 3500) {
      // Simulate the former disposal of a previously loaded airport.
      map.setWaypoint(null);
      droppedAt = s;
    }
    if (s === 2200) map.setWaypoint(FRAME.x, FRAME.z);
    car.heading = Math.atan2(-p.dx, -p.dz);
    nav.update(.04, p.x, p.z, car, waypoint.sync());
    assert.deepEqual(map.minimap.waypoint, goal);
    assert.equal(nav.route, first);
    assert.equal(nav.partial, false);
    assert.ok(nav.remainingM > 0 && Number.isFinite(nav.etaS));
    assert.ok(sliceAhead(nav.route, nav.routeCum, nav.routeS, 250, slice, 128, 0, nav.routeI) >= 2);
    samples++;
  }
  assert.ok(samples > 4400 && droppedAt > 0);
  assert.ok(nav.remainingM < 12 && distance(...first.at(-1)) < 1);
  assert.equal(writes.mock.callCount(), 5);
  assert.equal(searches.mock.callCount(), 1);
  t.diagnostic(road.end+' m, '+samples+' samples, simulated airport disposal at '+droppedAt+' m, one search');

  // Start again and miss the turn onto Hlaváčova.
  nav.clear();
  nav.setDestination(goal.x, goal.z);
  car.heading = START.heading;
  nav.update(.04, START.x, START.z, car, true);
  const original = nav.route;
  car.heading = Math.atan2(-51, 23);
  for (let x = 293; x <= 420; x++) nav.update(.04, x, -219.6 - (x - 292.7)*23/51, car, true);
  assert.notEqual(nav.route, original);
  assert.ok(!nav.partial && nav.offRoute < 5 && distance(...nav.route.at(-1)) < 1);
  assert.ok(nav.remainingM > 3000 && nav.remainingM < 6000);
  await nav._tiles.pending;
});

test('a fixed course survives missing and disconnected streets, then reconnects at bounded cost', t => {
  const road = p => ({ d: 1, t: 'residential', p });
  let arrive;
  const nav = new Navigation({ roads: [
    road([[0,0],[300,0],[1000,0]]), road([[100,100],[300,100]]),
  ], onTileLoaded(cb) { arrive = cb; } });
  const searches = t.mock.method(nav, 'reroute');
  const step = (x,z,dt = .05) => nav.update(dt, x, z, null, true);
  nav.setDestination(900, 0);
  step(0, 0);
  const original = nav.route;
  arrive({ roads: [road([[0,400],[100,400]])] });
  step(60, 0, 2);
  assert.equal(searches.mock.callCount(), 1);
  step(5000, 5000); // no start snap
  assert.equal(nav.route, original);
  step(130, 100, 1.1); // only an isolated lane
  assert.equal(nav.route, original);
  assert.equal(searches.mock.callCount(), 3);
  arrive({ roads: [road([[300,100],[300,0]])] });
  for (let i = 0; i < 18; i++) step(130+i, 100);
  assert.equal(searches.mock.callCount(), 3);
  step(150, 100, .2);
  assert.equal(searches.mock.callCount(), 4);
  assert.notEqual(nav.route, original);
  assert.deepEqual(nav.route[0], [150,100]);
  assert.deepEqual(nav.route.at(-1), [900,0]);
  assert.equal(nav.partial, false);
  nav.clear();
  step(200, 100, 10);
  assert.equal(nav.route, null);
});

test('passing beside the gate still provides a way back while the race is live', () => {
  const nav = new Navigation({ roads: [{ d:1, t:'residential', p:[[0,0],[1000,0]] }] });
  nav.setDestination(900, 0);
  nav.update(.04, 100, 0, null, true);
  nav.update(2, 915, 15, null, true);
  assert.ok(Math.abs(nav.remainingM - 15) < .1);
  assert.deepEqual(nav.route.at(-1), [900,0]);
});
