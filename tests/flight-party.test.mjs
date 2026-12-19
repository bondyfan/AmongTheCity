import test from 'node:test';
import assert from 'node:assert/strict';
import { flightParty } from '../js/flight-party.js';
import { LGG, hallSolids, inHall } from '../js/airport-halls.js';
import { EBLG, LGG_ENTRANCE } from '../js/flight-lgg.js';
import { flightSequence } from '../js/flight-sequence.js';
import { destinationOf } from '../js/flight-airports.js';
import { REGIONS } from '../js/regions.js';
import { ROUTES, PORTS, routesFrom } from '../js/flight-trip.js';
import { lggLights } from '../js/airport-lights-plan.js';
import { securityPlan } from '../js/flight-screening.js';

test('each direction resolves to its own landing, stand, gate and connecting flight',()=>{
  for (const r of Object.values(ROUTES)) {
    const {airport,placeholder}=destinationOf(r,REGIONS.mahe.airport);
    assert.ok(!placeholder);
    assert.equal(airport.iata,r.to);
    assert.ok(routesFrom(PORTS[airport.iata].home).some(t=>t.to===r.from));
    const seq=flightSequence(airport,()=>180);
    seq.arrive(airport);
    for(let i=0;i<30*780 && seq.phase!=='parked';i++) seq.update(1/30);
    assert.equal(seq.phase,'parked',r.dir);
    assert.ok(Math.hypot(seq.m.x-airport.stand.x,seq.m.z-airport.stand.z)<0.1);
  }
  const seq=flightSequence(EBLG,()=>180);
  seq.begin();
  for(let i=0;i<30*500 && seq.phase!=='climb';i++) seq.update(1/30);
  assert.equal(seq.phase,'climb');
});

test('EBLG has a walkable hall at its own coordinates and two illuminated strips',()=>{
  assert.equal(inHall(LGG,LGG_ENTRANCE.x,LGG_ENTRANCE.z),false);
  assert.ok(inHall(LGG,EBLG.desk.x,EBLG.desk.z));
  const lane=securityPlan('EBLG');
  const p=lane.point(lane.lanes[0].u,lane.lanes[0].arch);
  assert.ok(inHall(LGG,p.x,p.z));
  assert.equal(lane.floor,LGG.floor);
  assert.ok(hallSolids(LGG,[]).length>20);
  assert.ok(lggLights([]).lights.length>200);
});

function twoPlayers(saved) {
  const net = ['a','b'].map(uid=>({uid,remotes:new Map()}));
  const pair=net.map((n,i)=>flightParty(n,'pedLgg',saved?80000:10000,saved?.[i]));
  function frame(t,ra,rb) {
    for(let i=0;i<2;i++) net[i].remotes.set(net[1-i].uid,{state:{fly:structuredClone(pair[1-i].state)}});
    pair[0].update(t,ra); pair[1].update(t,rb);
  }
  return {pair,frame,net};
}
test('distinct seats, wait for both, shared takeoff and skip, staggered region load',()=>{
  const {pair,frame}=twoPlayers();
  const [a,b]=pair;
  frame(11000,true,false);
  frame(12000,true,false);
  assert.notEqual(a.seat,b.seat);
  assert.equal(a.start,undefined);
  frame(12300,true,true);
  frame(12400,true,true);
  frame(12500,true,true);
  frame(12600,true,true);
  assert.ok(a.start>12600);
  assert.equal(b.start,a.start);
  assert.ok(a.includes('b',b.state));
  a.vote();
  frame(17000,false,false);
  frame(20500,false,false);
  assert.ok(!a.skipped(20500) && !b.skipped(20500));
  b.vote();
  frame(21000,false,false);
  frame(21100,false,false);
  assert.ok(a.skipped(22500) && b.skipped(22500));
  assert.equal(a.skipped(22600),false);
  const arrival=twoPlayers(pair.map(p=>p.carry()));
  arrival.frame(82000,true,false);
  arrival.frame(85000,true,false);
  assert.equal(arrival.pair[0].start,undefined);
  arrival.frame(85600,true,true);
  arrival.frame(85700,true,true);
  arrival.frame(85800,true,true);
  assert.deepEqual(arrival.pair.map(p=>p.seat),pair.map(p=>p.seat));
  assert.ok(arrival.pair[0].start>85800);
  assert.equal(arrival.pair[0].start,arrival.pair[1].start);
  assert.ok(!arrival.pair[0].skipped(91000));
});
test('independent routes and disconnected companions do not block a departure',()=>{
  const {pair:[a,b],frame,net}=twoPlayers();
  frame(11000,false,true);
  assert.equal(b.start,undefined);
  net[1].remotes.delete('a');
  net[1].remotes.set('c',{state:{fly:{...a.state,dir:'pedPrg'}}});
  b.update(12000,true);
  assert.ok(b.start>12000);
  assert.equal(b.count,1);
});

test('after departure a new ticket cannot board the previous group or vote on its behalf',()=>{
  const {pair:[a,b],frame,net}=twoPlayers();
  for(let i=0;i<6;i++)frame(11000+i*200,true,true);
  const cnet={uid:'c',remotes:new Map([['a',{state:{fly:a.state}}],['b',{state:{fly:b.state}}]])};
  const c=flightParty(cnet,'pedLgg',16000);
  assert.equal(c.count,1);
  assert.ok(!c.includes('a',a.state));
  net[0].remotes.set('c',{state:{fly:c.state}});
  c.vote();
  a.vote();
  frame(17000,false,false);
  frame(19000,false,false);
  assert.equal(a.skipped(20000),false);
  net[0].remotes.delete('b');
  a.update(21000,false);
  assert.ok(a.skipped(22500));
});

test('the approach waits for a passenger walking in the aisle',()=>{
  const {pair:[a,b],frame,net}=twoPlayers();
  for(let i=0;i<6;i++)frame(11000+i*200,true,true);
  const cruise=(t,belt)=>{
    net[1].remotes.set('a',{state:{fly:structuredClone(a.state)}});
    net[0].remotes.set('b',{state:{fly:structuredClone(b.state)}});
    a.update(t,false,true);
    b.update(t,false,belt);
  };
  cruise(30000,false);
  cruise(31500,false);
  assert.equal(a.state.descentAt,undefined);
  cruise(32000,true);
  cruise(32100,true);
  cruise(32200,true);
  assert.ok(a.state.descentAt>32200);
  assert.equal(a.state.descentAt,b.state.descentAt);
});
