import test from 'node:test';
import assert from 'node:assert/strict';
import { createRelay } from '../js/premium/rooms/server/relay.js';
import { createBus } from '../js/premium/rooms/bus.js';
import { createClient } from '../js/premium/rooms/client.js';
import { motion } from '../js/premium/rooms/motion.js';
import { CAPACITY, DEFAULTS, settings, validMessage, readRoom } from '../js/premium/rooms/protocol.js';
import * as api from '../js/premium/rooms/api.js';

const uid = n => 'p' + n.toString(16).padStart(32, '0');
const create = { type: 'create', settings: DEFAULTS, region: 'cz' };
const approved = user => ({ active: true, mode: 'test', uid: user, plan: 'monthly', expiresAt: Date.now() + 600000 });
function fixture(t) {
  let seq = 0, clock = Date.now();
  const accounts = new Map(), premium = new Set([1, 4]);
  const env = { PREMIUM_ACCOUNTS: { getByName: user => ({
    status: () => premium.has(parseInt(user.slice(1), 16)) ? approved(user) : null,
  }) } };
  const relay = createRelay({ env, now: () => clock });
  t.after(() => relay.close());
  function add(n) {
    const frames = [];
    const socket = { readyState: 1, send: data => frames.push(JSON.parse(data)),
      close: code => { socket.code = code; socket.readyState = 3; } };
    const acc = { uid: uid(n), name: 'User' + n, valid: true, contacts: () => [...acc.friends.values()],
      friends: new Map(), checkSession: () => acc.valid, frames, socket,
      get view() { return frames.findLast(m => m.type === 'view'); },
      get room() { return this.view?.room; },
      async action(cmd) {
        const k = ++seq;
        await this.link.receive(JSON.stringify({ roomId: this.room?.id, ...cmd, seq: k }));
        return frames.find(m => m.type === 'reply' && m.seq === k)?.error;
      },
      invite: dest => acc.action({ type: 'invite', uid: dest.uid }),
      join: key => acc.action({ type: 'join', region: 'cz', key: key ?? acc.view.inbox[0].key }),
      message: m => acc.action({ type: 'message', payload: { v: 1 }, channel: 'jobs', toId: null, ...m }),
      count: type => frames.filter(m => m.type === type).length,
    };
    acc.link = relay.connect(socket, acc);
    if (acc.link) accounts.set(n, acc);
    return acc;
  }
  function link(a, b) {
    a.friends.set(b.uid, { uid: b.uid, username: b.name });
    b.friends.set(a.uid, { uid: a.uid, username: a.name });
  }
  async function together(a, b) {
    link(a, b);
    assert.equal(await a.invite(b), undefined);
    assert.equal(await b.join(), undefined);
    assert.equal(b.room.id, a.room.id);
  }
  return { add, relay, link, together, env, premium, tick: ms => { clock += ms; } };
}

test('no browser, no room by default. Validate immutable settings and UTF-8 message boundaries', () => {
  assert.equal(api.currentRoom(), null);
  assert.equal(api.openRooms(), false);
  assert.equal(api.sendRoomMessage('visits', {}), false);
  for (const patch of [{ hour: 24 }, { hour: 0.1 }, { police: 1 }, { traffic: null },
    { dev: true }, { weather: '__proto__' }]) assert.equal(settings({ ...DEFAULTS, ...patch }), null);
  assert.equal(validMessage('clubs', { code: 'é'.repeat(6144) }), false);
  assert.equal(validMessage('clubs', { code: 'é'.repeat(6000) }), true);
  assert.equal(validMessage('clubs', JSON.parse('{"__proto__":{}}')), false);
  assert.equal(validMessage('visits', { nested: { constructor: true } }), false);
  const x = {}; x.x = x;
  assert.equal(validMessage('jobs', x), false);
  assert.equal(validMessage('public', { type: 'settings' }), false);
});

