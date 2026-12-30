import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CarVoices} from '../js/carvoices.js';
import {ENGINE_KINDS} from '../js/enginekinds.js';
import {EngineVoice} from '../public/worklets/enginedsp.js';
import {CarMixer} from '../public/worklets/carmixer.js';
import {makeDrivetrain,drivetrainStep} from '../js/drivetrain.js';

function drive(kind, hz) {
  const v = new CarVoices(()=>{});
  v.playerStart(kind);
  const input = (speed, throttle, slip, driftPower) => {
    v.frame(1/hz, {speed, throttle, slip, driftPower}, 0, [], null);
    return v.player;
  };
  for (let i=0; i<hz*3; i++) input(25*i/(hz*3),1,0,0);
  assert.ok(v.player.gear>0);
  const gear=v.player.gear, redline=v.player.B.redline;
  let high=0, low=Infinity, cuts=0, pulses=0, prev=0;
  for (let i=0; i<hz*4; i++) {
    // At a steep angle only a small fraction of ground speed is longitudinal.
    const d=input(Math.max(4,25-i*25/hz),1,.86+.13*Math.cos(i/hz*5),Math.min(1,(i+1)*6/hz));
    assert.equal(d.gear,gear);
    if(i<hz)continue;
    high=Math.max(high,d.rpm);
    low=Math.min(low,d.rpm);
    cuts+=d.cut;
    if(!prev && d.cut) pulses++;
    prev=d.cut;
  }
  assert.ok(low>redline*.86 && high>redline && high-low>450,JSON.stringify({low,high}));
  assert.ok(cuts>hz*.55 && cuts<hz*1.95 && pulses>=14 && pulses<42,JSON.stringify({cuts,pulses}));
  const lift=input(7,0,.7,1);
  assert.ok(!lift.cut && lift.rpm>redline*.62);
  for(let i=0;i<hz*2;i++) input(10,0,0,0);
  assert.ok(v.player.rpm<redline*.5 && !v.player.cut);
  return {low,high,pulses,gear};
}

for (const hz of [30,60,120]) test('powered drift, gear hold, ignition misses and lift at '+hz+' Hz',()=>{
  const rotary = drive('rx7',hz), piston = drive('silvia',hz);
  assert.ok(rotary.low>piston.low && rotary.pulses>piston.pulses);
});

test('ordinary gearboxes ignore the drift signal, and normal launches are unchanged',()=>{
  for (const [kind,K] of Object.entries(ENGINE_KINDS)) {
    const a=makeDrivetrain(K.box,kind), b=makeDrivetrain(K.box);
    const drift = ['rx7','silvia'].includes(kind) ? 0 : 1;
    for(let i=0;i<320;i++) {
      const slip=i>270 ? .7 : 0;
      drivetrainStep(a,i*.11,1,1/60,slip,drift);
      drivetrainStep(b,i*.11,1,1/60,slip);
      for(const field of ['gear','cut','rpm','load']) assert.equal(a[field],b[field],kind);
    }
  }
});

test('RX-7 uses two opposed rotor ports with no valve ticks',()=>{
  const e=new EngineVoice(48000,ENGINE_KINDS.rx7.eng);
  assert.equal(e.cycle,60);
  assert.deepEqual([...e.evA].filter((_,i)=>e.evT[i]===0),[0,.5]);
  assert.equal(e.evT.includes(3),false);
  assert.ok(e.P.turbo>0 && e.P.bov>0);
});

test('RX-7 builds boost under power, vents on lift and keeps engine braking as the car straightens',()=>{
  const mixer=new CarMixer(48000);
  const voices=new CarVoices(m=>mixer.message(m));
  voices.playerStart('rx7');
  const engine=mixer.voices[0].eng;
  const l=new Float32Array(128),r=new Float32Array(128);
  function tick(speed,throttle,driftPower) {
    voices.frame(1/60,{speed,throttle,driftPower,slip:driftPower},0,[],null);
    for(let i=0;i<800;i+=128) {
      l.fill(0); r.fill(0);
      mixer.process(l,r,Math.min(128,800-i));
    }
  }
  tick(24,1,0);
  for(let i=0;i<150;i++) tick(9,.52,1);
  const gear=voices.player.gear;
  assert.ok(engine.spool>.75 && engine.bovE<.01);
  tick(9,0,0);
  assert.ok(engine.bovE>.55 && !engine.cut);
  let pops=0;
  for(let i=1;i<99;i++) {
    tick(Math.min(22,9+i*.2),0,0);
    if (voices.player.afterfire.pulse) {
      assert.equal(voices.player.afterfire.cause,'lift');
      assert.ok(engine.popE>.1);
      pops++;
    }
    assert.ok(voices.player.gear<=gear+1);
  }
  assert.equal(pops,1);
  assert.ok(engine.bovE<.01 && engine.spool<.1);
  const exitGear=voices.player.gear;
  for(let i=0;i<32;i++) {
    tick(22+i*.16,1,0);
    assert.ok(voices.player.gear<=exitGear,'no upshift on reapplying power');
  }
});
