// Offline. Use the same compressed tiles, road smoothing and release hooks
// as the Czech game. The old overview.json covers a different street graph.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadCity } from '../js/geo.js';
import { Navigation } from '../js/navigation.js';
import { CoarseRoutes } from '../js/coarseroute.js';
import { mapResource } from '../js/mapcodec.js';
import { drawNavRoute } from '../js/maproute.js';
import { mapUrl, REGIONS } from '../js/regions.js';

const castle = [4020, -5390], sezemice = [6918, -3850], prague = [-95636, -6206];
const station = [25, -122], field = [-600, -2200];
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const road = (p, opts) => ({ p, t: 'residential', v: 50, d: 1, ...opts });

function choose(nav, from, to) {
  nav.setDestination(...to);
  nav.update(.016, ...from);
}

function complete(nav, dest, min, max) {
  assert.ok(nav.route?.length > 1);
  assert.equal(nav.partial, false);
  assert.equal(nav.coarseFrom, -1);
  assert.equal(nav.routeOff.length, nav.route.length);
  assert.ok(distance(nav.route.at(-1), dest) < (dest === sezemice ? 15 : 150));
  assert.ok(nav.remainingM > min && nav.remainingM < max, String(nav.remainingM));
  assert.ok(Number.isFinite(nav.etaS));
}

