import test from 'node:test';
import assert from 'node:assert/strict';
import { CarVoices } from '../js/carvoices.js';
import { CarMixer } from '../public/worklets/carmixer.js';
import { Tailpipe } from '../public/worklets/tailpipe.js';

const energy = samples => samples.reduce((sum,v)=>sum+v*v,0);

test('recorded onsets keep their original strengths and use the recorded shift state',()=>{
  const mixer=new CarMixer(48000), voices=new CarVoices(m=>mixer.message(m));
  voices.playerStart('silvia');
  const fired=[];
  mixer.voices[0].eng.afterfire=(p,cause)=>fired.push([p,cause]);
  // Replay can include a warm-up that is absent from the picture.
  for(const [shiftT,throttle,afterfirePulse] of [[.16,1,0],[.11,1,.75],[0,1,.5],[0,0,1]]) {
    const drivetrain=Object.assign(voices.player,{shiftT,rpm:6900,load:0,cut:0});
    voices.frame(1/60,{drivetrain,throttle,afterfirePulse,speed:30},0,[],null);
  }
  assert.deepEqual(fired,[[.75,'shift'],[.5,'cut'],[1,'lift']]);
});

for(const rate of [44100,48000,96000]) {
  test('tailpipe has a falling resonance, irregular spit and a finite tail at '+rate+' Hz',()=>{
    const takes=[];
    for (const rotary of [false,true]) {
      function record(cause) {
        const pipe=new Tailpipe(rate,rotary);
        const shots=[];
        for(let i=0;i<8;i++) {
          pipe.fire(.88,cause,.92);
          const n=pipe.left, start=pipe.base+pipe.drop;
          const samples=Float32Array.from({length:n},()=>pipe.sample());
          assert.ok(samples.every(Number.isFinite));
          assert.ok(Math.abs(samples[0])>.01);
          assert.ok(pipe.base+pipe.drop<start*.72);
          assert.ok(Math.abs(samples.at(-1))<.01);
          assert.equal(pipe.sample(),0);
          assert.equal(pipe.left,0);
          shots.push(samples);
        }
        return shots;
      }
      const shift=record('shift'), lift=record('lift');
      assert.deepEqual(record('lift'),lift);
      assert.ok(Math.max(...shift.map(s=>s.length))<rate*.08);
      assert.ok(Math.max(...lift.map(s=>s.length))<rate*.14);
      assert.ok(lift.map(energy).reduce((a,b)=>a+b)>shift.map(energy).reduce((a,b)=>a+b)*2);
      assert.ok(lift.some(s=>energy(s.subarray(rate*.057,rate*.093))>energy(s)*.01));
      const fingerprints=lift.map(s=>energy(s.subarray(0,800)).toFixed(3));
      assert.equal(new Set(fingerprints).size,lift.length);
      takes.push(lift[0]);
    }
    assert.notDeepEqual(takes[0].slice(0,480),takes[1].slice(0,480));
  });
}

test('the loudest lifts stay inside full scale with the engine running',()=>{
  for(const kind of ['silvia','rx7']) {
    const mixer=new CarMixer(48000), voices=new CarVoices(m=>mixer.message(m));
    voices.playerStart(kind);
    const l=new Float32Array(128),r=new Float32Array(128);
    let peak=0;
    for(let i=0;i<270;i++) {
      const lift=i%18===12;
      voices.frame(1/60,{speed:21,throttle:lift?0:1,slip:1,driftPower:1,
        afterfirePulse:lift?1.12:0,afterfireCause:'lift'},0,[],null);
      for(let j=0;j<800;j+=128) {
        l.fill(0);r.fill(0);
        mixer.process(l,r,Math.min(128,800-j));
        for(const v of l) peak=Math.max(peak,Math.abs(v));
      }
    }
    assert.ok(peak>.6 && peak<1,kind+' peak '+peak);
  }
});