test('server accepts only verified Premium creation. Single-use friend admission and owner-only edits', async t => {
  const f = fixture(t), owner = f.add(1), guest = f.add(2), bystander = f.add(3);
  assert.equal(await guest.action({ ...create, uid: owner.uid, isHost: true, premium: true }), 'premium');
  assert.equal(await owner.action(create), undefined);
  assert.equal(owner.room.isHost, true);
  assert.equal(f.add(1).link, null);
  assert.equal(await owner.invite(bystander), 'unavailable');
  f.link(owner, guest);
  await owner.invite(guest);
  const key = guest.view.inbox[0].key;
  assert.equal(await bystander.join(key), 'unavailable');
  assert.equal(await guest.action({ type: 'join', key, region: 'mahe' }), 'region');
  await guest.join(key);
  assert.equal(guest.room.isHost, false);
  assert.equal(guest.view.inbox.length, 0);
  assert.deepEqual(guest.view.contacts, []);
  assert.ok(!JSON.stringify(guest.frames).includes(owner.uid));
  assert.ok(!JSON.stringify(owner.room).includes(guest.uid));
  const changed = { ...DEFAULTS, weather: 'fog', hour: 23, police: false, traffic: false };
  assert.equal(await guest.action({ type: 'settings', settings: changed, isHost: true }), 'unavailable');
  assert.deepEqual(owner.room.settings, DEFAULTS);
  assert.equal(await owner.action({ type: 'settings', settings: changed }), undefined);
  assert.deepEqual(guest.room.settings, changed);
  assert.ok(Object.isFrozen(readRoom(guest.room).settings));
  assert.equal(readRoom({ ...guest.room, isHost: true }), null);
  f.tick(1100);
  await owner.action({ type: 'kick', toId: guest.room.selfId });
  assert.equal(guest.room, null);
  assert.equal(await guest.join(key), 'unavailable');
  assert.equal(owner.room.members.length, 1);
});

test('motion omits public identity, vehicle claims and interior keys before leaving the client', () => {
  const raw = { nm: 'public', lift: 'home:12', x: 8, z: 9, uid: 'public', wear: 3,
    veh: { k: 'car', kd: 'fabia', pk: 2, cid: 'public', ride: 'claim', x: 8, z: 9 } };
  const state = motion(raw, 'cz');
  assert.ok(!('nm' in state || 'uid' in state || 'lift' in state));
  assert.ok(!('pk' in state.veh || 'cid' in state.veh || 'ride' in state.veh));
  assert.deepEqual(motion(state, 'cz', 'Janek'), { ...state, nm: 'Janek' });
  assert.equal(motion(raw, 'mahe'), null);
});

test('channels, motion and private recipients never cross worlds or accept forged authority', async t => {
  const f = fixture(t), a = f.add(1), b = f.add(2), c = f.add(3), d = f.add(4);
  await a.action(create);
  await d.action(create);
  await f.together(a, b);
  await f.together(a, c);
  const forged = { channel: 'visits', fromId: a.room.selfId, isHost: true, toId: a.room.selfId };
  await b.message(forged);
  assert.deepEqual(a.frames.at(-1), { type: 'message', channel: 'visits', roomId: a.room.id,
    fromId: b.room.selfId, isHost: false, payload: { v: 1 } });
  assert.equal(c.count('message'), 0);
  for (const bad of [{ toId: d.room.selfId }, { channel: 'challenges' }, { roomId: d.room.id },
    { channel: 'members' }, { payload: { big: 'z'.repeat(13000) } }, { toId: '' }]) await b.message(bad);
  assert.equal(a.count('message'), 1);
  assert.equal(c.count('message'), 0);
  await a.message({ channel: 'challenges' });
  assert.ok(b.frames.at(-1).isHost);
  assert.equal(c.count('message'), 1);
  await b.action({ type: 'motion', state: { x: 12, z: 9, nm: 'Fake', uid: a.uid,
    settings: {}, inventory: {}, veh: { k: 'car', kd: 'fabia', x: 1, z: 2, pk: 2 } } });
  const pose = c.frames.at(-1);
  assert.equal(pose.fromId, b.room.selfId);
  assert.equal(pose.state.nm, b.name);
  assert.equal(pose.state.veh.kd, 'fabia');
  assert.ok(!('pk' in pose.state.veh) && !('inventory' in pose.state) && !('uid' in pose.state));
  await b.action({ type: 'motion', state: { x: 1, z: 3, rg: 'mahe' } });
  assert.equal(c.count('motion'), 1);
  assert.equal(d.count('motion') + d.count('message'), 0);
  assert.equal(d.room.members.length, 1);
  await b.message({ channel: 'clubs' });
  await b.message({ channel: 'clubs' });
  assert.equal(c.count('message'), 2);
});

