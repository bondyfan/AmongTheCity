import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import { BAR, DUPLEX, layout, push } from '../js/clubs/plan.js';
import { planFor, support } from '../js/clubs/duplex/plan.js';
import { clubData, clubStore, defaultClub, lounges, atLounge, programme, duration } from '../js/premium/clubs/model.js';
import { createSession } from '../js/premium/clubs/session.js';
import { createBus } from '../js/premium/rooms/bus.js';
import { createRelay } from '../js/premium/rooms/server/relay.js';
import { DEFAULTS, readRoom } from '../js/premium/rooms/protocol.js';
import { createMotion, createPose, standing } from '../js/premium/clubs/motion.js';
import { install } from '../js/premium/clubs/install.js';
register(new URL('./three-alias.mjs', import.meta.url));
const { Group, Scene } = await import('three');
const { buildJoints } = await import('../js/bodyjoints.js');
const { bodyDims } = await import('../js/bodyshape.js');
const { mountSign } = await import('../js/premium/clubs/sign.js');

const card = { ...defaultClub, name: 'Noční linka', colors: 2, mark: 3 };
function avatar() {
  const group = new Group(), body = new Group();
  group.add(body);
  return { group, parts: buildJoints(bodyDims('m30', 1.8), group, body).J };
}

function world() {
  const site = { p: BAR, base: 200, inside: () => true };
  const ctx = {
    scene: new Scene(), game: {}, input: {}, isBusy: () => false, graphicsApi: 'webgpu', profileKey: () => 'test',
    player: { _cit: avatar(), pos: BAR.at(3.9, 18), y: 200, grounded: true, speed: 0 },
    world: { clubs: { near: site } }, regionId: () => 'cz',
  };
  return ctx;
}

function club(api, state = {}) {
  const ctx = world();
  const now = () => state.now ?? 100_000;
  const session = createSession({
    rooms: api, now, premium: () => !!state.paid, valid: () => !state.stale,
    available: () => !state.busy, canDance: lounge => !state.busy &&
      standing(ctx) && atLounge(ctx.world.clubs, lounge, ctx.player.pos, ctx.player.y),
    notify: () => {}, newId: () => 'reservation-1',
  });
  const motion = createMotion(ctx, session, api, now);
  return { ctx, session, motion, state };
}

test('club data is bounded, scoped to a profile and survives stale and corrupt saves', () => {
  const db = new Map(), storage = { getItem: k => db.get(k) ?? null, setItem: (k,v) => db.set(k,v) };
  const local = clubStore('a', storage), other = clubStore('b', storage);
  assert.deepEqual(clubData({ ...card, name: '  Noční    linka  ', paid: true }), card);
  for (const bad of [{ name: '<img>' }, { name: 'A\u202eB' }, { name: 'a'.repeat(25) },
    { dance: -1 }, { mark: 5 }, { colors: '0' }, { gesture: 'unknown' }, { finale: .5 }])
    assert.equal(clubData({ ...card, ...bad }), null);
  const a = local.save(card);
  assert.deepEqual(local.read().club, card);
  assert.equal(other.read().club, null);
  assert.ok(local.save({ ...card, mark: 4 }).error);
  assert.ok(!local.save({ ...card, mark: 4 }, a.raw).error);
  const key = [...db.keys()][0];
  db.set(key, '{');
  assert.ok(local.save(card).error);
  assert.equal(db.get(key), '{');
  assert.ok(clubStore(null, storage).save(card).error);
  assert.ok(clubStore('b', { ...storage, setItem() { throw Error(); } }).save(card).error);
});

test('both reservations use reachable existing booth aisles and reject the street and wrong floor', () => {
  for (const [site, lounge, u, v, plan] of [[BAR, lounges.bar, 3.9, 18, layout(BAR)],
    [DUPLEX, lounges.gallery, -4.4, 23.1, planFor(4)]]) {
    const y = 201 + lounge.floor, clubs = { near: { p: site, base: 201, inside: () => true } };
    const pos = site.at(u, v);
    assert.ok(!push(plan.blocks, { u, v }, .48, 0, 1.9));
    if (site === DUPLEX) assert.equal(support({ u, v }, lounge.floor), lounge.floor);
    assert.ok(atLounge(clubs, lounge, pos, y));
    assert.ok(!atLounge(clubs, lounge, lounge.door, y));
    assert.ok(!atLounge(clubs, lounge, pos, y - 4.2));
    assert.ok(!atLounge(clubs, lounge, pos, NaN));
    const root = new Group(), clear = mountSign(root, lounge, card);
    const mesh = root.children[0];
    let releases = 0;
    for (const item of [mesh.geometry, mesh.material, mesh.material.map])
      item.addEventListener('dispose', () => releases++);
    clear();
    assert.equal(releases, 3);
    assert.equal(root.children.length, 0);
  }
});

