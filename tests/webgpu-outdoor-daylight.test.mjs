import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';
import { daylightCurve, outdoorDaylight, outdoorTone } from '../js/webgpu/outdoor-daylight.js';
import { postShader } from '../js/webgpu/post-shader.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { makeSky,updateSky }=await import('../js/sky.js');
const { flatLight }=await import('../js/roomlight.js');
const { SceneDraws }=await import('../js/webgpu/scene.js');
const { fillFrame,frameSize,windOffset }=await import('../js/webgpu/lighting.js');

const clear={snow:0,wet:0,rain:0,flakes:0,cloud:0,fog:0};
const noon={sunDir:{y:.86},nightK:0};

test('outdoor response follows the sun rather than the moon, clouds and indoor exposure',()=>{
  assert.equal(outdoorDaylight(noon,clear,1,false,0),1);
  const night={sunDir:{y:-.7},lightDir:{y:.7},nightK:.97};
  assert.equal(outdoorDaylight(night,clear,1,false,0),0);
  for (const key of ['rain','flakes','cloud','fog']) {
    assert.equal(outdoorDaylight(noon,{...clear,[key]:1},1,false,0),0);
  }
  assert.ok(outdoorDaylight(noon,{...clear,snow:1},1,false,0)<.5);
  assert.equal(outdoorDaylight(noon,clear,1,false,1),0);
  assert.equal(outdoorDaylight(noon,clear,1,true,0),0);
  let prev=0;
  for(let i=0;i<=100;i++) {
    const weight=outdoorDaylight(noon,clear,i/100,false,0);
    assert.ok(weight>=prev && weight<=1 && weight-prev<.06);
    prev=weight;
  }
});

test('the daylight curve preserves black, separates dark paint and rolls off bright highlights',()=>{
  const {contrast,toe,shoulder}=daylightCurve;
  const tone=x=>x*(contrast*x+toe)/(x*(contrast*x+shoulder)+1);
  assert.ok(postShader.includes(outdoorTone));
  assert.equal(tone(0),0);
  assert.ok(tone(.01)-tone(.002)>.006);
  assert.ok(tone(.18)>.19 && tone(.18)<.24);
  assert.ok(tone(1)<.8 && tone(4)>.9);
  let prev=0;
  for(let i=-20;i<=12;i++) {
    const y=tone(2**i);
    assert.ok(y>prev && y<1);
    prev=y;
  }
});

test('the same frame drives light and tone across presets, the borrowed kitchen and the street',t=>{
  const scene=new T.Scene(),sky=makeSky(scene),camera=new T.PerspectiveCamera();
  const draws=new SceneDraws(),data=new Float32Array(frameSize);
  const origin=flatLight.flatOrigin.value;
  const active=origin.w;
  t.after(()=>{origin.w=active;});
  updateSky(sky,14/24,camera,scene);
  const renderer={toneMappingExposure:sky.exposure};
  const iris=windOffset+4+8+8;
  function pack(preset,indoor,stops) {
    origin.w=indoor;
    renderer.toneMappingExposure=sky.exposure*2**stops;
    fillFrame(data,draws,{scene,camera,sky,renderer,climate:clear,settings:{preset}},
      {width:1280,height:720});
    assert.equal(data[iris+3],Math.fround(draws.outdoorDaylight));
    assert.equal(renderer.toneMappingExposure,sky.exposure*2**stops);
    assert.deepEqual([...data.slice(32,35)],sky.lightDir.toArray().map(Math.fround));
    return data[iris+3];
  }
  for(const preset of ['low','medium','high','ultra']) {
    assert.equal(pack(preset,0,0),1);
    assert.equal(pack(preset,1,0),0);
    assert.equal(pack(preset,0,1),0);
    assert.equal(pack(preset,0,0),1);
  }
});
