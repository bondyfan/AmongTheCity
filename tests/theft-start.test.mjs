import test from 'node:test';
import assert from 'node:assert/strict';
import { createMechanism, press, release, tick, interrupt, inZone } from '../js/theft/start/mechanism.js';
import { shortest, trace, rotate, turn } from '../js/theft/start/tiles.js';
import * as api from '../js/theft/start/index.js';

const make = (tier, seed = 0, skill = .2) => createMechanism({
  tier, seed, skill, tool: tier < 3 ? 'hands' : tier === 3 ? 'starter' : 'decoder'
});
const move = (s, n) => { for(let i=0;i<n;i++) tick(s,.01); };

test('only the agreed entry point is public', () => {
  assert.deepEqual(Object.keys(api), ['openStartGame']);
});

test('same seed reproduces the device, tuning and puzzle', () => {
  for (let tier = 1; tier <= 5; tier++) {
    for (const seed of [0, 1, 123456, 0xffffffff]) {
      assert.equal(JSON.stringify(make(tier,seed)), JSON.stringify(make(tier,seed)));
      assert.notEqual(JSON.stringify(make(tier,seed)), JSON.stringify(make(tier,seed ^ 0x7fffffff)));
    }
    const novice = make(tier, 137, 0), expert = make(tier,137,1);
    assert.ok(tier < 4 ? novice.radius < expert.radius : novice.board.left < expert.board.left);
  }
});

test('mechanical strokes require release, tapping or holding cannot advance', () => {
  for (const tier of [1,2]) {
    const s = make(tier);
    for (let i=0;i<30;i++) {
      press(s,s.pad);
      move(s,8);
      assert.equal(release(s),undefined);
      assert.equal(s.value,s.rest);
    }
    press(s,s.pad);
    move(s,30);
    interrupt(s);
    assert.equal(s.value,s.rest);
    assert.equal(s.held,null);
    press(s,s.pad);
    let faults = 0;
    for (let i=0;i<600;i++) {
      const evt = tick(s,.01);
      if (evt?.severity > 0) faults++;
    }
    assert.equal(faults,1);
    assert.equal(s.round,0);
    press(s,s.pad);
    move(s,16);
    const evt = release(s);
    assert.ok(evt.severity > 0 && evt.severity <= 1);
    assert.equal(s.phase,'error');
  }
});

test('the first cue is reachable at 20 fps and each tier has distinct travel times', () => {
  for (const tier of [1,2,3]) {
    const durations = [];
    for (let seed=0;seed<128;seed++) {
      const s = make(tier,seed*39887,seed%2);
      let steps = 0;
      for(let i=0;i<s.total;i++) {
        assert.equal(s.round,i);
        assert.equal(s.phase,'ready');
        if (tier < 3) press(s,s.pad);
        let fresh = 0;
        while (!inZone(s) && ++fresh < 150) {
          const evt = tick(s,.05);
          assert.equal(evt?.severity,undefined);
        }
        assert.ok(fresh > 1 && fresh < 150);
        steps += fresh;
        const evt = tier === 3 ? press(s,s.pad) : release(s);
        assert.equal(evt.sound,i === s.total-1 ? 'success' : 'hit');
        assert.equal(press(s,1-s.pad), undefined);
        if (i < s.total-1) move(s,33);
      }
      assert.equal(tick(s,.51).finished,true);
      durations.push(steps);
    }
    assert.ok(Math.max(...durations) > Math.min(...durations));
  }
});

test('pulse needs the right symbol and timing, with a cooldown after a mistake', () => {
  const s = make(3);
  move(s,5);
  assert.ok(press(s,s.pad).severity > 0);
  for (let i=0;i<30;i++) assert.equal(press(s,s.pad),undefined);
  move(s,80);
  while (!inZone(s)) tick(s,.01);
  assert.ok(press(s,1-s.pad).severity > 0);
  assert.equal(s.round,0);
});

test('two-ended tiles turn clockwise, stop at side boundaries and require a jewel when present', () => {
  assert.equal(rotate(3),6);
  assert.equal(rotate(12),9);
  const b = {cells:[10,10,10,10,10,10],cols:3,entry:0,exit:2,jewel:null};
  assert.ok(trace(b).connected);
  b.jewel = 3;
  assert.ok(trace(b).bypass);
  assert.equal(shortest(b),Infinity);
  b.exit = 5;
  assert.equal(trace(b).connected,false);
  b.cells[0] = 9;
  assert.deepEqual(trace(b).path,[0]);
});

test('all generated boards are nontrivial, fit their budgets, and can be won by ordinary clockwise turns', () => {
  for (const tier of [4,5]) {
    let low = 100, high = 0;
    for (let seed = 0; seed < 1000; seed++) {
      const s = make(tier, seed * 10007, 0);
      for (let i=0;i<s.total;i++) {
        const board = s.board;
        const cost = shortest(board);
        low = Math.min(low,cost);
        high = Math.max(high,cost);
        assert.ok(cost <= board.left && cost <= (tier === 5 ? 12 : 9) && cost >= (tier === 5 ? 7 : 5), JSON.stringify({tier,seed,i,cost,board}));
        assert.equal(board.connected,false);
        // Follow a least-cost path without knowing the generated route.
        for (let n=cost; n>0; n--) {
          const index = board.cells.findIndex((mask,j) => {
            const copy = {...board, cells:board.cells.slice()};
            turn(copy,j);
            return shortest(copy) < n;
          });
          assert.notEqual(index,-1);
          assert.equal(press(s,index)?.severity,undefined);
        }
        assert.equal(board.connected,true);
        assert.ok(board.jewel == null || board.path.includes(board.jewel));
        if (i < s.total-1) move(s,33);
      }
      assert.equal(tick(s,.51).finished,true);
    }
    console.log('tier',tier,'minimum turns',low,'to',high);
  }
});

test('wasting turns resets this board only and costs one mistake', () => {
  const s = make(5);
  const snapshot = JSON.stringify(s.board);
  const moves = s.board.left;
  for (let n=0;n<moves-1;n++) assert.equal(press(s,0).severity,undefined);
  assert.ok(press(s,0).severity > 0);
  assert.equal(press(s,0),undefined);
  move(s,73);
  assert.equal(JSON.stringify(s.board),snapshot);
});