test('gesture and dance drivers release the actual joints without changing movement or the next pose', () => {
  const cit = avatar(), pose = createPose(), j = cit.parts;
  const origin = j.body.position.clone();
  pose.apply(cit, { gesture: 'wave', age: 1, seconds: 2 });
  assert.ok(j.armR.rotation.x > 1);
  pose.restore();
  assert.equal(j.armR.rotation.x, 0);
  for (let dance = 0; dance < 7; dance++) {
    pose.apply(cit, { dance, beat: 4.55, weight: 1 });
    assert.ok(j.kneeR.rotation.x < 0 && j.body.position.y < 0);
    assert.equal(j.legR.rotation.order, 'XYZ');
    assert.ok(Number.isFinite(j.footR.rotation.x));
    pose.restore();
    assert.deepEqual(j.body.position, origin);
    assert.equal(j.kneeR.rotation.x, 0);
  }
  pose.apply(cit, { gesture: 'point', age: 1, seconds: 2 });
  j.armR.rotation.x = .18;
  pose.restore();
  assert.equal(j.armR.rotation.x, .18);
});

test('ordinary dance, vehicle, combat, movement and mission always take precedence', () => {
  const { ctx, session, motion, state } = club(createBus().api, { paid: true });
  assert.equal(motion.play('wave'), undefined);
  state.now = 101_000;
  motion.step();
  assert.ok(ctx.player._cit.parts.armR.rotation.x > 1);
  ctx.input.moveX = 1;
  motion.step();
  assert.ok(!motion.active);
  assert.equal(ctx.player._cit.parts.armR.rotation.x, 0);
  ctx.input.moveX = 0;
  for (const key of ['inCar', 'held', 'ragdoll', 'swimming', 'bike', 'combatPose', 'cover', 'transitRide']) {
    ctx.player[key] = true;
    assert.ok(motion.play('wave'), key);
    ctx.player[key] = null;
  }
  ctx.world.clubs.dancing = true;
  assert.ok(motion.play(null, 2));
  assert.equal(ctx.world.clubs.dancing, true);
  ctx.world.clubs.dancing = false;
  ctx.isBusy = () => true;
  assert.ok(motion.play('point'));
  session.dispose();
});

test('Free cannot host, expiry preserves the current routine and blocks new actions', () => {
  const { session: s, state, ctx } = club(createBus().api);
  assert.ok(s.reserve(card, 'bar'));
  state.paid = true;
  assert.ok(s.reserve(card, '__proto__'));
  assert.equal(s.reserve(card, 'bar'), undefined);
  assert.ok(s.reserve(card, 'gallery'));
  ctx.player.pos = BAR.at(0, -4);
  assert.ok(s.start());
  ctx.player.pos = BAR.at(3.9, 18);
  state.now = s.booking.until - 3000;
  assert.equal(s.start(), undefined);
  const run = s.booking.run;
  state.paid = false;
  state.now += 4000;
  assert.equal(s.sync().run, run);
  assert.equal(programme(card, lounges.bar, -1), null);
  assert.equal(programme(card, lounges.bar, 800).gesture, card.gesture);
  assert.equal(programme(card, lounges.bar, 6400).dance, card.dance);
  assert.equal(programme(card, lounges.bar, 13000).dance, card.finale);
  assert.equal(programme(card, lounges.bar, duration(lounges.bar)), null);
  state.now = run.end;
  assert.equal(s.sync(), null);
  assert.ok(s.reserve(card, 'bar'));
  s.dispose();
});

