import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { carMix, readCarMix, passengerAudio } from '../js/netcaraudio.js';

register(new URL('./three-alias.mjs',import.meta.url));
import './car-canvas.mjs';
const { CarHandoff, driving } = await import('../js/netcarhandoff.js');
const { makeGhostCars } = await import('../js/netvehicles.js');
const { Scene } = await import('three');

function car() {
  const c={kind:'octavia',x:10,y:2,z:5,color:0x1a828b,speed:0};
  c.mesh={visible:true,position:{set(x,y,z){Object.assign(this,{x,y,z});}}, rotation:{}};
  return c;
}
const slot={key:'0,1/6',gen:42};
const ev={type:'steal',from:'u',...slot,keep:1};
function rig() {
  const c=car(), parked=[], h=new CarHandoff(parked);
  const traffic={cars:new Set([c]),stealRef:()=>slot,steal:v=>traffic.cars.delete(v),
    claimSlot:(key,gen)=>{ if(key===slot.key && gen===slot.gen && traffic.cars.has(c)) c.mesh.visible=false; }};
  return {c,parked,h,traffic};
}
test('door animation holds the visible car until a real proxy is ready', () => {
  const {c,parked,h,traffic}=rig();
  h.take(ev,traffic);
  assert.ok(!traffic.cars.has(c));
  h.tick(3);
  assert.ok(c.mesh.visible);
  assert.equal(parked.length,0);
  const ghosts=makeGhostCars(new Scene());
  const veh={k:'car',kd:c.kind,cl:c.color,x:c.x,z:c.z,st:0,sp:0,h:0};
  h.swap('u',veh,null);
  assert.ok(c.mesh.visible);
  ghosts.sync('u',veh);
  h.swap('u',veh,ghosts.hostOf('u').car);
  assert.equal(c.mesh.visible,false);
  assert.ok(ghosts.proxyOf('u').mesh.visible);
  assert.equal(h.waiting.size,0);
  h.release('u',{x:40,z:18,y:3,heading:1.2});
  ghosts.drop('u');
  assert.ok(c.mesh.visible);
  assert.equal(parked.length,1);
  assert.deepEqual([c.x,c.z,c.y,c.heading],[40,18,3,1.2]);
  h.release('u',null);
  assert.equal(parked.length,1);
  ghosts.dispose();
});

test('cancelling, losing connection and timing out preserve the same car, a later generation is untouched', () => {
  for (const action of ['cancel','reset','tick']) {
    const {c,parked,h,traffic}=rig();
    h.take({...ev,type:'steal_g',gen:43},traffic);
    assert.ok(traffic.cars.has(c));
    h.take({...ev,type:'steal_g'},traffic);
    h[action](action==='tick'?13:'u');
    assert.deepEqual(parked,[c]);
    assert.ok(c.mesh.visible);
    assert.equal(h.waiting.size,0);
  }
  assert.ok(!driving({k:'car',st:1}));
  assert.ok(!driving({k:'train',st:0}));
  assert.ok(!driving(null));
  assert.ok(driving({k:'car',st:0}));
});

test('stationary street car is swapped only at the claimed bay and put back at the last known pose', () => {
  const {c,parked,h}=rig();
  parked.push(c);
  const host={kind:c.kind,color:c.color};
  for (const pickup of [[5,5],[10,NaN],[10],null]) h.swap('u',{x:10,z:5,pickup},host);
  h.swap('u',{x:60,z:60,pickup:[10,5]},host);
  assert.ok(c.mesh.visible);
  h.swap('u',{x:10,z:5,pickup:[10,5]},host);
  assert.ok(!c.mesh.visible);
  assert.equal(parked.length,0);
  h.reset({pose:()=>({x:1,z:0})});
  assert.equal(parked[0],c);
  assert.ok(c.mesh.visible);
  assert.equal(c.x,1);
});

test('passenger hears the engine type, pedal, skid and brakes, and the preset only from the actual driver', () => {
  const c={...car(),driveLoad:.765,_serviceBrake:.3,slip01:.6,offroad:.4};
  assert.equal(carMix(c,{car:car(),index:2})[4],0);
  const mix=carMix(c,{car:c,index:2});
  const ghosts=makeGhostCars(new Scene());
  ghosts.sync('u',{k:'car',kd:'octavia',x:2,z:3,h:0,st:0,sp:11,mix});
  ghosts.update(.03);
  const seat=ghosts.proxyOf('u');
  const log=[],radio={follow:v=>log.push(['radio',v?.station])};
  const frame=passengerAudio({radio,start:k=>log.push(['start',k]),stop:()=>log.push(['stop']),
    drive:(dt,v,load,gas,hb)=>log.push(['drive',v.speed,load,gas,hb,v.offroad,v.slip01])});
  frame(.02,c,null);
  frame(.02,seat,null);
  frame(.02,seat,null);
  assert.deepEqual(log.slice(0,4),[['radio',undefined],['start','octavia'],['drive',11,.77,-1,false,.4,.6],['radio',3]]);
  assert.equal(log.filter(v=>v[0]==='start').length,1);
  seat.quiet=3;frame(.02,seat,null);
  assert.deepEqual(log.slice(-2),[['stop'],['radio',undefined]]);
  seat.quiet=0;frame(.02,seat,null);
  ghosts.drop('u');frame(.02,seat,null);
  assert.equal(log.filter(v=>v[0]==='stop').length,2);
  ghosts.dispose();
});
test('malformed sound data or an older driver never provides a media URL', () => {
  const p={};
  for(const mix of [[NaN,-2,Infinity,8,'https://sender.invalid/'],[null,null,null,null,5],{},null]) {
    readCarMix(p,mix);
    assert.deepEqual([p.driveLoad,p.slip01,p.offroad,p.station],[0,0,0,0]);
  }
});
