import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_RULES, validateRoute } from '../js/premium/routes/model.js';
import { createBus } from '../js/premium/rooms/bus.js';
import { invites } from '../js/premium/challenges/inbox.js';
import { createRace, formatTime, validRun, replayAt } from '../js/premium/challenges/race.js';
import { startSession, worldMatches, personalBests, startError } from '../js/premium/challenges/session.js';
import { isChallengeActive } from '../js/premium/challenges/state.js';
import { challengeLink, challengeId, readChallenge, readJson, PATH } from '../js/premium/challenges/protocol.js';
import { challengeClient } from '../js/premium/challenges/client.js';
import { createChallengeServer } from '../js/premium/challenges/server.js';

const route = validateRoute({
  v: 1, name: 'Most a řeka', id: 'loop_1', region: 'cz', rules: { ...DEFAULT_RULES, car: 'fabia' },
  points: [0, 40, 80].map(x => ({ x, z: 0 })),
});
const car = () => ({ x: 0, z: 0, y: 220, speed: 0, kind: 'fabia', heading: -Math.PI / 2 });
const origin = 'http://localhost:5180';
const location = { origin, pathname: '/hra/' };
const uid = 'p' + 'a'.repeat(32);
const other = 'p' + 'b'.repeat(32);
const testId = crypto.randomUUID();

function drive(hz = 20, rival = null) {
  const race = createRace(route, rival), c = car();
  for (let i = 0; i < 3 * hz; i++) race.step(1 / hz, c);
  assert.equal(race.next, 1);
  c.speed = 25;
  for (let i = 1; i <= 3 * hz && !race.result; i++) {
    c.x = 25 * i / hz;
    race.step(1 / hz, c);
  }
  assert.equal(race.error, '');
  return race;
}

test('countdown resets, timing is frame-independent and the ghost follows the same clock', () => {
  const race = createRace(route), c = car();
  for (let i = 0; i < 40; i++) race.step(.05, c);
  assert.equal(race.countdown, 1);
  c.speed = 4;
  race.step(.05, c);
  assert.equal(race.countdown, 0);
  assert.equal(race.next, 0);
  const a = drive(60), b = drive(144, a.result);
  assert.equal(a.ms, 2880);
  assert.equal(formatTime(a.ms), '0:02,880');
  assert.equal(a.ms, b.ms);
  assert.equal(b.delta, 0);
  assert.equal(validRun(route, a.result), true);
  assert.deepEqual(a.result.rows.filter(r => r[5] >= 0).map(r => r[0]), [0, 1280, 2880]);
  assert.ok(Math.abs(replayAt(a.result, 1000).x - 25) < .1);
  assert.equal(replayAt(a.result, a.ms), null);
  const turn = { ms: 200, rows: [[0, 0, 0, 0, 3140], [200, 0, 0, 0, -3140]] };
  assert.ok(Math.abs(replayAt(turn, 100).heading - Math.PI) < .001);
});

test('swept gates accept a fast crossing and never skip a mandatory checkpoint', () => {
  const c = car(), track = createRace(route);
  for (let i = 0; i < 12; i++) track.step(.25, c);
  c.x = 30; track.step(.25, c);
  c.x = 55; track.step(.25, c);
  assert.equal(track.next, 2);
  c.x = 80; track.step(.25, c);
  assert.equal(track.result.ms, 670);
  const missed = createRace(route), d = car();
  for (let i = 0; i < 12; i++) missed.step(.25, d);
  for (const [x,z] of [[10,15], [30,15], [60,15], [80,0]]) {
    Object.assign(d, {x,z});
    missed.step(.25, d);
  }
  assert.equal(missed.next, 1);
  assert.equal(missed.result, null);
  d.x = 300;
  missed.step(.05, d);
  assert.match(missed.error, /Skok/);
});

