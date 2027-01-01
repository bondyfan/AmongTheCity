import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import './car-canvas.mjs';
import {ambientLevel, ambientStart, audioGraph, initAudio, setVolume, storyDuck} from '../js/audio.js';
import {carAudioFrame, carAudioState} from '../js/caraudio.js';
import {CarMixer, HEAD, STRIDE, F_ON, F_SPEED, F_LOAD, F_BRAKE, F_DIST} from '../public/worklets/carmixer.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {rideAudio}=await import('../js/welcome/story/m7/ride-audio.js');

// Keep the real drivetrain, voice budget, AudioWorklet processor and sample
// gain scheduling. Only the Web Audio clock and the browser nodes are stand-ins.
const dt=1/30;
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const param=()=>({value:1,cancelScheduledValues(){},setTargetAtTime(v){this.value=v;}});
const node=()=>({gain:param(),frequency:param(),playbackRate:param(),Q:param(),
  start(){},stop(){},connect(dest){this.to=dest;}});
class Context {
  state='running';
  sampleRate=48000;
  currentTime=0;
  destination=node();
  sources=[];
  audioWorklet={addModule:async()=>{}};
  createGain=node;
  createOscillator=node;
  createBiquadFilter=node;
  createBuffer(channels,n){return {duration:n/24000,getChannelData:()=>new Float32Array(n)};}
  createBufferSource(){ const source=node();this.sources.push(source);return source; }
  async decodeAudioData(url){return {url,duration:4};}
}