test('revoke while joining, decline, timeout, lost friendship and session revocation', async t => {
  const f = fixture(t), a = f.add(1), b = f.add(2);
  await a.action(create);
  f.link(a, b);
  await a.invite(b);
  let unblock, ready;
  const entered = new Promise(resolve => { ready = resolve; });
  const old = f.env.PREMIUM_ACCOUNTS;
  f.env.PREMIUM_ACCOUNTS = { getByName: () => ({ status: () => new Promise(resolve => {
    unblock = resolve; ready();
  }) }) };
  const pending = b.join();
  await entered;
  await a.action({ type: 'revoke', key: b.view.inbox[0].key });
  unblock(approved(a.uid));
  assert.equal(await pending, 'unavailable');
  f.env.PREMIUM_ACCOUNTS = old;
  await a.invite(b);
  await b.action({ type: 'decline', key: b.view.inbox[0].key });
  assert.equal(a.view.waiting.length, 0);
  await a.invite(b);
  f.tick(300001);
  assert.equal(await b.join(), 'unavailable');
  for (const x of [a, b]) await x.action({ type: 'ping' });
  await f.relay.sweep();
  assert.equal(b.view.inbox.length, 0);
  await f.together(a, b);
  a.friends.clear();
  a.link.changed();
  assert.equal(b.room, null);
  await f.together(a, b);
  a.valid = false;
  f.tick(30001);
  await f.relay.sweep();
  assert.equal(b.room, null);
  assert.equal(a.socket.code, 4001);
});

test('billing failure prevents new actions without transfer or losing the active world', async t => {
  const f = fixture(t), a = f.add(1), b = f.add(2), c = f.add(3);
  await a.action(create);
  await f.together(a, b);
  f.link(a, c);
  await a.invite(c);
  f.premium.clear();
  assert.equal(await c.join(), 'premium');
  assert.equal(await a.action({ type: 'settings', settings: { ...DEFAULTS, hour: 7 } }), 'premium');
  assert.equal(a.room.isHost, false);
  assert.equal(b.room.hostId, a.room.selfId);
  assert.deepEqual(a.room.settings, DEFAULTS);
  assert.equal(b.room.isHost, false);
  await a.message({});
  assert.equal(b.count('message'), 0);
  f.tick(31000);
  f.premium.add(1);
  await f.relay.sweep();
  assert.equal(a.room.isHost, true);
  a.link.close();
  assert.equal(b.room, null);
  assert.equal(c.view.inbox.length, 0);
  assert.equal(await b.action(create), 'premium');
});

test('bounded seats, disconnection of silent hosts, malformed frames and slow clients', async t => {
  const f = fixture(t), a = f.add(1);
  await a.action(create);
  let guest;
  for (let n = 1; n < CAPACITY; n++) {
    guest = f.add(n + 10);
    f.tick(1001);
    await f.together(a, guest);
  }
  const b = f.add(31);
  f.link(a, b);
  assert.equal(await a.invite(b), 'full');
  b.link.receive('a'.repeat(16385));
  assert.equal(b.socket.code, 4008);
  const c = f.add(32);
  c.socket.bufferedAmount = 999999;
  await c.action({ type: 'ping' });
  assert.equal(c.socket.code, 4008);
  f.tick(76000);
  await guest.action({ type: 'ping' });
  await f.relay.sweep();
  assert.equal(guest.room, null);
  assert.equal(guest.view.reason, 'ended');
});

