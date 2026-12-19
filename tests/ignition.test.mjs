import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { bindIgnition, crankTime, ignitionHint, ignitionStep, releaseWheel, takeWheel, turnKey } from '../js/ignition.js';
import { carMix, readCarMix, passengerAudio } from '../js/netcaraudio.js';
import { CarVoices } from '../js/carvoices.js';
import { RoomChanges } from '../js/room-changes.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { CAR_KINDS, driveStep, kindOf } = await import('../js/vehicles.js');
const { RoomCars } = await import('../js/room-cars.js');

const world = { collide: () => false, surfaceY: () => ({ y: 0, road: true }) };
function make(kind = 'octavia') {
  const { len, wid } = kindOf(kind);
  return { kind, len, wid, x: 0, z: 0, y: 0, heading: 0, speed: 0, steer: 0, offroad: 0 };
}
function pedal(c, gas) {
  for (let i=0; i<15; i++) driveStep(c, { gas }, 1/60, world);
}

test('every parked piston car needs one start, EVs are ready and previous drivers can leave the motor running', () => {
  for (const kind of [...CAR_KINDS, 'semi', 'trolleybus', 'roadster']) {
    const ev = ['tesla','roadster','trolleybus'].includes(kind);
    const c = make(kind);
    assert.equal(takeWheel(c), ev, kind);
    if (!ev) {
      assert.match(ignitionHint(c), /nastartovat/);
      pedal(c,1); pedal(c,-1);
      assert.equal(c.speed,0);
      assert.equal(c.driveLoad,0);
      assert.ok(turnKey(c,100));
      assert.equal(turnKey(c,190),false);
      pedal(c,1); pedal(c,-1);
      assert.equal(c.speed,0);
      assert.equal(ignitionStep(c,99+crankTime(kind)),undefined);
      assert.equal(ignitionStep(c,100+crankTime(kind)),'start');
      assert.equal(ignitionStep(c,102+crankTime(kind)),undefined);
    }
    assert.equal(turnKey(c,5000),false);
    pedal(c,1);
    assert.ok(c.speed>0,kind);
    c.speed=0;
    releaseWheel(c);
    assert.ok(takeWheel(c));
    assert.equal(ignitionHint(c),'');
  }
});

test('cancel, empty tank, breakage and the scripted hotwire cannot start a second motor', () => {
  const c=make();
  takeWheel(c);
  turnKey(c,0);
  releaseWheel(c);
  assert.equal(ignitionStep(c,3000),undefined);
  assert.equal(takeWheel(c),false);
  c.speed=10;
  pedal(c,-1);
  assert.ok(c.speed<9 && c._serviceBrake>0);
  c.hotwire=true;
  assert.equal(turnKey(c,1000),false);
  c.hotwire=false;
  assert.ok(turnKey(c,1100));
  c.damage=1;
  assert.equal(ignitionStep(c,1150),'stop');
  assert.equal(turnKey(c,1300),false);
  c.damage=0;
  c._fuel=0;
  assert.equal(turnKey(c,1400),false);
  assert.match(ignitionHint(c),/nádrž/);
});

test('F belongs only to a seated driver, distinguishes a tap from filling and forgets a lost press', () => {
  const h={}, log=[];
  const c=make();
  let driver=null, pump=false;
  const key=bindIgnition({addEventListener:(event,fn)=>h[event]=fn},()=>driver,()=>pump,car=>log.push(car));
  const down=(timeStamp,extra={})=>h.keydown({code:'KeyF',timeStamp,...extra});
  const up=timeStamp=>h.keyup({code:'KeyF',timeStamp});
  down(0); driver=c; up(120);
  for (const extra of [{repeat:true},{metaKey:true},{ctrlKey:true},{altKey:true},{target:{tagName:'INPUT'}},{isComposing:true},{code:'KeyE'}]) down(150,extra);
  assert.equal(log.length,0);
  down(200);up(300);
  pump=true;
  down(400);assert.equal(key.filling(500),false);up(600);
  assert.deepEqual(log,[c,c]);
  down(800);assert.ok(key.filling(1200));up(1500);
  down(1600);h.blur();up(1700);
  down(1800);driver=null;up(1900);
  assert.equal(log.length,2);
  assert.equal(key.filling(2300),false);
});

test('one continuous engine rises above idle, settles, then responds to throttle', () => {
  const c=make(),messages=[], voices=new CarVoices(m=>{if(m.t)messages.push(m.t)});
  takeWheel(c);turnKey(c,0);
  const rpms=[];
  for(let t=0;t<=3600;t+=10) {
    if (ignitionStep(c,t)==='start') voices.playerStart(c.kind);
    voices.frame(.01,{speed:0,throttle:t>3000?1:0,flare:c.flare},1,null,null);
    rpms.push(voices.player?.rpm??0);
  }
  assert.equal(rpms[80],0);
  assert.ok(rpms[105]>1350);
  assert.equal(Math.round(rpms[300]),800);
  assert.ok(rpms[360]>2000);
  assert.deepEqual(messages,['spec','voice']);
});

test('passenger waits for ignition, hears one crank and one engine, older driver stays compatible', () => {
  const c=make(), seat={kind:c.kind,proxy:true,speed:0}, calls=[];
  const frame=passengerAudio({start:()=>calls.push('start'),crank:()=>calls.push('crank'),
    drive:()=>{},stop:()=>calls.push('stop'),radio:{follow(){}}});
  function packet(){
    readCarMix(seat,carMix(c,{car:c,index:1}));
    frame(.03,seat);
  }
  takeWheel(c);packet();
  assert.equal(seat.station,2);
  assert.equal(seat.ignition,'off');
  turnKey(c,performance.now());
  packet();packet();
  ignitionStep(c,c.fireAt);packet();packet();
  assert.deepEqual(calls,['crank','start']);
  frame(.03,null);
  readCarMix(seat,[0,0,0,0,2,0]);frame(.03,seat);
  assert.deepEqual(calls,['crank','start','stop','start']);
});

test('a running motor survives room parking, the next driver and a lost connection, a cold one stays cold', () => {
  const ch=new RoomChanges({uid:'a',net:{sendEvent(){}}});
  const parked=[],ctx={parked,game:{},player:{pos:{x:0,z:0}},traffic:{cars:[],claimSlot(){}},
    ghosts:{proxies:()=>[]},vehicles:{add:kind=>({kind,mesh:{rotation:{},position:{set(){}}}})}};
  const cars=new RoomCars(ch,ctx);
  const c={...make(),color:12,cid:'u:a:3',ignition:'running'};
  cars.park(c);cars.tick(1);
  assert.equal(parked.length,1);
  assert.ok(takeWheel(parked[0]));
  c.ignition='off';cars.park(c);cars.tick(1);
  assert.equal(takeWheel(parked[0]),false);
  c.ignition='running';
  const v={kd:c.kind,cid:c.cid,cl:12,x:1,z:1,h:0,mix:carMix(c)};
  cars.drive('b',v,{});cars.release('b',v,true);cars.tick(1);
  assert.equal(parked.length,1);
  assert.ok(takeWheel(parked[0]));
  assert.equal(ch.accept(['park','u:z',30,'b',['van',15,0,1,2,3,0,9]]),false);
});