test('M7 passenger, two moving SUVs, dialogue, camera cuts and teardown',async t=>{
  const mixer=new CarMixer(48000);
  const oldWindow=globalThis.window,oldNode=globalThis.AudioWorkletNode;
  globalThis.window={AudioContext:Context};
  globalThis.AudioWorkletNode=class {
    port={postMessage:msg=>mixer.message(msg)};
    connect(dest){this.to=dest;}
  };
  t.after(()=>{globalThis.window=oldWindow;globalThis.AudioWorkletNode=oldNode;});
  let decode;
  const delayed=new Promise(resolve=>{decode=resolve;});
  t.mock.method(globalThis,'fetch',async url=>{
    if(url.includes('roll_asph_mid')) await delayed;
    return {ok:true,arrayBuffer:async()=>url};
  });
  const car={kind:'octaviaCombi',speed:22,vGround:0,x:0,y:0,z:0,ignition:'running',offroad:0};
  const tails=[9,26].map((z,i)=>({_id:'suv'+i,x:0,z,speed:25,mesh:{parent:{}}}));
  const street={id:'street',kind:'fabia',speed:10,x:18,z:0};
  let loose=false, external=false;
  const player={inCar:car,seat:1};
  const ctx={game:{},player,active:true,storyCars:{},world:{surfaceY:()=>({road:!loose})}};
  const dispose=rideAudio(ctx,car,tails,()=>external);
  t.after(dispose);
  const ride=ctx.storyCars.rideAudio;
  assert.equal(ride.frame(dt),null,'no locked-context voice');
  initAudio();
  ambientStart();
  const g=audioGraph();
  assert.equal(g.motors.to,g.exterior);
  assert.equal(g.wheels.to,g.master);
  setVolume(.55);
  const step=(snow=0)=>{
    g.ctx.currentTime+=dt;
    assert.equal(ride.frame(dt,snow),ride);
    const traffic=[street];
    ride.traffic(traffic);
    ride.traffic(traffic);
    assert.deepEqual(traffic.map(c=>c.id),['street','suv0','suv1']);
    carAudioFrame(dt,traffic,car.x,car.z,0,-1,!ride.external,null,ride.snow);
    return carAudioState().voices.frameBuf;
  };
  ride.frame(dt);
  const loading=[];
  ride.traffic(loading);
  assert.deepEqual(loading,[],'no duplicate fallback motors during worklet startup');
  await flush();
  const f=step();
  await flush();
  decode();
  await flush();
  step();
  const voices=carAudioState().voices, drive=voices.player;
  const gain=name=>g.ctx.sources.find(s=>s.buffer.url?.endsWith(name+'.mp3')).to.gain.value;
  assert.equal(f[HEAD+F_ON],1);
  assert.equal(f[HEAD+F_SPEED],22);
  assert.equal(f[0],1);
  assert.ok(gain('roll_asph_mid')>.1,'late recording at constant speed');
  assert.ok(gain('wind_car_low')>0);
  assert.equal(voices.slots.filter(Boolean).length,3);
  assert.ok(!voices.slots.includes(car));
  for (const suv of tails) {
    const b=HEAD+(1+voices.slots.indexOf(suv._id))*STRIDE;
    assert.equal(f[b+F_SPEED],suv.speed);
    assert.equal(f[b+F_DIST],suv.z);
  }
  const cruise=f[HEAD+F_LOAD];
  for(let i=0;i<38;i++) {car.speed+=4.4*dt;step();}
  assert.ok(f[HEAD+F_LOAD]>cruise);
  assert.ok(ambientLevel()>=.74,'the landscape remains audible at cruising speed');
  external=true;
  loose=true;
  storyDuck(.72);
  for(let i=0;i<30;i++)step();
  await flush();
  step();
  assert.equal(f[0],0);
  assert.equal(voices.player,drive);
  assert.equal(car.offroad,0);
  assert.ok(gain('roll_dirt_high')>gain('roll_asph_mid'));
  assert.ok(g.motors.gain.value>.2 && g.motors.gain.value<.6);
  assert.ok(g.wheels.gain.value>.4 && g.wheels.gain.value<.85);
  assert.equal(g.dry.gain.value,.55);
  assert.ok(ambientLevel()>.6 && ambientLevel()<.74);
  const l=new Float32Array(128),r=new Float32Array(128);
  let energy=0;
  for(let i=0;i<160;i++) {
    l.fill(0);r.fill(0);
    mixer.process(l,r,128);
    for(const v of l) energy+=(v*.55*g.motors.gain.value)**2;
  }
  const rms=Math.sqrt(energy/(160*128));
  assert.ok(rms>.003 && rms<.11,'audible, bounded engine and traffic under speech '+rms);
  setVolume(0);
  step();
  assert.equal(g.master.gain.value,0);
  assert.equal(g.dry.gain.value,0);
  setVolume(.35);
  storyDuck(0);
  external=false;
  for(let i=0;i<28;i++) {car.speed-=6*dt;step();}
  assert.ok(f[HEAD+F_BRAKE]>.5);
  assert.equal(f[0],1);
  assert.equal(g.motors.gain.value,1);
  assert.ok(g.wheels.gain.value>1 && g.wheels.gain.value<1.4);
  assert.equal(voices.player,drive);
  const gravel=gain('roll_dirt_high');
  for(let i=0;i<5;i++)step(1);
  assert.ok(ride.snow>.4 && gain('roll_dirt_high')<gravel*.5);
  for(let i=0;i<5;i++)step();
  assert.equal(ride.snow,0);
  const silent=()=>{
    assert.equal(voices.player,null);
    assert.deepEqual(voices.slots.filter(Boolean),['street']);
    assert.equal(gain('roll_dirt_high'),0);
    assert.equal(gain('wind_car_low'),0);
    assert.equal(g.motors.gain.value,1);
    assert.equal(g.wheels.gain.value,1);
    assert.equal(g.master.gain.value,.35);
  };
  g.ctx.state='suspended';
  ride.pause();
  silent();
  g.ctx.state='running';
  step();
  ctx.active=false;
  assert.equal(ride.frame(dt),null);
  silent();
  ctx.active=true;
  step();
  assert.ok(voices.player);
  player.seat=0;
  assert.equal(ride.frame(dt),null);
  silent();
  player.seat=1;
  for(let i=0;i<12;i++)step();
  storyDuck(.72);
  dispose();
  dispose();
  // Failure freezes gameplay, so no extra audio frame may be needed here.
  silent();
  assert.equal(ctx.storyCars.rideAudio,undefined);
  assert.equal(ride.frame(dt),null,'a retired controller cannot restart');
  assert.ok(!mixer.voices[0].on);
  storyDuck(0);
  assert.equal(ambientLevel(),1);
});