test('client isolates public sessions, applies server state only and disposes peers on account change', t => {
  const bus = createBus(), links = [], updates = [], deliveries = [], sent = [];
  let active = false, owner = uid(1);
  const ctx = { graphicsApi: 'webgpu', signal: new AbortController().signal, net: {},
    career: { isFreePlay: () => true, multiplayerKey: () => null }, hint() {},
    account: () => ({ uid: owner }), profileKey: () => owner, regionId: () => 'cz', isBusy: () => false };
  const client = createClient(ctx, {
    local: true, bus, open: () => true, changed() {}, premium: () => false,
    connect() {
      const ws = { readyState: 1, close() { ws.readyState = 3; }, send: value => sent.push(JSON.parse(value)),
        push(frame) { ws.onmessage({ data: JSON.stringify(frame) }); } };
      links.push(ws);
      return ws;
    },
    street() {
      active = true;
      return { dispose() { active = false; }, peer: id => ({ id }), sync() {}, step() {} };
    },
  });
  t.after(() => client.dispose());
  bus.api.onRoomChange(r => updates.push(r?.id ?? null));
  bus.api.onRoomMessage('clubs', m => deliveries.push(m));
  client.show();
  assert.equal(links.length, 0);
  ctx.net = null;
  client.show();
  const view = { type: 'view', room: null, uid: owner, waiting: [], inbox: [], contacts: [] };
  const [ws] = links;
  ws.push(view);
  assert.equal(client.action('create'), false);
  assert.equal(client.action('join', { key: 'ticket' }), true);
  assert.equal(bus.api.currentRoom(), null);
  ws.push({ ...view, room: { id: 'r', region: 'cz', hostId: 'a', selfId: 'b', isHost: false,
    settings: DEFAULTS, members: [{ id: 'a', name: 'Ada' }, { id: 'b', name: 'Bob' }] } });
  ws.push({ type: 'reply', seq: sent.at(-1).seq });
  client.hide();
  assert.equal(active, true);
  assert.equal(bus.api.roomPeer('a').id, 'a');
  assert.equal(bus.api.sendRoomMessage('jobs', {}, 'foreign'), false);
  assert.equal(bus.api.sendRoomMessage('jobs', { v: 1 }, 'a'), true);
  const msg = { type: 'message', channel: 'clubs', fromId: 'a', roomId: 'r', isHost: true, payload: {} };
  ws.push({ ...msg, roomId: 'old' });
  ws.push({ ...msg, fromId: 'c' });
  ws.push(msg);
  assert.equal(deliveries.length, 1);
  owner = uid(3);
  client.accountChanged();
  assert.equal(active, false);
  assert.equal(ws.readyState, 3);
  ws.push(msg);
  assert.equal(deliveries.length, 1);
  assert.deepEqual(updates, ['r', null]);
  assert.equal(bus.api.currentRoom(), null);
});

test('existing crew can finish after expiry but a new party, job or challenge cannot start', async t => {
  const f = fixture(t), a = f.add(1), b = f.add(2);
  await a.action(create);
  await f.together(a, b);
  const target = b.room.selfId;
  const job = { v: 1, type: 'state', id: 'existing', pass: 'existing', leg: 0 };
  await a.message({ toId: target, payload: job });
  f.premium.clear();
  await a.action({ type: 'settings', settings: DEFAULTS });
  assert.equal(a.room.isHost, false);
  await a.message({ toId: target, payload: { ...job, leg: 1 } });
  await a.message({ toId: target, payload: { ...job, leg: 2 } });
  await a.message({ toId: target, payload: { ...job, id: 'new' } });
  await a.message({ toId: target, payload: job });
  await a.message({ toId: target, payload: { type: 'invite' }, channel: 'visits' });
  await a.message({ channel: 'challenges' });
  await a.message({ toId: target, payload: { type: 'pulse' }, channel: 'visits' });
  assert.deepEqual(b.frames.filter(m => m.type === 'message').map(m => m.payload.leg ?? m.payload.type),
    [0, 1, 2, 'pulse']);
});

test('host messages reuse the verified window but never authorize settings from a cached check', async t => {
  const f = fixture(t), a = f.add(1), b = f.add(2);
  await a.action(create);
  await f.together(a, b);
  let queries = 0;
  f.env.PREMIUM_ACCOUNTS = { getByName: () => ({ status: () => { queries++; throw Error('offline'); } }) };
  for (let i = 0; i < 8; i++) await a.message({ channel: 'clubs' });
  assert.equal(queries, 0);
  assert.equal(b.count('message'), 8);
  assert.equal(await a.action({ type: 'settings', settings: DEFAULTS }), 'premium');
  assert.equal(queries, 1);
  assert.equal(a.room.isHost, false);
});
