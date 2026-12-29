import test from 'node:test';
import assert from 'node:assert/strict';
import {setOpeningAudio,setLoadingAudio,setVolume,audioGraph,initAudio} from '../js/audio.js';

test('cover and cinema independently hold gameplay silent across unlock, volume changes and skip',()=>{
  const gain=()=>({value:0,cancelScheduledValues(){},setValueAtTime(v){this.value=v;},setTargetAtTime(v){this.value=v;}});
  const node=()=>({gain:gain(),frequency:{},Q:{},connect(bus){this.output=bus;}});
  globalThis.window={AudioContext:class{
    state='running';sampleRate=48000;currentTime=1;destination={};
    createGain=node;createBiquadFilter=node;
  }};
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