test('foreign routes and ghosts reject malformed data, wrong cars, order, time and jumps', () => {
  const item = { v: 1, id: testId, route, ghost: drive().result };
  assert.deepEqual(readChallenge(item), item);
  for (const corrupt of [
    x => x.route.name = '<img>', x => x.route.points[0].x = Infinity, x => x.route.v++,
    x => x.route.id = 'bad/id', x => x.route.rules.police = 1, x => x.route.points.reverse(),
    x => x.ghost.rows[1][0] = 0, x => x.ghost.rows.at(-1)[1] -= 50,
    x => x.ghost.rows[0][1] = 500, x => x.ghost.rows[1][1] = 5000,
    x => x.ghost.rows[1][4] = 9999, x => x.ghost.rows.find(r => r[5] === 1)[5] = -1,
    x => x.ghost.rows[1][2] = NaN, x => x.ghost.rows[1][3] = 1e9,
    x => x.ghost.ms++, x => x.ghost.kind = 'octavia', x => x.ghost.kind = 'constructor',
    x => x.host = true, x => x.ghost.rows.length = 100000,
  ]) {
    const bad = structuredClone(item);
    corrupt(bad);
    assert.equal(readChallenge(bad), null, String(corrupt));
  }
});

function api() {
  let user = uid, time = Date.now(), active = true;
  const env = { PREMIUM_ACCOUNTS: { getByName: id => ({ status: async () => ({
    mode: 'test', uid: id, active, plan: 'monthly', expiresAt: Date.now() + 100000,
  }) }) } };
  const handle = createChallengeServer({ env, authenticate: async () => user, now: () => time });
  const send = (path, init) => handle(new Request(origin + path, { ...init, headers: { origin, ...init.headers } }));
  return {
    send, client: challengeClient(null, send),
    post: (path, data, host = origin) => send(PATH + path, {
      method: 'POST', headers: { origin: host, 'content-type': 'application/json' }, body: JSON.stringify(data),
    }),
    user(id) { user = id; }, expire() { active = false; }, nextDay() { time += 86400000; },
  };
}

test('verified creator, Free guest, response on original route and inherited expiry', async () => {
  const a = api(), replay = drive().result;
  const id = await a.client.create(uid, route, replay);
  a.expire();
  await assert.rejects(a.client.create(uid, route, null), /oprávnění/);
  a.user(null);
  const invite = await a.client.read(id);
  assert.deepEqual(invite, { v: 1, id, route, ghost: replay });
  const guest = drive(30, invite.ghost);
  const reply = await a.client.reply(id, guest.result);
  assert.notEqual(reply, id);
  assert.deepEqual((await a.client.read(reply)).ghost, guest.result);
  assert.deepEqual((await a.client.read(id)).ghost, replay);
  assert.equal((await a.post('reply', { id, ghost: guest.result, route })).status, 400);
  assert.equal((await a.post('reply', { id, ghost: { ...guest.result, ms: 1 } })).status, 422);
  a.nextDay();
  for (const key of [id, reply]) await assert.rejects(a.client.read(key), /dostupná/);
});

test('server does not trust body identity, foreign origins, forged data or unbounded streams', async () => {
  const a = api(), data = { uid, route, ghost: null };
  assert.equal((await a.post('create', data, 'https://example.org')).status, 403);
  assert.equal((await a.post('create', { ...data, admin: true })).status, 400);
  assert.equal((await a.post('create', { ...data, ghost: {} })).status, 422);
  assert.equal((await a.post('create', { ...data, route: {} })).status, 422);
  a.user(other);
  assert.equal((await a.post('create', data)).status, 401);
  a.user(null);
  assert.equal((await a.post('create', data)).status, 401);
  assert.equal((await a.post('read', { id: '../dubina' })).status, 400);
  assert.equal((await a.post('read', { id: testId })).status, 404);
  assert.equal(await readJson(Response.json({ msg: 'a'.repeat(80) }), 10), null);
  const invalid = challengeClient(null, async () => Response.json({
    v: 1, id: crypto.randomUUID(), route, ghost: null,
  }));
  await assert.rejects(invalid.read(testId), /Neplatná/);
});