test('real Pardubice fields, streamed neighbours, missed turn and a distant map pin', async t => {
  const root = new URL('../public/', import.meta.url);
  const overview = mapUrl('overview', REGIONS.cz);
  let deny = true;
  const requests = [];
  t.mock.method(globalThis, 'fetch', async url => {
    assert.match(url, /^\/?data\//);
    requests.push(url);
    if (deny && url.endsWith('/tiles/1_-1.atc')) return new Response(null, { status: 503 });
    return new Response(await readFile(new URL(url.replace(/^\//, ''), root)));
  });
  const city = await loadCity(mapUrl('manifest', REGIONS.cz));
  await city.ensureTiles(...field);
  const nav = new Navigation(city, { overview });
  const homeCount = city.roads.length;
  const missing = city.tileAt(1, -1);
  assert.equal(missing.state, 0);
  choose(nav, field, sezemice);
  await nav._tiles.pending;
  nav.update(.016, ...field);
  assert.equal(nav.partial, true, 'the nearest loaded street is still 2 km from the pin');
  assert.equal(nav.coarseFrom, -1);
  assert.ok(nav.remainingM < 15000);
  assert.ok(!requests.includes(overview));
  assert.equal(requests.filter(f => f === missing.f).length, 1);
  deny = false;
  nav.update(31, ...field);
  await nav._tiles.pending;
  nav.update(.016, ...field);
  complete(nav, sezemice, 8000, 12000);
  assert.equal(city.roads.length, homeCount, 'navigation does not move the streamer');
  assert.equal(missing.state, 0);
  assert.ok(nav._tiles.extra.has(missing));
  // The actual map line starts at road access and ends at the planned point.
  const hold = {}, g = { beginPath() {}, moveTo() {}, lineTo() {}, stroke() {} };
  const m = drawNavRoute(g, nav, { cx:0, cy:0, k:1, c:1, s:0, ox:0, oz:0 }, 3, hold, ...field, 30);
  assert.ok(m > 1);
  assert.ok(distance(field, nav.route[0]) > 100);
  assert.deepEqual([hold.sl.x[0], hold.sl.z[0]], nav.route[0]);
  assert.ok(distance([hold.end.x, hold.end.z], nav.route.at(-1)) < .01);

  nav.clear();
  choose(nav, field, sezemice);
  await nav._tiles.pending;
  nav.update(.016, ...field);
  assert.ok(nav._tiles.extra.has(missing));
  complete(nav, sezemice, 8000, 12000);
  const previous = nav.route;
  await city.ensureTiles(3900, -3200);
  nav.update(.016, ...field);
  assert.equal(missing.state, 2);
  assert.ok(!nav._tiles.extra.has(missing));
  assert.notEqual(nav.route, previous);
  complete(nav, sezemice, 8000, 12000);
  for (const [from, access, k, s] of [
    [field, [-415, -2146], 8500, 12000],
    [[-1000, -2600], [-551, -2917], 9500, 12500],
    [[3000, -3000], [2933, -3017], 4500, 7000],
    [[200, -4600], [543, -5520], 6000, 10500],
  ]) {
    for (const a of [from, access]) for (const dest of [castle, sezemice]) {
      choose(nav, a, dest);
      await nav._tiles.pending;
      nav.update(.016, ...a);
      complete(nav, dest, 2000, dest === castle ? k : s);
      assert.ok(nav.route.every(([x,z]) => x > -3000 && x < 9500 && z > -8500 && z < 1000));
      if (a === access) assert.ok(distance(a, nav.route[0]) < 3);
    }
  }
  assert.ok(!requests.includes(overview));

  choose(nav, [292.7, -219.6], sezemice);
  await nav._tiles.pending;
  nav.update(.016, 292.7, -219.6);
  assert.equal(nav.nextTurn.street, 'Hlaváčova');
  const before = nav.route, car = { speed: 17, heading: Math.atan2(-51, 23) };
  const drive = x => nav.update(.06, x, -219.6 - (x - 292.7) * 23 / 51, car);
  for (let x = 293; x <= 335; x++) drive(x);
  assert.ok(nav.routeS > 40 && nav.nextTurn.dist < 12);
  for (let x = 336; x <= 420; x++) drive(x);
  assert.notEqual(nav.route, before);
  assert.ok(nav.route[1][0] > nav.route[0][0], 'leave the missed turn behind');
  assert.ok(nav.offRoute < 5);
  complete(nav, sezemice, 7000, 13000);

  choose(nav, station, prague);
  assert.ok(nav.partial);
  await nav._coarseP;
  nav.update(.016, ...station);
  await nav._tiles.pending;
  nav.update(.016, ...station);
  complete(nav, prague, 100000, 150000);
  assert.ok(requests.includes(overview));
  assert.ok(nav._joints.some(j => j.street === 'Pařížská' || j.street === 'Dlouhá'));
  assert.equal(nav.stats.capped, false);
  assert.equal(city.tileAt(-20, -2).state, 0);
  nav.clear();
  await nav._tiles.pending;
  assert.equal(nav._tiles.extra.size, 0);
  assert.equal(nav._tiles.pending, null);
});

test('Pardubice station to Ostrava reaches a real street beyond Olomouc while parked', async t => {
  const root = new URL('../public/', import.meta.url);
  let deny = true;
  t.mock.method(globalThis, 'fetch', async url => {
    assert.match(url, /^\/?data\//);
    if (deny && url.endsWith('/tiles/32_7.atc')) return new Response(null, { status: 503 });
    return new Response(await readFile(new URL(url.replace(/^\//, ''), root)));
  });
  const city = await loadCity(mapUrl('manifest', REGIONS.cz));
  await city.ensureTiles(...station);
  const homeCount = city.roads.length;
  const { places } = await mapResource(mapUrl('places', REGIONS.cz));
  const pin = name => places.find(p => p.t === 'city' && p.n === name).p;
  const ostrava = pin('Ostrava'), olomouc = pin('Olomouc');
  const nav = new Navigation(city, { overview: mapUrl('overview', REGIONS.cz) });
  choose(nav, station, ostrava);
  await nav._coarseP;
  nav.update(.016, ...station);
  await nav._tiles.pending;
  nav.update(.016, ...station);
  assert.ok(nav._tiles.known(...ostrava), 'destination loaded despite a missing intermediate tile');
  assert.equal(nav.partial, true, 'the overview cannot bridge the missing roads');
  assert.equal(nav.coarseFrom, -1);
  assert.ok(distance(nav.route.at(-1), ostrava) > 20000);

  deny = false;
  nav.update(31, ...station);
  await nav._tiles.pending;
  nav.update(.016, ...station);
  complete(nav, ostrava, 200000, 300000);
  assert.equal(nav.stats.capped, false);
  assert.ok(nav.route.some(p => distance(p, olomouc) < 8000));
  assert.ok(nav._joints.some(j => j.street === 'Kostelní' && j.s > 200000));
  const hold = {}, g = { beginPath() {}, moveTo() {}, lineTo() {}, stroke() {} };
  drawNavRoute(g, nav, { cx:0, cy:0, k:.002, c:1, s:0, ox:0, oz:0 }, 3, hold, ...station, 30);
  assert.ok(distance([hold.end.x, hold.end.z], ostrava) < 60);
  assert.equal(city.roads.length, homeCount, 'the world stayed in Pardubice');

  // A through tile becomes a local destination, with entrances restored.
  const middle = city.tileAt(Math.floor(olomouc[0] / city.tile), Math.floor(olomouc[1] / city.tile));
  assert.equal(nav._tiles.extra.get(middle).roads.some(r => r.t === 'service'), false);
  choose(nav, station, olomouc);
  await nav._tiles.pending;
  nav.update(.016, ...station);
  assert.ok(nav._tiles.extra.get(middle).roads.some(r => r.t === 'service'));
  assert.equal(nav.partial, false);
  nav.clear();
  await nav._tiles.pending;
  assert.equal(nav._tiles.extra.size, 0);
});

test('disconnected service roads at both ends are not compulsory access points', () => {
  const nav = new Navigation({roads:[
    road([[0,0],[1000,0]]),
    road([[0,175],[100,175]], {t:'service'}),
    road([[900,175],[1000,175]], {t:'service'}),
    road([[0,185],[1000,185]], {t:'trunk', ow:1}),
  ]});
  choose(nav, [25,200], [975,200]);
  assert.ok(!nav.partial);
  assert.deepEqual(nav.route, [[25,0],[975,0]]);
  choose(nav, [25,175], [975,0]);
  assert.ok(nav.partial, 'a vehicle already on the isolated lane cannot teleport off it');
});

test('a late arm restores a simplified T in either arrival order and retains the one-way', () => {
  for (const first of [true, false]) {
    const main = road([[0,0],[1000,0]], {ow:1});
    const arm = road([[500,300],[500,.2]]);
    let arrive;
    const nav = new Navigation({ roads: [first ? main : arm], onTileLoaded(cb) { arrive = cb; } });
    choose(nav, [500,250], [900,0]);
    arrive({roads:[first ? arm : main]});
    nav.update(.01, 500,250);
    assert.ok(!nav.partial && Math.abs(nav.remainingM - 650) < 1);
    choose(nav, [500,250], [100,0]);
    assert.ok(nav.partial);
    nav.releaseTile({roads:[arm]});
    arrive({roads:[arm]});
    nav.update(.01, 500,250);
    assert.ok(nav.partial);
  }
});

test('a pin across water uses the bridge even when a driveway on this bank is closer', () => {
  const roads = [road([[0,0],[0,500]]), road([[0,500],[50,500]], {br:1,l:1}),
    road([[50,500],[50,0]]), road([[0,0],[19,0]]), road([[19,0],[50,0]], {d:0})];
  const nav = new Navigation({roads, water:[{o:[[21,-200],[26,-200],[26,900],[21,900]]}]});
  choose(nav, [0,50], [28,0]);
  assert.equal(nav.partial, false);
  assert.ok(nav.remainingM > 990);
  assert.deepEqual(nav.route.at(-1), [50,0]);
  assert.ok(nav.route.some(([x,z])=>x===50 && z===500));
});

test('a bridge crossing at an interior vertex and an overview weld are not exits', () => {
  const nav = new Navigation({roads:[
    road([[0,0],[0,300],[0,600]], {br:1, l:1}),
    road([[-500,300],[0,300],[500,300]]),
  ]});
  choose(nav, [0,50], [480,300]);
  assert.ok(nav.partial);
  nav.coarse = new CoarseRoutes([{t:'primary',p:[[0,600],[0,1200]]},
    {t:'primary',p:[[0,1270],[0,5000]]}]);
  choose(nav, [0,50], [0,5000]);
  assert.equal(nav.coarseFrom, -1);
  assert.ok(nav.route.every(([,z]) => z <= 600));
});
