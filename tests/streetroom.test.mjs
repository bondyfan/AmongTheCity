import { test } from 'node:test';
import assert from 'node:assert/strict';
import { streetFrame, readStreet, StreetRoom } from '../js/streetroom.js';
import { roomFocus } from '../js/roomview.js';

const pos = { x: 100, z: 24 };
const walker = i => ({ ...pos, x:100+i, speed:1.2, heading:15, state:'walk',
  sch:{key:'0,1/'+i,gen:2}, rush:0 });
const traffic = {cars:[]};
const build = (n=1) => streetFrame(pos, traffic, {peds:Array.from({length:n},(_,i)=>walker(i))},null,8);
const player = (uid,joined,dx=0) => ({uid, ...pos, x:100+dx, state:{joined}});
const net = (order,...remotes) => ({uid:'self',net:{joined:order},remotes:new Map(remotes.map(r=>[r.uid,r]))});

test('street sample follows server arrival order, ignores distant players and expires', () => {
  const local = net(5,player('far',1,4000),player('later',6),player('early',3));
  const s = new StreetRoom();
  s.begin(local,pos,8);
  assert.equal(s.source,'early');
  s.receive({...build(),from:'later'},local,8);
  assert.ok(!s.frame);
  s.receive({...build(),from:'early'},local,8);
  assert.equal(s.frame.time,8);
  s.begin(local,pos,9);
  assert.equal(s.frame,null);
  local.remotes.delete('early');
  s.begin(local,pos,10);
  assert.equal(s.source,null);
  assert.equal(s.publish,true);
  local.remotes.delete('later');
  s.begin(local,pos,11);
  assert.ok(!s.publish);
});

test('shared centre is symmetric for opposite cameras and does not move a solo player', () => {
  const peer = {x:103,z:23};
  assert.deepEqual(roomFocus(pos,[peer],{}),roomFocus(peer,[pos],{}));
  assert.equal(roomFocus(pos,[],{}),pos);
});

test('bounded samples, invalid rows, stale packets and distant positions', () => {
  const f = build(220);
  assert.equal(f.rows.length,192);
  assert.ok(f.radius < 192);
  assert.ok(JSON.stringify(f).length < 14000);
  assert.equal(readStreet(f,pos,8).sets[1].size,192);
  for (const patch of [{rows:[[]]}, {rows:[f.rows[0],f.rows[0]]}, {time:3}, {x:900}, {radius:999}, {rows:[[1,'x',0,NaN,0,0,0,0]]}]) {
    assert.equal(readStreet({...f,...patch},pos,8),null);
  }
});

test('overlapping schedules require a matching generation and never duplicate held people', () => {
  const s = new StreetRoom();
  s.frame = readStreet(build(3),pos,8);
  const sys = {peds:[], _pool:new Map([['0,1/0',{gen:2}],['0,1/1',{gen:1}],['0,1/2',{gen:2,held:true}]]),
    _attach(slot) { slot.body=walker(0); this.peds.push(slot.body); return slot.body; }};
  s.reconcile(sys,1,8,pos);
  assert.equal(sys.peds.length,1);
  assert.equal(sys.peds[0].motion.x,100);
});

test('publish newly attached riders on their population tick, once per tick', () => {
  const s = new StreetRoom(), frames=[];
  s.publish=true;
  const local={net:{sendEvent:f=>frames.push(f)}};
  let time=85.28;
  const cars={cars:[],now:()=>time}, people={peds:[]};
  const bikes={enabled:true,_streetSweep:341,riders:[]};
  const send=()=>s.end(local,pos,cars,people,bikes);
  send();
  time=85.49;
  send();
  time=85.51;
  bikes._streetSweep++;
  bikes.riders.push({...pos,heading:1,s:{key:'0,1/0',gen:1},v:4,arc:1});
  send();
  assert.equal(frames.length,2);
  assert.equal(frames[1].time,85.51);
  assert.equal(frames[1].rows[0][0],2);
});
