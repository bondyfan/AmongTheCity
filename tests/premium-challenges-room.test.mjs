import test from 'node:test';
import assert from 'node:assert/strict';
import { localRooms } from './premium-rooms-fixture.mjs';
import { verifiedAccountUid } from '../js/premium/billing/auth.js';
import { DEFAULTS } from '../js/premium/rooms/protocol.js';
import { createBus } from '../js/premium/rooms/bus.js';
import { DEFAULT_RULES } from '../js/premium/routes/model.js';
import { invites } from '../js/premium/challenges/inbox.js';
import { challengeClient } from '../js/premium/challenges/client.js';
import { createChallengeServer } from '../js/premium/challenges/server.js';

test('private challenge through two room sockets, guest cannot create a route', { timeout: 20000 }, async t => {
  const { host, guest, client, origin, env } = await localRooms(t);
  const handle = createChallengeServer({ env, authenticate: request => verifiedAccountUid(request, env) });
  const forPlayer = user => challengeClient(null, (path, init) => handle(new Request(origin + path, {
    ...init, headers: { ...init.headers, origin, cookie: '__Secure-atc=' + user.secret },
  })));
  const owner = client(host), friend = client(guest);
  await owner.take(m => m.type === 'view');
  await friend.take(m => m.type === 'view');
  owner.send({ type: 'create', settings: DEFAULTS, region: 'cz' });
  const { room } = await owner.take(m => m.room?.isHost);
  owner.send({ type: 'invite', roomId: room.id, uid: guest.uid });
  const { inbox } = await friend.take(m => m.inbox?.length);
  friend.send({ type: 'join', region: 'cz', key: inbox[0].key });
  const joined = await friend.take(m => m.room?.id === room.id);
  const guests = createBus(), hosts = createBus();
  const link = guests.bind({ send: () => false });
  const publisher = hosts.bind({ send(body) { owner.send(body); return true; } });
  publisher.publish((await owner.take(m => m.room?.members.length === 2)).room);
  link.publish(joined.room);
  const browser = Object.assign(new EventTarget(), { location: { origin, pathname: '/', hash: '' } });
  const pending = invites(guests.api, browser, () => {});
  t.after(() => { pending.dispose(); publisher.dispose(); link.dispose(); });
  const route = { v: 1, name: 'Podél Labe', id: 'labe', region: 'cz',
    points: [{ x: 0, z: 0 }, { x: 60, z: 0 }], rules: DEFAULT_RULES };
  const id = await forPlayer(host).create(host.uid, route, null);
  const free = forPlayer(guest);
  await assert.rejects(free.create(guest.uid, route, null), /oprávnění/);
  assert.ok(hosts.api.sendRoomMessage('challenges', { v: 1, id }));
  const frame = await friend.take(m => m.type === 'message' && m.channel === 'challenges');
  assert.equal(frame.isHost, true);
  link.receive(frame);
  assert.deepEqual(pending.entries(), [{ id, roomId: room.id, fromId: room.hostId }]);
  assert.deepEqual((await free.read(pending.entries()[0].id)).route, route);
  link.publish(null);
  assert.equal(pending.entries().length, 0);
});
