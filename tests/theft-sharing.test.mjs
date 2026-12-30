import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { RoomChanges } from '../js/room-changes.js';
import { toggleIgnition } from '../js/ignition.js';
register(new URL('./three-alias.mjs',import.meta.url));
const {RoomCars} = await import('../js/room-cars.js');

function client(uid) {
  const car = {kind:'fabia', parkIdx:1, x:1, y:0, z:2, speed:0, heading:0, color:0x102030,
    mesh:{position:{set(){}},rotation:{}}};
  const changes = new RoomChanges({uid,remotes:new Map(),net:{sendEvent(){}}});
  const room = new RoomCars(changes,{game:{},player:{pos:{x:1,z:0}},parked:[car],parkedFleet:[null,car],
    traffic:{cars:[]},ghosts:{proxies:()=>[]},vehicles:{remove(c){c.gone=true;}}});
  return {car,room,changes};
}

test('a remote unlock leaves ignition off, a later ride gives no resale rights and a sale clears the fleet slot',()=>{
  const a=client('a'), b=client('b');
  const transfer=()=>{
    const row=structuredClone(a.changes.rows.get('park|p:1'));
    assert.ok(b.changes.accept(row));
    b.room.tick(.5);
  };
  a.room.start(a.car);
  a.car.theftAccess='open';
  a.room.park(a.car);
  transfer();
  assert.ok(b.car.unlocked);
  assert.equal(b.car.ignition,'off');
  assert.ok(!toggleIgnition(b.car,0));
  assert.ok(!a.room.sell(a.car));
  a.car.theftAccess='started';
  for (const motor of ['running','off']) {
    a.car.ignition=motor;
    a.room.park(a.car);
    transfer();
    assert.equal(b.car.ignition,motor);
    assert.equal(b.car.theftAccess,'shared');
    assert.ok(!b.room.sell(b.car));
  }
  a.room.active.set('b','p:1');
  assert.ok(!a.room.sell(a.car));
  a.room.active.clear();
  assert.ok(a.room.sell(a.car));
  assert.ok(!a.room.sell(a.car));
  transfer();
  assert.ok(!b.room.parked.length && !b.room.parkedFleet[1] && b.car.gone);
});

test('a sold public car cannot remove an owned car, a passenger, a service vehicle or a different model',()=>{
  const {car,room,changes}=client('b');
  const mark=(kind,n)=>changes.accept(['park','p:1',n,'a',[kind,0,0,1,1,1,1,5]]);
  assert.ok(!mark('heli',1));
  assert.ok(mark('golf4',2));
  room.tick(1);
  assert.ok(!car.gone);
  car.seats=[null,{}];
  assert.ok(mark('fabia',3));
  room.tick(1);
  assert.ok(!car.gone);
  car.seats=[];
  car.owned=true;
  room.tick(1);
  assert.ok(!car.gone && room.parked.includes(car));
});
