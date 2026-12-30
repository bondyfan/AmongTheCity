import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { bindIgnition, crankTime, ignitionHint, ignitionStep, releaseWheel, takeWheel, turnKey } from '../js/ignition.js';
import { carMix, readCarMix, passengerAudio } from '../js/netcaraudio.js';
import { CarVoices } from '../js/carvoices.js';
import { RoomChanges } from '../js/room-changes.js';
import { ENGINE_KINDS } from '../js/enginekinds.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { CAR_KINDS, driveStep, kindOf } = await import('../js/vehicles.js');
const { RoomCars } = await import('../js/room-cars.js');
const { starterCompression } = await import('../js/starter.js');

test('rotary and piston starts feed finite samples into the shared cabin filters', () => {
  for (const sampleRate of [44100,48000]) {
    const ctx = {sampleRate, createBuffer(channels, length) {
      const data = new Float32Array(length);
      return {getChannelData: () => data};
    }};
    assert.ok(starterCompression(ctx,{eng:{}},.89,true).getChannelData(0).every(x=>x===0));
    for (const [kind,spec] of Object.entries(ENGINE_KINDS)) for (const fallback of [true,false]) {
      const pcm = starterCompression(ctx,spec,crankTime(kind)/1000,fallback).getChannelData(0);
      assert.ok(pcm.every(Number.isFinite),kind);
      assert.ok(pcm.subarray(sampleRate*.2,sampleRate*.5).some(x => Math.abs(x)>.05),kind);
    }
  }
});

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
      assert.match(ignitionHint(c), /Podrž.*nastartování/);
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

test('losing the seat, a menu, another car or a different pump invalidates the original gesture', () => {
  const h={}, log=[];
  const c=make();
  let driver=null, pump=null;
  const key=bindIgnition({addEventListener:(event,fn)=>h[event]=fn},()=>driver,()=>pump,
    ()=>log.push('engine'),()=>log.push('lights'));
  const down=(timeStamp,code='KeyF')=>h.keydown({code,timeStamp});
  const up=(timeStamp,code='KeyF')=>h.keyup({code,timeStamp});
  down(0);driver=c;up(120);
  for (const replacement of [null,make()]) {
    down(200);driver=replacement;key.check();driver=c;up(400);
    down(500);driver=replacement;key.step(600);driver=c;up(1600);
  }
  down(1700,'KeyU');pump={};assert.ok(!key.step(2200));up(2300,'KeyU');
  down(2400,'KeyU');pump={};assert.ok(!key.step(3000));up(3100,'KeyU');
  down(3200,'KeyU');h.blur();assert.ok(!key.step(4000));
  assert.deepEqual(log,[]);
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