test('server role, explicit consent, guest state, time bounds and room identity constrain packets', () => {
  const bus = createBus();
  const link = bus.bind({ send: () => true });
  const room = readRoom({ id: 'one', selfId: 'b', hostId: 'a', region: 'cz', isHost: false,
    members: ['a','b','c'].map(id => ({ id, name: id })), settings: DEFAULTS });
  link.publish(room);
  const { session: s, state, ctx } = club(bus.api);
  const id = 'valid-id';
  const deliver = (type, fields, fromId = 'a', isHost = true) => link.receive({
    channel: 'clubs', fromId, isHost, roomId: room.id, payload: { type, v: 1, id, ...fields },
  });
  const invite = { club: card, venue: 'bar', until: 200_000 };
  deliver('invite', invite, 'c', false);
  deliver('invite', invite, 'a', false);
  deliver('invite', { ...invite, venue: ['bar'] });
  deliver('invite', { ...invite, until: 999_999_999 });
  deliver('invite', { ...invite, club: { ...card, mark: 21 } });
  assert.equal(s.booking, null);
  deliver('invite', invite);
  deliver('admitted');
  assert.equal(s.booking.role, 'invite');
  assert.ok(!s.accept());
  assert.equal(s.booking.role, 'pending');
  state.now = 111_000;
  assert.equal(s.sync().role, 'invite');
  assert.ok(!s.accept());
  deliver('admitted');
  assert.equal(s.booking.role, 'guest');
  assert.ok(s.start());
  ctx.player.grounded = false;
  assert.ok(s.ready());
  ctx.player.grounded = true;
  deliver('start', { time: 111_800, ids: ['b'] }, 'c', false);
  deliver('start', { time: 115_000, ids: ['b'] });
  deliver('start', { time: 111_800, ids: ['unknown'] });
  assert.ok(!s.booking.run);
  deliver('start', { time: 111_800, ids: ['b'] });
  assert.equal(s.booking.run.dancing, false);
  deliver('end', {}, 'c', false);
  assert.equal(s.booking.role, 'guest');
  link.publish({ ...room, id: 'two' });
  assert.equal(s.booking, null);
  s.dispose();
  link.dispose();
});

test('install registers a single phone entry only for an active WebGPU profile and removes it', () => {
  const ctx = world();
  let registered;
  ctx.phoneHome = { registerApp(app) { registered = app; return () => { registered = null; }; } };
  assert.equal(install({ ...ctx, graphicsApi: null }), undefined);
  assert.equal(install({ ...ctx, profileKey: () => null }), undefined);
  const plugin = install(ctx);
  assert.equal(registered.id, 'clubs');
  assert.equal(registered.badge(), false);
  plugin.step(.016);
  plugin.dispose();
  assert.equal(registered, null);
});

test('a contact cannot self-admit, repeat a receipt, or keep admission after a profile or region change', () => {
  const bus = createBus(), receipts = [];
  const link = bus.bind({ send: frame => { receipts.push(frame); return true; } });
  const room = readRoom({ id: 'one', selfId: 'owner', hostId: 'owner', region: 'cz', isHost: true,
    members: ['owner','a','b'].map(id => ({ id, name: id })), settings: DEFAULTS });
  link.publish(room);
  const { session: s, state } = club(bus.api, { paid: true });
  assert.ok(!s.reserve(card, 'gallery'));
  const reply = (fromId, type) => link.receive({ roomId: room.id, fromId, isHost: false,
    channel: 'clubs', payload: { v: 1, id: s.booking.id, type, value: true } });
  reply('b', 'join');
  assert.equal(receipts.length, 0);
  assert.ok(!s.invite('a'));
  assert.equal(receipts[0].toId, 'a');
  reply('a', 'ready');
  assert.equal(s.guests.get('a').status, 'invited');
  reply('a', 'join');
  reply('a', 'join');
  assert.equal(receipts.length, 2);
  reply('a', 'ready');
  reply('a', 'join');
  assert.equal(s.guests.get('a').status, 'ready');
  link.publish({ ...room, isHost: false });
  assert.ok(s.invite('b'));
  assert.ok(s.start());
  link.publish({ ...room, region: 'other' });
  assert.equal(s.booking, null);
  assert.ok(s.reserve(card, 'gallery'));
  link.publish(room);
  assert.ok(!s.reserve(card, 'bar'));
  state.stale = true;
  assert.ok(s.invite('a'));
  assert.equal(s.booking, null);
  s.dispose();
  link.dispose();
});

