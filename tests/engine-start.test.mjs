import test from 'node:test';
import assert from 'node:assert/strict';
import { crankTime, ignitionStep, turnKey, toggleIgnition, releaseWheel } from '../js/ignition.js';
import { rockOnStart, startFlare } from '../js/engine-start.js';
import { ENGINE_KINDS, engineKind } from '../js/enginekinds.js';
import { CarVoices, HEAD } from '../js/carvoices.js';
import { carMix, readCarMix } from '../js/netcaraudio.js';

const kinds=[...Object.keys(ENGINE_KINDS),'octaviaCombi','miniHatch','compactSUV','short4x4'];
const parked=kind=>({kind,ignition:'off',speed:0,steer:0,x:2,y:1,z:5,_pitch:.03,_roll:-.06});
const body=()=>({rotation:{x:.03,z:-.06},position:{y:.001},userData:{}});

test('each engine catches once, rises, settles to its own idle and follows the pedal',()=>{
  const results=new Set();
  for (const kind of kinds) {
    const car=parked(kind), idle=engineKind(kind).eng.idle;
    const voices=new CarVoices(()=>{});
    assert.ok(turnKey(car,0));
    let peak=0, at=0, ends=0;
    for (let t=0;t<=2500;t+=5) {
      const edge=ignitionStep(car,car.fireAt+t);
      assert.equal(edge,t ? undefined : 'start');
      if (edge) voices.playerStart(kind);
      assert.ok(car.flare>=0 && car.flare<=1);
      voices.frame(.005,{speed:0,throttle:0,flare:car.flare},1,null,null);
      const {rpm,load,gear}=voices.player;
      assert.ok(Math.abs(voices.frameBuf[HEAD+1]-rpm)<.001);
      assert.ok(load>=0 && load<=1);
      assert.equal(gear,0);
      if (rpm>peak) {
        assert.equal(ends,0);
        peak=rpm;at=t;
      } else ends++;
    }
    assert.ok(peak-idle>300 && peak-idle<1200 && at>=150 && at<=400,kind);
    results.add([peak,at].join('/'));
    assert.equal(car.flare,0);
    assert.equal(Math.round(voices.player.rpm),idle);
    for(let i=0;i<50;i++) voices.frame(.01,{speed:0,throttle:1,flare:1},0,null,null);
    assert.ok(voices.player.rpm>peak,kind);
    assert.equal(car.speed,0);
    assert.equal(car.driveLoad,undefined);
    console.log(kind,'peak',peak,'at',at,'ms, idle',idle);
  }
  assert.equal(results.size,kinds.length);
});

test('compression, stronger first firing and damped rebound move only the sprung shell',()=>{
  for(const kind of kinds) {
    const car=parked(kind);
    turnKey(car,0);
    let crank=0, peak=0, back=0;
    for(let t=0;t<car.fireAt+1200;t+=5) {
      ignitionStep(car,t);
      const b=body(), before={...car};
      rockOnStart(car,b,t);
      assert.deepEqual(car,before);
      const x=b.rotation.x-car._pitch, z=b.rotation.z-car._roll;
      const tilt=Math.hypot(x,z);
      if(tilt) {
        assert.equal(b.userData.bedTilt.x,car._pitch);
        assert.equal(b.userData.bedTilt.z,car._roll);
      }
      if(t<car.fireAt) crank=Math.max(crank,tilt);
      else if(x>0) peak=Math.max(peak,tilt);
      else back=Math.max(back,tilt);
      assert.ok(Math.abs(b.position.y-.001)<.0035);
      if(t>=car.fireAt+1000) assert.deepEqual(b,body());
    }
    assert.ok(crank>.001 && peak>crank && peak<.008 && back>0 && back<peak,kind);
  }
});

test('only a real combustion start can shake the shell or raise idle, including a restart',()=>{
  for (const kind of ['tesla','roadster','tram','trolleybus']) {
    assert.equal(startFlare(kind,100),0);
    assert.equal(crankTime(kind),0);
    const b=body();
    rockOnStart({kind,ignition:'running',fireAt:100},b,150);
    assert.deepEqual(b,body());
  }
  const car=parked('van');
  turnKey(car,0);
  car.damage=1;
  assert.equal(ignitionStep(car,450),'stop');
  const b=body();
  rockOnStart(car,b,500);
  assert.deepEqual(b,body());
  car.damage=0;
  turnKey(car,1000);
  ignitionStep(car,car.fireAt+285);
  assert.ok(car.flare>.99);
  const remote={};
  readCarMix(remote,carMix(car));
  assert.ok(Math.abs(remote.flare-car.flare)<.006);
  assert.equal(toggleIgnition(car,2405),'stop');
  assert.equal(car.flare,0);
  assert.equal(toggleIgnition(car,3500),'crank');
  assert.equal(ignitionStep(car,car.fireAt),'start');
  assert.ok(car.flare<.1);
  releaseWheel(car);
  assert.equal(car.flare,0);
  assert.equal(ignitionStep(car,car.fireAt+200),undefined);
  assert.equal(car.flare,0);
});
