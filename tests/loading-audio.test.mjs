import test from 'node:test';
import assert from 'node:assert/strict';
import {setOpeningAudio,setLoadingAudio,setVolume,audioGraph,initAudio} from '../js/audio.js';

function installAudio() {
  const gain=()=>({value:0,cancelScheduledValues(){},setValueAtTime(v){this.value=v;},setTargetAtTime(v){this.value=v;}});
  const node=()=>({gain:gain(),frequency:{},Q:{},connect(bus){this.output=bus;}});
  globalThis.window={AudioContext:class{
    state='running';sampleRate=48000;currentTime=1;destination={};
    createGain=node;createBiquadFilter=node;
    async decodeAudioData(data){return data;}
  }};
}

test('cover and cinema independently hold gameplay silent across unlock, volume changes and skip',()=>{
  installAudio();
  setLoadingAudio(true);
  initAudio();
  const {master,dry,worldOutput,film,ctx}=audioGraph();
  assert.equal(worldOutput.gain.value,0);
  assert.equal(dry.output,worldOutput);
  assert.equal(master.output.output.output,worldOutput);
  assert.equal(film.output,ctx.destination);
  setOpeningAudio(true);
  setVolume(.33);
  setLoadingAudio(false);
  assert.equal(worldOutput.gain.value,0);
  assert.equal(film.gain.value,.33);
  setOpeningAudio(false);
  assert.equal(worldOutput.gain.value,1);
  assert.equal(master.gain.value,.33);
  setLoadingAudio(true);
  setOpeningAudio(true);
  setOpeningAudio(false);
  assert.equal(worldOutput.gain.value,0);
  setLoadingAudio(false);
  assert.equal(worldOutput.gain.value,1);
});

test('the mobile film defers speculative effects until both the cover and film end',async t=>{
  installAudio();
  const sound=await import('../js/audio.js?mobile-cover');
  const urls=[];
  const first=Promise.withResolvers();
  t.mock.method(globalThis,'fetch',async url=>{
    urls.push(url);
    if(url.endsWith('/one.mp3')) await first.promise;
    return {ok:true,arrayBuffer:async()=>url};
  });
  sound.setLoadingAudio(true,true);
  sound.warmSounds(['one'],true);
  sound.initAudio();
  sound.warmSounds(['one','two']);
  assert.deepEqual(urls,[]);
  sound.preloadVoices(['needed']);
  assert.deepEqual(urls,['assets/sounds/needed.mp3']);
  sound.setOpeningAudio(true);
  sound.setLoadingAudio(false);
  sound.warmSounds(['two','rail']);
  assert.deepEqual(urls,['assets/sounds/needed.mp3']);
  assert.equal(sound.audioGraph().worldOutput.gain.value,0);
  sound.setOpeningAudio(false);
  assert.equal(urls.at(-1),'assets/sounds/one.mp3');
  first.resolve();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(urls.slice(1),['assets/sounds/one.mp3','assets/sounds/two.mp3','assets/sounds/rail.mp3']);
  assert.equal(sound.cachedSound('rail'),urls.at(-1));
  assert.equal(sound.audioGraph().worldOutput.gain.value,1);
});

test('an interrupted opening releases the mobile queue once the cover is gone',async t=>{
  installAudio();
  const sound=await import('../js/audio.js?mobile-interrupted');
  const urls=[];
  t.mock.method(globalThis,'fetch',async url=>{
    urls.push(url);
    return {ok:true,arrayBuffer:async()=>url};
  });
  sound.initAudio();
  sound.setLoadingAudio(true,true);
  sound.setOpeningAudio(true);
  sound.warmSounds(['street']);
  sound.setOpeningAudio(false);
  assert.deepEqual(urls,[]);
  sound.setLoadingAudio(false);
  assert.deepEqual(urls,['assets/sounds/street.mp3']);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(sound.cachedSound('street'),urls[0]);
});
