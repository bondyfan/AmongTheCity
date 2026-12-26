import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { STATION_HOST as host, STATION_DROPOFF as stop, reservedBay } from '../js/welcome/station-meet.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { ParkingLots, lotStalls } = await import('../js/parkinglots.js');
const tile = JSON.parse(readFileSync(new URL('../public/data/tiles/0_-1.json',import.meta.url)));
const lot = tile.paved.find(l=>l.t==='parking' && l.o.some(([x,z])=>x===106.4 && z===-69.3));

test('east station aisle runs through the stop with the host ahead on the passenger side',()=>{
  const road = tile.roads.find(r=>r.t==='service' && r.p.some(([x,z])=>x===116.1 && z===-76));
  const [[x,z],[endX,endZ]]=road.p.slice(-2);
  const length=Math.hypot(endX-x,endZ-z), dx=(endX-x)/length,dz=(endZ-z)/length;
  const offset=p=>(p.z-z)*dx-(p.x-x)*dz;
  assert.ok(Math.abs(offset(stop))<.1);
  assert.ok(offset(host)>road.w/2+1);
  assert.ok((host.x-stop.x)*dx+(host.z-stop.z)*dz>3);
  assert.ok(Math.hypot(host.x-stop.x,host.z-stop.z)<6);
  const stalls=lotStalls(lot);
  const blocking=stalls.filter(s=>Math.abs(offset(s))<4 || s.x<x-3);
  assert.ok(blocking.length>8 && blocking.every(reservedBay));
  assert.ok(stalls.some(s=>!reservedBay(s)));
});

test('a late meet clears only generated stalls, keeps claimed cars and releases the lot for the race',()=>{
  const parked=[];
  const vehicles={add:(kind,x,z,heading)=>({kind,x,z,heading}),remove(){}};
  const lots=new ParkingLots({paved:[lot]},vehicles,null,parked);
  lots.update(1,stop,0);
  const blocked=parked.filter(reservedBay);
  assert.ok(blocked.length>3);
  blocked[0].owned=true;
  blocked[1].seats=[{}];
  const release=lots.reserveBays(reservedBay);
  assert.deepEqual(parked.filter(reservedBay),blocked.slice(0,2));
  assert.ok(parked.some(c=>!reservedBay(c)));
  const away={x:stop.x+200,z:stop.z};
  lots.update(4,away,0);
  assert.deepEqual(parked.filter(reservedBay),blocked.slice(0,2));
  release();
  lots.update(4,away,0);
  assert.equal(parked.filter(reservedBay).length,blocked.length);
});
