import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { MPEGDecoder } from 'mpg123-decoder';
import { lines } from '../js/welcome/kuba/dialogue.js';
import { speedLine } from '../js/welcome/kuba/speed.js';
import { PALAC } from '../js/welcome/kuba/route.js';
import { trip } from '../js/welcome/kuba/trip.js';
import { speak } from '../js/welcome/kuba/speech.js';
import { getSettings } from '../js/settings.js';
import { course } from '../js/welcome/story/m2/drive/road.js';
import { start } from '../js/welcome/story/m2/drive/site.js';
import './car-canvas.mjs';

register(new URL('./three-alias.mjs',import.meta.url));
const { mount } = await import('../js/welcome/story/m2/drive/index.js');
const { Scene } = await import('three');
const { Vehicles } = await import('../js/vehicles.js');
const { Player } = await import('../js/player.js');
const { installDummies } = await import('../js/characters/dummy.js');

const takes = ['speedFifty','speedNinety','speedAhead','speedTail','speedMazda','speedMeet','speedRace','speedTime'];

test('all eight Czech takes have distinct, audible recordings with a short lead-in and a clean tail', async () => {
  const decoder = new MPEGDecoder();
  await decoder.ready;
  const clips = [], captions = new Set();
  try {
    for (const id of takes) {
      const [[at,who,text]] = lines[id];
      assert.deepEqual([at,who],[0,'Kuba']);
      assert.ok(!captions.has(text));
      captions.add(text);
      const file = readFileSync(new URL('../public/assets/sounds/dubina/mise/'+id+'.mp3',import.meta.url));
      assert.ok(!clips.some(other=>other.equals(file)),id);
      clips.push(file);
      const {channelData:[pcm],sampleRate,errors} = decoder.decode(file);
      assert.deepEqual(errors,[]);
      assert.equal(sampleRate,44100);
      const duration = pcm.length/sampleRate;
      assert.ok(duration>text.length/26 && duration<4.2,id);
      const voiced = x=>Math.abs(x)>.01;
      const onset = pcm.findIndex(voiced)/sampleRate;
      const tail = duration-pcm.findLastIndex(voiced)/sampleRate;
      assert.ok(onset>.08 && onset<.35 && tail>.12 && tail<.45,id);
      const rms = Math.sqrt(pcm.reduce((sum,x)=>sum+x*x,0)/pcm.length);
      assert.ok(rms>.055 && rms<.16 && pcm.every(x=>Math.abs(x)<.95),id);
      await decoder.reset();
    }
  } finally { decoder.free(); }
});

test('M1 selects a take only after half a second, remembers speed once and captions the selected MP3 when muted', t => {
  const settings = getSettings(), previous = settings.chatVoice;
  settings.chatVoice=false;
  t.after(()=>{ settings.chatVoice=previous; });
  const heard = [];
  function ride(limit, saved, initialLimit=limit) {
    const car = {...PALAC,y:0,speed:45,vGround:0,heading:1.93,mesh:{parent:{}}};
    const body = {pos:PALAC,inCar:car};
    const player = {pos:PALAC,inCar:car,seat:0};
    car.seats=[player,body];
    const ctx = {player,game:{car},phase:'kuba',active:true,elapsed:0,save(){},
      state:{kuba:{picked:true,heard:saved},next:{}},world:{collide:()=>false},
      roadLaw:{limit:initialLimit},vitals:{down:()=>false,hp:()=>100}};
    const warmed=[];
    const m = trip(ctx,{
      passenger:()=>({body,update(){},dispose(){}}),
      display:()=>({update(){},dispose(){}}),
      warmSpeech(...ids) { warmed.push(...ids.filter(id=>id.startsWith('speed'))); },
      speak(id,opts) {
        if (id!=='speed') return;
        const handle = speak(id,{...opts,caption(who,words) {
          if (words) {
            assert.deepEqual([0,who,words],lines[opts.take][0]);
            heard.push(opts.take);
          }
        }});
        handle.stop();
      },
    });
    t.after(()=>m.dispose());
    function tick(kmh,dt) {
      car.vGround=kmh/3.6;
      ctx.elapsed+=dt;
      m.update(dt);
    }
    const before = heard.length, threshold = 2*limit-10;
    tick(0,.1);
    ctx.roadLaw.limit=limit;
    tick(threshold-.01,1);
    car.airborne=true;
    tick(threshold,1);
    car.airborne=false;
    tick(threshold,.49);
    assert.equal(heard.length,before);
    tick(threshold,.01);
    tick(0,4);
    tick(threshold+5,1);
    assert.deepEqual(ctx.state.kuba.heard,['speed']);
    assert.equal(heard.length,before+(saved ? 0 : 1));
    if (saved) assert.deepEqual(warmed,[]);
    else if (limit===initialLimit) assert.deepEqual(warmed,[heard.at(-1)]);
    else assert.ok(!warmed.includes(heard.at(-1)));
  }
  ride(50);
  ride(50,['speed']);
  ride(50);
  ride(90,undefined,50);
  assert.deepEqual(heard,['speedFifty','speedMeet','speedNinety']);
});

