import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { HALL, atDesk, hallCollide, hallFloor, hallSolid, inLobby } from '../js/anti-strike/hall-site.js';
import { Tickets } from '../js/anti-strike/hall-tickets.js';
import { Terrain } from '../js/terrain.js';
import { heightsFromBytes } from '../js/mapgrid.js';
import { decodeMap } from '../js/mapcodec.js';
import { setPlayRules } from '../js/playrules.js';
import * as wallet from '../js/wallet.js';

const {x,z,y}=HALL;
const local=(u=0,v=139)=>({x:x+u,y,z:z+v});
const feet={interior:true,yLo:y+.2};
const tile=path=>gunzipSync(readFileSync(new URL('../public/data/regions/cz/'+path,import.meta.url)));
test('Písková Lhota, clear apron on actual Polabská, terrain meets the ramp within a step',()=>{
  const map=decodeMap(tile('tiles/-11_-3.atc'));
  const road=map.roads.find(r=>r.n==='Polabská' && r.p.some(([u,v])=>Math.hypot(u-x,v-z-198)<22));
  assert.ok(road?.d);
  const terrain=new Terrain();
  terrain.grids.set('-11,-3',heightsFromBytes(tile('terrain/-11_-3.atg'),241));
  for (let u=-12;u<=12;u+=2) for (let v=130;v<=161;v++) {
    const top=hallFloor(x+u,z+v,Infinity);
    const floor=hallFloor(x+u,z+v,y+.3);
    const ground=terrain.heightAt(x+u,z+v);
    assert.ok(top>=floor);
    assert.ok(Math.abs(ground-floor)<.28);
    assert.ok(ground<floor);
  }
  for (const n of ['buildings','green','roads','rails','water','waterways','barriers','power']) {
    for (const o of map[n]) for (const [u,v] of o.o??o.p) {
      assert.ok(Math.abs(u-x)>160 || v<z-130 || v>z+146,n+' in hall');
    }
  }
});

test('street access, sliding doors, ticket machines, inner gate and ceiling agree with the floor',()=>{
  assert.equal(inLobby(HALL.door,y),false);
  assert.ok(atDesk(local()));
  assert.ok(!atDesk(local(0,128)));
  assert.ok(!atDesk(local(0,145)));
  assert.equal(hallFloor(x,z+139,y+20),y+8);
  assert.equal(hallFloor(x,z,y+55),y+50);
  assert.equal(hallFloor(x,z+139,y+.2),y);
  assert.equal(hallFloor(0,0,Infinity),undefined);
  assert.equal(hallSolid(x,y+1,z+146),true);
  assert.equal(hallSolid(x,y+1,z+146,1),false);
  const person=local(0,146.1);
  assert.equal(hallCollide(person,.38,feet),true);
  assert.ok(person.z>=z+146.37);
  for (let v=151;v>131;v-=.11) assert.ok(!hallCollide(local(0,v),.38,feet,1));
  assert.ok(hallCollide(local(4,136.02),.38,feet,1));
  assert.ok(hallCollide(local(13.6,139),.38,feet,1));
  assert.ok(hallCollide(local(0,130.3),.38,feet,1));
  assert.ok(hallCollide(local(0,146.2),.55,{y},1));
  assert.ok(!hallCollide(local(),.55,{y:y+12},1));
  assert.ok(!hallCollide(local(0,0),.55,{y:y+51},1));
});

function room(ids=['rob','eva'],delay=80) {
  let time=100000,serial=0;
  const wire=[], people=new Map();
  function sender(id,to,ev) {
    wire.push({at:time+delay,to,ev:{...structuredClone(ev),from:id}});
  }
  for (const uid of ids) {
    const state=local(), dreams=[], sessions=[], notices=[];
    const net={uid,online:true,remotes:new Map(),net:{joined:180+people.size,sendEvent:(ev,to)=>sender(uid,to,ev)}};
    state.joined=net.net.joined;
    const bank={cash:990,costs:[],canPay(price){ return this.cash>=price; },
      pay(price){ this.costs.push(price); this.cash-=price; return true; },earn(price){ this.cash+=price; }};
    const player={pos:state,y};
    const tickets=new Tickets({net,player,bank,clock:()=>time,localClock:()=>time-98000,token:()=>('ticket-'+(++serial)),
      onDream:()=>dreams.push(time),onEnter:s=>{sessions.push(s);return true;},onCancel:m=>notices.push(m)});
    people.set(uid,{tickets,state,dreams,sessions,notices,net,bank});
  }
  for (const [uid,a] of people) for (const [from,b] of people) {
    if (uid!==from) a.net.remotes.set(from,{state:b.state,lastSeen:time-98000});
  }
  const step=(ms=40)=>{
    for (let i=0;i<ms;i+=40) {
      time+=40;
      for (const a of people.values()) for (const r of a.net.remotes.values()) r.lastSeen=time-98000;
      while (wire.length && wire[0].at<=time) {
        const {to,ev}=wire.shift();
        people.get(to).tickets.receive(ev);
      }
      for (const a of people.values()) a.tickets.update();
    }
  };
  return {all:[...people.values()],step,wire};
}
test('solo, two tabs of the same identity, stale or absent avatar, vehicle, other region and no funds never charge',()=>{
  for (const ids of [['a'],['a:t1','a:t2']]) {
    const {all:[a]}=room(ids);
    assert.ok(!a.tickets.buy());
    assert.equal(a.bank.cash,990);
  }
  const {all:[a,b]}=room();
  for (const bad of [{rg:'mahe'},{y:y+4},{z:z+150},{veh:{}},{down:true},{aid:true}]) {
    const old={...b.state};
    Object.assign(b.state,bad);
    assert.ok(!a.tickets.buy());
    for (const key of Object.keys(bad)) delete b.state[key];
    Object.assign(b.state,old);
  }
  const r=a.net.remotes.get('eva');
  r.lastSeen-=9000;
  assert.ok(!a.tickets.buy());
  r.lastSeen+=9000;
  a.bank.cash=100;
  assert.ok(!a.tickets.buy());
  assert.deepEqual(a.bank.costs,[]);
});