test('only same-game links and host invitations from the current room are accepted', () => {
  const url = challengeLink(testId, location);
  assert.equal(challengeId(url, location), testId);
  const game = { origin, pathname:'/hra' };
  assert.equal(challengeId(origin + '/#vyzva/' + testId, game), testId);
  assert.equal(challengeId('https://example.org/#vyzva/' + testId, game), null);
  assert.equal(challengeId('#vyzva/' + testId, location), testId);
  for (const invalid of ['#dubina/' + testId, url + '?x', url.replace('localhost', 'example.org'), testId + '/'])
    assert.equal(challengeId(invalid, location), null);
  const browser = Object.assign(new EventTarget(), { location: { ...location, hash: '#vyzva/' + testId }, history: {} });
  const { api, bind } = createBus(), wire = bind({ send() {} });
  const inbox = invites(api, browser, () => {});
  assert.equal(inbox.entries().length, 1);
  const room = { id: 's1', selfId: 'me', hostId: 'host', members: ['me', 'host', 'other'].map(id => ({ id })) };
  wire.publish(room);
  const msg = { roomId: room.id, channel: 'challenges', fromId: 'host', isHost: true, payload: { v: 1, id: crypto.randomUUID() } };
  for (const diff of [{ isHost: false }, { fromId: 'other' }, { roomId: 's2' }, { payload: { ...msg.payload, route } }])
    wire.receive({ ...msg, ...diff });
  assert.equal(inbox.entries().length, 1);
  wire.receive(msg);
  wire.receive(msg);
  assert.equal(inbox.entries().length, 2);
  wire.publish(null);
  assert.equal(inbox.entries().length, 1);
  inbox.dispose();
  wire.publish(room);
  wire.receive(msg);
  assert.equal(inbox.entries().length, 0);
  wire.dispose();
});

function host() {
  const c = car();
  return {
    profileKey: () => 'solo:cz', account: () => null, regionId: () => 'cz',
    game: { car: c }, player: { inCar: c, seat: 0 }, signal: new AbortController().signal,
    graphicsApi: 'webgpu', isBusy: ({ except }) => except !== 'challenges',
    worldMap: { waypoint: { x: 8, z: 3 }, setWaypoint(x,z) { this.waypoint = x === null ? null : {x,z}; } },
  };
}

test('driving, room constraints, busy state, navigation and cleanup stay local', () => {
  const ctx = host();
  const custom = { ...route, rules: { ...route.rules, hour: 5, police: false } };
  const room = { id: 'a', region: route.region, settings: { ...custom.rules, weather: 'fog' } };
  assert.ok(worldMatches(custom, room));
  assert.equal(worldMatches(custom, null), false);
  assert.equal(worldMatches(custom, { ...room, settings: { ...room.settings, hour: 4 } }), false);
  assert.ok(startError({ ...ctx, graphicsApi: null }, route, null));
  assert.ok(startError({ ...ctx, player: { ...ctx.player, seat: 1 } }, route, null));
  assert.ok(startError({ ...ctx, isBusy: () => true }, route, null));
  const map = ctx.worldMap, before = map.waypoint;
  let clean = 0, result;
  const view = () => ({ update() {}, dispose() { clean++; } });
  const session = startSession(ctx, route, null, null, view, (_, run) => result = run);
  assert.deepEqual(map.waypoint, route.points[0]);
  assert.equal(isChallengeActive(), true);
  for (let i = 0; i < 60; i++) session.step(.05);
  assert.deepEqual(map.waypoint, route.points[1]);
  for (let i = 1; i <= 40; i++) {
    ctx.game.car.x = i * 2;
    session.step(.05);
  }
  assert.equal(result.ms, 1800);
  assert.deepEqual(map.waypoint, before);
  assert.equal(clean, 1);
  assert.equal(isChallengeActive(), false);
  const s2 = startSession(ctx, custom, null, room, view, () => {});
  map.setWaypoint(-4, 9);
  s2.roomChanged(null);
  assert.deepEqual(map.waypoint, { x: -4, z: 9 });
  assert.equal(clean, 2);
  assert.equal(isChallengeActive(), false);
  const data = new Map();
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
      getItem: key => data.get(key) ?? null, setItem: (key,value) => data.set(key, value),
    } });
    const records = personalBests(ctx);
    assert.ok(records.save(route, result));
    assert.deepEqual(records.load(route), result);
    assert.equal(records.load({ ...route, name: 'Another' }), null);
    ctx.profileKey = () => 'other';
    assert.equal(records.load(route), null);
    assert.equal(data.size, 1);
  } finally {
    if (saved) Object.defineProperty(globalThis, 'localStorage', saved);
    else delete globalThis.localStorage;
  }
});
