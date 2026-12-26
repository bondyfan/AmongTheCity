import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';
import { climate, sampleClimate } from '../js/climate.js';
import { ecology } from '../js/soundscapes/habitat.js';
import { Nature } from '../js/soundscapes/nature.js';

const city = {czech:true,origin:{lat:50.03,lon:15.78}};
const noon = Date.UTC(2026,6,15,10);
const at = (delta,weather='clear') => sampleClimate(noon+delta,city,{season:'summer',weather});

test('A clear sky allows sustained calm and windy spells on the shared climate clock',()=>{
  let low=0, high=0, calm=0, strong=0, previous=at(0).wind;
  for (let ms=0;ms<3600000;ms+=500) {
    const {wind,rain,cloud}=at(ms);
    assert.ok(!rain && !cloud && wind>=0 && wind<1.34);
    assert.ok(Math.abs(wind-previous)<.08);
    previous=wind;
    low=wind<.06 ? low+1 : 0;
    high=wind>1 ? high+1 : 0;
    calm=Math.max(low,calm);
    strong=Math.max(high,strong);
  }
  assert.ok(calm>=30 && strong>=30);
  const first=at(9000);
  at(2803000);
  assert.equal(first.wind,at(9000).wind);
  assert.ok(at(9000,'fog').wind<first.wind && at(9000,'rain').wind>first.wind);
  assert.ok(at(9000,'snow').wind>first.wind && at(9000,'snow').bare);
});

test('In still air only the wind beds fade. Birdsong and crickets remain independent',()=>{
  const edge={trees:.5,grass:.5,wood:[{x:8,z:0}],field:[{x:5,z:0}]};
  function mix(wind) {
    const ear={x:0,z:0}, beds=[];
    new Nature(0).mix(ear,beds,edge,{...at(0),wind},12,4,0,null,'cz',false,()=>{});
    return {ear,...Object.fromEntries(beds.map(b=>[b.id,b]))};
  }
  const quiet=mix(.018), breeze=mix(.5), gust=mix(1.14);
  assert.ok(quiet.ear.insects && quiet.ear.songs && !quiet.ear.leaves);
  assert.ok(gust.ear.leaves && gust.ear.songs && gust.ear.insects);
  for (const id of ['trees','boughs','grass']) {
    assert.ok(quiet[id].gain<gust[id].gain/70);
    assert.ok(quiet[id].gain<breeze[id].gain && breeze[id].gain<gust[id].gain);
  }
  assert.ok(quiet.trees.hz<gust.trees.hz && quiet.grass.hz<gust.grass.hz);
  assert.ok(quiet.chorus.gain>=gust.chorus.gain && gust.chorus.gain>0);
  const winter=ecology({...at(0,'snow'),wind:1},12,4);
  assert.equal(winter.insects,0);
  assert.ok(winter.trees>0 && winter.trees<ecology({...at(0),wind:1},12,4).trees);
});

test('WebGL grass, WebGPU frame, waves and canopy audio share the weather strength',async()=>{
  register(new URL('./three-alias.mjs',import.meta.url));
  const T=await import('three');
  const { WIND }=await import('../js/weather-material.js');
  const { TREE_U }=await import('../js/treeshader.js');
  const { waterUniforms,updateWater }=await import('../js/water/surface.js');
  const { SceneDraws }=await import('../js/webgpu/scene.js');
  const { makeSky,updateSky }=await import('../js/sky.js');
  const { fillFrame,frameSize,windOffset }=await import('../js/webgpu/lighting.js');
  const scene=new T.Scene(),sky=makeSky(scene),camera=new T.PerspectiveCamera();
  const data=new Float32Array(frameSize),draws=new SceneDraws();
  const mat={userData:{},uniforms:waterUniforms()};
  const saved={...climate},tree=TREE_U.uTreeWind.value,old=tree.clone();
  try {
    let ripple=0;
    for (const wind of [.018,.46,1.14]) {
      Object.assign(climate,at(0),{wind});
      tree.set(13,wind,.83,.56);
      updateSky(sky,.5,camera,scene);
      fillFrame(data,draws,{scene,camera,sky,climate},{width:960,height:600});
      assert.deepEqual([...data.slice(windOffset,windOffset+4)],tree.toArray().map(Math.fround));
      assert.equal(WIND.value,wind);
      const {gust}=ecology(climate,12,tree.x,2314,4139);
      assert.equal(gust,wind*(.55+.45*Math.sin(13*.31907+2314*.071+4139*.113)));
      updateWater(mat,13,null,null,climate,'medium');
      assert.ok(mat.uniforms.uWind.value>ripple);
      ripple=mat.uniforms.uWind.value;
    }
  } finally { Object.assign(climate,saved); tree.copy(old); }
});