test('private rooms relay carries invitations, Free consent, synchronized poses and departure without a public socket', async t => {
  const premiumUid = 'p' + 'a'.repeat(32), freeUid = 'p' + 'b'.repeat(32);
  const premium = new Set([premiumUid]);
  const env = { PREMIUM_ACCOUNTS: { getByName: uid => ({
    status: async () => ({ uid, mode: 'test', active: premium.has(uid), plan: 'monthly', expiresAt: Date.now() + 60000 }),
  }) } };
  const relay = createRelay({ env });
  t.after(() => relay.close());
  function client(uid, name, friend) {
    const bus = createBus();
    const peer = { cit: avatar(), state: {}, speed: 0, ...BAR.at(3.9,18), y: 200 };
    let socket, inbox, seq = 0;
    const link = bus.bind({
      send: packet => { socket.receive(JSON.stringify(packet)); return true; },
      peer: () => peer,
    });
    const data = club(bus.api, { paid: premium.has(uid), now: 100_000 });
    socket = relay.connect({ readyState: 1, bufferedAmount: 0, close() {}, send(data) {
      const msg = JSON.parse(data);
      if (msg.type === 'view') { link.publish(readRoom(msg.room)); inbox = msg.inbox; }
      else if (msg.type === 'message') link.receive(msg);
    } }, { uid, name, checkSession: async () => true, contacts: () => [{ uid: friend, username: 'Kontakt' }] });
    return { ...data, peer, bus, socket, get inbox() { return inbox; },
      async action(type, extra = {}) {
        socket.receive(JSON.stringify({ type, region: 'cz', seq: ++seq, roomId: bus.api.currentRoom()?.id, ...extra }));
        await flush();
      },
    };
  }
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const owner = client(premiumUid, 'Majitel', freeUid), free = client(freeUid, 'Host', premiumUid);
  const host = owner.session, guest = free.session;
  await free.action('create', { settings: DEFAULTS });
  assert.equal(guest.room, null);
  await owner.action('create', { settings: DEFAULTS });
  await owner.action('invite', { uid: freeUid });
  await free.action('join', { key: free.inbox[0].key });
  assert.equal(host.room.isHost, true);
  assert.equal(guest.room.isHost, false);
  assert.equal(guest.room.id, host.room.id);
  const guestId = guest.room.selfId;
  assert.ok(guest.reserve(card, 'bar'));
  assert.ok(!host.reserve(card, 'bar'));
  assert.ok(host.invite('not-present'));
  assert.ok(!host.invite(guestId));
  await flush();
  assert.equal(guest.booking.role, 'invite');
  assert.deepEqual(guest.booking.club, card);
  assert.ok(!guest.accept());
  await flush();
  assert.equal(guest.booking.role, 'guest');
  assert.ok(!guest.ready());
  await flush();
  assert.equal(host.guests.get(guestId).status, 'ready');
  assert.ok(!host.start());
  await flush();
  assert.equal(guest.booking.run.time, host.booking.run.time);
  assert.equal(guest.booking.run.dancing, true);
  free.state.now = owner.state.now = guest.booking.run.time + 7070;
  let draws = 0;
  const before = owner.ctx.scene.onBeforeRender = () => { draws++; };
  const guestBefore = free.ctx.scene.onBeforeRender;
  for (const c of [free, owner]) {
    c.motion.step();
    // Private interpolation runs after premium/clubs in alphabetical order.
    c.peer.cit.parts.kneeL.rotation.x = 0;
    c.ctx.scene.onBeforeRender();
  }
  const expected = owner.ctx.player._cit.parts.kneeL.rotation.x;
  assert.equal(draws, 1);
  assert.ok(expected < 0);
  assert.equal(free.ctx.player._cit.parts.kneeL.rotation.x, expected);
  assert.equal(owner.peer.cit.parts.kneeL.rotation.x, expected);
  assert.equal(free.peer.cit.parts.kneeL.rotation.x, expected);
  free.ctx.player.speed = 2;
  free.motion.step();
  await flush();
  assert.equal(guest.booking.run.dancing, false);
  assert.equal(host.booking.run.dancing, true);
  assert.equal(host.booking.run.ids.has(guestId), false);
  owner.motion.step();
  assert.equal(owner.ctx.scene.onBeforeRender, before);
  assert.equal(free.ctx.player._cit.parts.kneeL.rotation.x, 0);
  await free.action('leave');
  assert.equal(guest.booking, null);
  free.motion.step();
  assert.equal(free.ctx.scene.onBeforeRender, guestBefore);
  assert.equal(host.guests.size, 0);
  await owner.action('leave');
  assert.equal(host.booking, null);
  assert.equal(owner.bus.api.currentRoom(), null);
  host.dispose();
  guest.dispose();
});
