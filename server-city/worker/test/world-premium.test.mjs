import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Hub, CLOSE } from '../../hub.js';
import { client } from './helpers.js';
import { fixture } from './feedback-fixture.mjs';

test('only the subscribed account can enter relaxed, including on ticket redemption', async t => {
  const local = await fixture(t);
  const paid = await local.login('member'), free = await local.login('reader');
  for (const [user, name] of [[paid, 'Lukáš'], [free, 'Eva']]) {
    const res = await local.send(user, {name,look:'1-m01-m01'}, 'character');
    assert.equal(res.status, 200);
  }
  const ticket = async (user, world, expected = 200) => {
    const res = await local.send(user, {world,version:1,adminEnabled:true,premium:true}, 'join');
    assert.equal(res.status, expected);
    const data = await res.json();
    if (expected === 403) assert.deepEqual(data, {error:'premium_required'});
    else assert.equal(data.uid, user.uid);
    return data.ticket;
  };
  const connect = async (world, key) => {
    const c = client(local.base.replace('http:', 'ws:') + '/ws?world=' + world, {protocols:['atc-v2',key]});
    t.after(() => c.ws.terminate());
    await c.ready;
    return c;
  };
  await local.restart(paid.uid);
  await ticket(free, 'relaxed', 403);
  const guest = await connect('realistic', await ticket(free, 'realistic'));
  await guest.hello(free.uid);
  assert.equal((await guest.wait(m => m.t === 'welcome')).world, 'realistic');
  const member = await connect('relaxed', await ticket(paid, 'relaxed'));
  await member.hello(paid.uid);
  const welcome = await member.wait(m => m.t === 'welcome');
  assert.equal(welcome.world, 'relaxed');
  assert.ok(!JSON.stringify(welcome).includes('accessUntil'));
  guest.ws.close();
  member.ws.close();
  const stale = await ticket(paid, 'relaxed');
  await local.restart();
  const refused = await connect('relaxed', stale);
  assert.equal(refused.open, false);
  assert.match(refused.error, /401/);
  await ticket(paid, 'relaxed', 403);
  await ticket(paid, 'realistic');
});

test('the verified end of a paid period closes the socket even without traffic', () => {
  for (const incoming of [false,true]) {
    let now = 1000, closed;
    const hub = new Hub({now:() => now});
    const conn = {player:{world:'relaxed',accessUntil:1500},send(){},close(code){ closed=code; }};
    hub.open(conn, 'local');
    assert.equal(hub.deadline(), 1500);
    assert.equal(hub.expire(1499), 0);
    now = 1500;
    if (incoming) hub.message(conn,'{}',2);
    else assert.equal(hub.expire(now),1);
    assert.equal(closed, CLOSE.PREMIUM);
  }
});
