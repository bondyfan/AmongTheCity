import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Hub } from '../server-city/hub.js';

function setup(n) {
  let now = 100000;
  const hub = new Hub({ now: () => now });
  const day = hub.mainRoom().day.state;
  function join(i) {
    const c = { readyState: 1, frames: [], send(s) { this.frames.push(JSON.parse(s)); }, close() {} };
    hub.open(c, 'loopback');
    c.write = frame => {
      const wire = JSON.stringify(frame);
      hub.message(c, wire, wire.length);
    };
    c.write({ t: 'hello', uid: 'user'+i, dev: i === 0 || i === 2 });
    c.propose = (kind = 'season', value = 'spring', serial = day.serial) =>
      c.write({ t: 'dayPropose', serial, kind, value });
    c.vote = (yes = true, id = day.poll?.id) => c.write({ t: 'dayVote', id, yes, uid: 'user1' });
    return c;
  }
  return { hub, day, join, clients: Array.from({length:n}, (_,i) => join(i)), advance: ms => now += ms };
}

test('one player can apply a valid proposal, later join sees both settings', () => {
  const { day, clients:[a], join } = setup(1);
  a.propose('time', -1);
  a.propose('time', 1440);
  a.propose('time', 23.5);
  a.propose('season', 'snow');
  a.write({ t:'meta', patch:{season:'winter'} });
  assert.equal(day.serial, 0);
  a.propose('time', 0);
  a.propose('season', 'winter');
  assert.deepEqual(day.clock, { minute:0, at:100000 });
  assert.equal(day.season, 'winter');
  assert.equal(day.poll, null);
  const b = join(1);
  assert.deepEqual(b.frames[0].day, day);
  b.propose();
  assert.equal(day.poll, null);
});

test('two players require the non-Dev vote, rejection preserves previous approval', () => {
  const { day, clients:[a,b], advance } = setup(2);
  a.propose('time', 937);
  assert.equal(day.clock, null);
  advance(4000);
  b.vote();
  assert.deepEqual(day.clock, { minute:937, at:104000 });
  a.propose('time', 0);
  b.vote(false);
  assert.equal(day.clock.minute, 937);
  assert.equal(a.frames.at(-1).result, 'rejected');
});

test('only 5/5 commits, competing proposals and duplicate or stale votes cannot count', () => {
  const { day, clients:[a,b,c,d,e] } = setup(5);
  a.propose();
  const id = day.poll.id;
  c.propose('time', 17);
  b.vote(); b.vote(); a.vote(); c.vote(); d.vote();
  e.vote(true, 'other');
  e.vote('true');
  assert.equal(day.season, 'auto');
  assert.equal(day.poll.yes.length, 4);
  e.vote();
  assert.equal(day.season, 'spring');
  assert.equal(day.clock, null);
  a.propose('time', 5, 0);
  assert.equal(day.poll, null);
  a.propose('season', 'summer');
  b.vote(true, id);
  assert.deepEqual(day.poll.yes, ['user0']);
});

test('deadline is exclusive even when the alarm has not fired', () => {
  const { hub, day, clients:[a,b], advance } = setup(2);
  a.propose();
  assert.equal(hub.deadline(), 130000);
  advance(30000);
  b.vote();
  assert.equal(day.season, 'auto');
  assert.equal(b.frames.at(-1).result, 'timeout');
  a.propose();
  hub.expire(advance(30001));
  assert.equal(day.poll, null);
  assert.equal(day.season, 'auto');
});

test('join, disconnect and replacement all cancel, old sockets cannot vote', () => {
  const { hub, day, clients:[a,b], join } = setup(2);
  a.propose();
  const c = join(2);
  assert.equal(day.poll, null);
  a.propose();
  b.vote();
  hub.closed(c);
  assert.equal(day.poll, null);
  assert.equal(day.season, 'auto');
  a.propose();
  const id = day.poll.id;
  const next = join(1);
  assert.equal(day.poll, null);
  a.propose();
  b.vote();
  next.vote(true,id);
  hub.closed(b);
  assert.equal(day.season, 'auto');
  next.vote();
  assert.equal(day.season, 'spring');
});
