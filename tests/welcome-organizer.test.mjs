import test from 'node:test';
import assert from 'node:assert/strict';
import { choices, hostSpot } from '../js/welcome/next/choices.js';
import { departure, handOff } from '../js/welcome/next/departure.js';
import { leaderboard } from '../js/race/client.js';

test('delivered save in life accepts the actual host, yields E to traffic, never repeats Kuba',()=>{
  const ctx={active:true,phase:'life',state:{kuba:{outcome:'delivered'},next:{passed:true,offered:true}},
    player:{pos:{...hostSpot},y:221},game:{},parked:[],traffic:{cars:[]}};
  let host;
  const p=choices(ctx,()=>host);
  assert.equal(p.use(),false);
  host={...hostSpot,y:221};
  assert.equal(p.use(),true);
  assert.equal(p.update(.1),'meet');
  assert.equal(ctx.state.kuba.outcome,'delivered');
  ctx.traffic.cars.push({...host,speed:1});
  assert.equal(p.use(),false);
  ctx.traffic.cars[0].speed=15;
  assert.equal(p.use(),true);
  host.z+=3;
  assert.equal(p.use(),false);
  ctx.player.pos.z+=3;
  assert.equal(p.use(),true);
  ctx.player.boarding={};
  assert.equal(p.use(),false);
});

test('Kuba keeps running after unlock and is released on completion or missing scene',async()=>{
  const ctx={active:true};
  let ticks=0, disposals=0;
  const actor={update:()=>++ticks===2,dispose:()=>disposals++};
  handOff(ctx,actor);
  const scene=departure(ctx);
  await Promise.resolve();
  assert.equal(disposals,0);
  scene.update(.1); scene.update(.1); scene.update(.1); scene.dispose();
  assert.deepEqual([ticks,disposals],[2,1]);
  handOff(ctx,actor);
  await Promise.resolve();
  assert.equal(disposals,2);
});

test('client preserves confirmed zero and totals over 20, never infers a count from legacy or failed responses',async t=>{
  let body;
  t.mock.method(globalThis,'fetch',async()=>{
    if (!body) throw new TypeError('offline');
    return Response.json(body);
  });
  for (const n of [undefined,null,-1,1.2,'0',0,29]) {
    body={top:[],best:null,finisherCount:n};
    assert.equal((await leaderboard()).finisherCount,[0,29].includes(n)?n:null);
  }
  body={top:[{}],best:null,finisherCount:0};
  assert.equal((await leaderboard()).finisherCount,null);
  body=null;
  await assert.rejects(leaderboard(),/offline/);
});
