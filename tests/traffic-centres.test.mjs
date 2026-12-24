import test from 'node:test';
import assert from 'node:assert/strict';
import { bootCity, loadAround, stubVehicles } from './flow-harness.mjs';
import { centreEntry, centreDepartures, CENTRE_BASE } from '../js/traffic-centres.js';

test('one feeder per approach, with room for both directions on ordinary streets', () => {
  const approach = (n, ow, count) => {
    const nodes = Array.from({length: count + 1}, () => ({deg: 2, inn: [], out: []}));
    return nodes.slice(0, -1).map((a,i) => {
      const b = nodes[i+1], e = {a,b,road:{n,w:8,ow},len:100};
      a.out.push(e);
      b.inn.push(e);
      return e;
    });
  };
  const flow = approach('Velké náměstí',1,4);
  const road = approach('Dlouhá',0,7);
  assert.equal(centreEntry(flow), flow[0]);
  assert.equal(centreEntry(flow.slice(1)), null);
  assert.equal(centreEntry(road), road[0]);
  assert.equal(centreEntry(approach('Malá',0,2)),null);
  assert.equal(centreEntry(approach('',0,8)),null);
  assert.equal(centreDepartures(1,.15,flow[0]),0);
  assert.equal(centreDepartures(0,1,flow[0]),0);
  assert.ok(centreDepartures(1,1,flow[0]) > centreDepartures(1,1,road[0]));
  assert.ok(centreDepartures(.07,1,road[0]) < centreDepartures(.9,1,road[0]));
  road[0].cul=true;
  assert.equal(centreEntry(road),null);
});

test('streamed Prague square has moving town cars, reproducible slots and a working off setting', async () => {
  const city = await bootCity(), x = -95263, z = -5656;
  await loadAround(city,x,z);
  const { Traffic, settlementFactor } = await import('../js/traffic.js');
  // Traffic indexes roads in place. Each simulated client owns a fresh tile.
  const roads = city.roads.filter(r => r.p?.some(([u,v]) => Math.hypot(u-x,v-z)<1200));
  const start = max => {
    let now = 30759579;
    const t = new Traffic({roads: roads.map(r=>({...r})), signals:city.signals.map(s=>({...s}))},stubVehicles());
    t.urbanAt = (x,z) => settlementFactor(city,x,z);
    t.maxCars=max;
    t.clock=()=>now;
    t.setViewer({x,z,dirX:.07,dirZ:.997,hideR:430});
    for(let i=0;i<32;i++) { now+=.05; t.update(.05,{x,z},null); }
    return t;
  };
  const visible = t => [...t.cars].filter(c=>Math.hypot(c.x-x,c.z-z)<190 && c.speed>1);
  const first = start(61), second = start(61);
  const ids = t => visible(t).map(c=>c.ai.key).sort();
  assert.ok(visible(first).length>=4);
  assert.deepEqual(ids(first),ids(second));
  const flow=visible(first).find(c=>c.ai.k>=CENTRE_BASE && c.ai.cell?._entry);
  assert.ok(flow);
  assert.equal(first._owed(flow.ai),true);
  assert.equal(first._townOwes(flow.ai.cell,CENTRE_BASE-1),false);
  assert.equal(start(0).cars.size,0);
});