test('both players must personally pay, take a replica and agree on mode',()=>{
  const {all:[a,b],step}=room();
  assert.ok(a.tickets.buy());
  assert.ok(!a.tickets.buy());
  assert.ok(a.tickets.ready());
  step(7000);
  assert.ok(!a.sessions.length);
  assert.ok(b.tickets.choose('elimination'));
  assert.ok(b.tickets.buy());
  assert.ok(b.tickets.ready());
  step(7000);
  assert.ok(!a.sessions.length && !b.sessions.length);
  b.tickets.cancel();
  assert.equal(b.bank.cash,990);
  assert.ok(b.tickets.choose('bomb'));
  assert.ok(b.tickets.buy());
  step(7000);
  assert.ok(!a.sessions.length && !b.sessions.length);
  assert.ok(b.tickets.ready());
  step(9000);
  assert.deepEqual(a.sessions,b.sessions);
  assert.equal(a.sessions.length,1);
  assert.deepEqual(a.sessions[0].players,['eva','rob']);
  assert.equal(a.sessions[0].mode,'bomb');
  assert.equal(a.dreams.length,1);
  a.tickets.cancel();
  assert.equal(a.bank.cash,740);
  assert.equal(b.bank.cash,740);
});

test('a late cancellation or disconnect before admission releases every ticket exactly once',()=>{
  for (const reason of ['close','disconnect','leave','switch']) {
    const {all,step}=room();
    for (const {tickets} of all) { tickets.buy(); tickets.ready(); }
    step(4000);
    const [a,b]=all;
    assert.equal(b.dreams.length,1);
    if (reason==='close') b.tickets.cancel();
    if (reason==='disconnect') { a.net.remotes.clear(); b.net.online=false; }
    if (reason==='leave') b.state.z=z+150;
    if (reason==='switch') { a.state.joined++; b.state.joined++; a.net.net.joined++; b.net.net.joined++; }
    step(6000);
    for (const p of all) {
      assert.deepEqual(p.sessions,[]);
      p.tickets.cancel();
      assert.equal(p.bank.cash,990);
    }
  }
});

test('all eight consenting players get one common match under delayed delivery',()=>{
  const {all,step}=room(['u8','a','c','f','ui','v','w','z'],310);
  for (const {tickets} of all) { tickets.choose('elimination'); tickets.buy(); tickets.ready(); }
  step(12000);
  for (const p of all) {
    assert.equal(p.sessions.length,1);
    assert.deepEqual(p.sessions[0],all[0].sessions[0]);
    assert.equal(p.sessions[0].players.length,8);
    assert.equal(p.sessions[0].mode,'elimination');
    assert.deepEqual(p.bank.costs,[250]);
  }
});

test('a peer cannot create an admission out of an unconfirmed ticket or inject a new wallet price',()=>{
  const {all:[a,b],step}=room();
  a.tickets.buy();
  const ev={type:'anti-hall',from:'eva',at:100000,joined:b.state.joined,ticket:'ticket-evil',
    mode:'bomb',players:['eva','rob'],seats:['ticket-evil',a.tickets.ticket],id:'match-001',ready:true,price:0,start:100000};
  for (const kind of ['ticket','gather','ack','launch']) a.tickets.receive({...ev,kind});
  step(5000);
  assert.deepEqual(a.sessions,[]);
  assert.equal(a.bank.cash,740);
  a.tickets.cancel();
  assert.equal(a.bank.cash,990);
});

test('existing free play waiver cannot generate refunds out of thin air',()=>{
  const {all:[a]}=room();
  a.tickets.bank=wallet;
  wallet.reset();
  const initial=wallet.money();
  setPlayRules({mode:'server',world:'relaxed'});
  try {
    assert.equal(a.tickets.price,0);
    assert.ok(a.tickets.buy());
    a.tickets.cancel();
    assert.equal(wallet.money(),initial);
  } finally { setPlayRules(null); }
});