test('M2 speaks to the Mazda behind the Nissan, then to the Mazda pulling away, respecting the cooldown', t => {
  installDummies();
  const scene = new Scene(), vehicles = new Vehicles(scene), game = {};
  const player = new Player(scene,start.x,start.z,start.h,'driver-test');
  const spoken = [];
  const ctx = {game,scene,player,vehicles,parked:[],active:true,roadLaw:{limit:50},
    world:{walkY:()=>0,surfaceY:()=>({y:0,road:true}),supportY:()=>0,collide:()=>false,carHulls:()=>[]},
    traffic:{patrols:new Set(),cars:new Set()},
    storyCars:{addCar:(...args)=>vehicles.add(...args),removeCar:car=>vehicles.remove(car),
      offer(){},camReset(){},exitCar(){player.setInCar(null);game.car=null;}},
    speakClip(path,cues,{done,transient}) {
      assert.ok(transient);
      const id = path.split('/').at(-1);
      assert.equal(path,'dubina/mise/'+id);
      assert.deepEqual(cues,lines[id]);
      spoken.push(id);
      done();
      return {stop(){}};
    }};
  const m = mount(ctx,{target(){},hint(){},fail:assert.fail,
    say(id,done) { if (id==='wait') spoken.push(id); done(); return {stop(){}}; }});
  t.after(()=>{ m.dispose(); player.dispose(); });
  const car = [...vehicles.cars].find(c=>c.kind==='rx7');
  const lead = [...vehicles.cars].find(c=>c.kind==='silvia');
  const road = course(lead);
  assert.ok(m.use());
  for (let i=0;i<110;i++) m.update(.05);
  player.setInCar(car);
  game.car=car;
  ctx.traffic.patrols.add(lead);
  function move(s,kmh) {
    const p = road.at(s);
    Object.assign(car,{x:p.x,z:p.z,heading:p.h,speed:kmh/3.6,vGround:kmh/3.6});
    m.update(.05);
  }
  function follow(offset,kmh,frames) {
    for (let i=0;i<frames;i++) move(road.project(lead).s+offset,kmh);
  }
  move(3000,40);
  follow(-9,89.99,8);
  assert.deepEqual(spoken,[]);
  follow(-9,90,1);
  assert.deepEqual(spoken,['speedTail']);
  ctx.roadLaw.limit=90;
  follow(90,80,60);
  follow(90,170,920);
  assert.equal(spoken.length,1);
  follow(90,169.99,30);
  assert.equal(spoken.length,1);
  follow(90,170,1);
  assert.deepEqual(spoken,['speedTail','speedAhead']);
  follow(90,180,1020);
  assert.equal(spoken.length,2,'staying above the threshold is still one episode');
});

test('only eligible lines rotate, with no repeats until all choices for a situation have played', () => {
  for (const [limit,convoy,expected] of [
    [50,undefined,['speedFifty','speedMeet','speed']],
    [90,{ahead:true},['speedNinety','speedAhead','speedMazda','wait']],
    [50,{tail:true},['speedFifty','speedTail','speedMazda','wait']],
    [70,{},['speedMazda','wait']],
  ]) {
    const valid = new Set([...expected,'speedRace','speedTime']);
    const played = Array.from({length:valid.size*2},()=>speedLine(limit,convoy));
    for (let i=0;i<=valid.size;i++) assert.deepEqual(new Set(played.slice(i,i+valid.size)),valid);
  }
  const history=[];
  for (let i=0;i<50;i++) {
    const id=speedLine(i%2 ? 50 : 90,i%3 ? {ahead:i%4===0} : undefined);
    assert.ok(!history.slice(-3).includes(id));
    history.push(id);
  }
});
