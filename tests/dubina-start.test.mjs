import test from 'node:test';
import assert from 'node:assert/strict';
import { INTRO_MS, startTiming } from '../js/race/start-timing.js';

test('Dubina: one cue on each absolute second, GO on the first frame at or after 3s',()=>{
  for (const hz of [15,30,59,60,90,144]) {
    const clock=startTiming();
    clock.reset(true);
    const calls=[];
    for (let n=0;n<hz*7;n++) {
      const now=150+n*1000/hz;
      const frame=clock.frame(now,true,false);
      if (frame.changed) calls.push([frame.beat,now]);
      if (frame.beat===0) break;
    }
    assert.deepEqual(calls.map(c=>c[0]),[3,2,1,0]);
    const start=calls[0][1];
    assert.ok(start>=150+INTRO_MS-.001 && start<=150+INTRO_MS+1000/hz+.001);
    calls.forEach(([,at],i)=>{
      const error=at-start-1000*i;
      assert.ok(error>=-.001 && error<=1000/hz+.001);
    });
  }
});

test('Dubina: the ticket can arrive after the film, retries skip the film',()=>{
  const clock=startTiming();
  clock.reset(true);
  for (let n=0;n<=90;n++) assert.equal(clock.frame(n*100,false,false).beat,null);
  assert.equal(clock.frame(9200,true,false).beat,3);
  assert.equal(clock.frame(10200,true,false).beat,2);
  clock.reset(false);
  assert.equal(clock.frame(10230,false,false).intro,0);
  assert.equal(clock.frame(10250,true,false).beat,3);
  assert.equal(clock.frame(10251,true,false).changed,false);
});

test('Dubina: panel, hidden tab and a long stall cannot skip the final chase second',()=>{
  const clock=startTiming();
  clock.reset(false);
  for (const [t,n] of [[0,3],[1000,2],[2000,1]]) assert.equal(clock.frame(t,true,false).beat,n);
  assert.equal(clock.frame(2990,true,true),null);
  for (const [t,n] of [[7000,3],[11600,2],[16000,1],[16999,1],[17000,0]]) {
    assert.equal(clock.frame(t,true,false).beat,n);
  }
});
