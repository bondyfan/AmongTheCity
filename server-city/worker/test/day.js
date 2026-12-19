import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startWorker } from './helpers.js';

test('room day survives hibernation, stays isolated and expires by alarm', async () => {
  const w = await startWorker();
  const join = async (uid, room = 'voting') => {
    const c = w.client(room);
    await c.ready;
    c.send({ t: 'hello', uid, dev: uid === 'one' });
    c.day = (await c.wait(m => m.t === 'welcome')).day;
    return c;
  };
  const players = [];
  for (const id of ['one', 'two', 'three', 'four', 'five']) players.push(await join(id, 'five'));
  players[0].send({ t: 'dayPropose', serial: 0, kind: 'season', value: 'autumn' });
  const first = (await players[4].wait(m => m.result === 'pending')).day.poll;
  for (const peer of players.slice(1,4)) peer.send({ t: 'dayVote', id: first.id, yes: true });
  const partial = await players[4].wait(m => m.day?.poll?.yes.length === 4);
  assert.equal(partial.day.season, 'auto');
  assert.equal(partial.day.poll.seats.length, 5);
  await w.forget('five');
  players[4].send({ t: 'dayVote', id: first.id, yes: true });
  for (const peer of players) {
    const final = await peer.wait(m => m.result === 'accepted');
    assert.equal(final.day.season, 'autumn');
    peer.ws.close();
  }
  const a = await join('one'), b = await join('two');
  a.send({ t: 'dayPropose', serial: 0, kind: 'time', value: 620 });
  const { poll } = (await b.wait(m => m.result === 'pending')).day;
  assert.deepEqual(poll.yes, ['one']);
  await w.forget('voting');
  b.send({ t: 'dayVote', id: poll.id, yes: true });
  const day = (await a.wait(m => m.result === 'accepted')).day;
  assert.equal(day.clock.minute, 620);
  await w.forget('voting');
  const late = await join('late');
  assert.deepEqual(late.day, day);
  assert.equal((await join('other', 'independent')).day.clock, null);
  a.send({ t: 'dayPropose', serial: 1, kind: 'season', value: 'winter' });
  await late.wait(m => m.result === 'pending');
  await w.forget('voting');
  const timed = await late.wait(m => m.result === 'timeout', 38000);
  assert.equal(timed.day.season, 'auto');
  assert.deepEqual(timed.day.clock, day.clock);
});
