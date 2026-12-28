import assert from 'node:assert/strict';
import { register } from 'node:module';
import { statSync } from 'node:fs';
import test from 'node:test';
import { seasonTable } from '../js/webgpu/crops/calendar.js';
import { Tracks } from '../js/webgpu/crops/tracks.js';
import { packCropCar,contactFloats } from '../js/webgpu/crops/contact.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {Matrix4,Euler}=await import('three');
const {cropMix,CropRustle}=await import('../js/crop-audio.js');
const terrain={ready:()=>true,heightAt:()=>0};
const maize=0xa62f34, wheat=0x5b140c;
const level=mix=>Math.hypot(mix.leaves,mix.stems);
function field(){
  const matrixWorld=new Matrix4();
  const car={x:0,z:0,len:4,wid:2,speed:14,mesh:{userData:{body:{matrixWorld}}}};
  const atlas={read:()=>maize,header:[1700,0,13,52],table:seasonTable(196),tracks:new Tracks()};
  const hear=(ear=[1,0,0])=>{
    const mix={};
    return cropMix(mix,car,atlas,terrain,ear) && mix;
  };
  return {car,atlas,hear,matrixWorld};
}

test('only standing LPIS plants reaching a moving car produce contact, even on Low',()=>{
  const {car,atlas,hear,matrixWorld}=field();
  assert(hear());
  car.air=.2;assert.equal(hear(),false);
  car.air=0;car.speed=0;assert.equal(hear(),false);
  car.vGround=7;assert(hear()); // lateral slide
  matrixWorld.makeTranslation(0,5,0);assert.equal(hear(),false);
  matrixWorld.identity();
  atlas.header[2]=0;assert.equal(hear(),false);
  atlas.header[2]=13;
  atlas.table=seasonTable(14);assert.equal(hear(),false);
  atlas.table=seasonTable(305);assert.equal(hear(),false); // maize stubble
  atlas.table=seasonTable(196);
  atlas.read=()=>39;assert.equal(hear(),false); // harvested rape at x=2860, z=5400
  atlas.read=()=>32;assert(hear()); // same cultivar, later harvest
  atlas.read=()=>0;assert.equal(hear(),false);
});

test('speed, growth and dry-down change the level and the balance of leaves and stalks',()=>{
  const {car,atlas,hear}=field();
  const tall=hear();
  car.speed=2;
  assert(level(hear())<level(tall) && hear().rate<tall.rate);
  car.speed=14;
  atlas.table=seasonTable(150);
  assert(hear() && level(hear())<level(tall));
  atlas.table=seasonTable(196);
  atlas.read=()=>wheat;
  const grain=hear();
  assert(grain.leaves>grain.stems && tall.stems>tall.leaves);
  assert(level(grain)<level(tall));
  car.mesh.userData.cabin={};
  assert(hear().cutoff<grain.cutoff);
  atlas.read=()=>0x2a0054; // sunflower
  assert(hear());
});

test('the leading panel changes in reverse and a single brushing door follows the camera',()=>{
  const {car,atlas,hear,matrixWorld}=field();
  const full=hear();
  atlas.read=(x,z)=>z< -1.9?maize:0;
  const approaching=hear();
  car.speed=-14;
  assert(level(hear())<level(approaching));
  atlas.read=x=>x>.95?maize:0;
  assert(level(hear())<level(full));
  assert(hear().pan>.6 && hear([-1,0,0]).pan<-.6);
  matrixWorld.makeRotationY(Math.PI/2);
  atlas.read=(x,z)=>z<-.95?maize:0;
  assert(hear([0,0,-1]).pan>.6);
});

test('tyre history damps crushed plants and rejects stale slots across negative coordinates',()=>{
  const {atlas,hear}=field();
  const tracks=atlas.tracks;
  tracks.mark(-.1,-.1);
  assert.equal(tracks.at(-.1,-.1),1);
  assert.equal(tracks.at(191.9,-.1),0);
  atlas.read=()=>wheat;
  for(let i=-6;i<=6;i++)for(let j=-11;j<=11;j++)tracks.mark(i*.2+.1,j*.2+.1);
  assert.equal(hear(),false);
  tracks.reset(()=>{});
  assert(hear());
});

test('the plant contact frame follows the sprung body in both views and clears on exit',()=>{
  const {car,matrixWorld}=field();
  const data=new Float32Array(contactFloats+2).fill(-1);
  const eye={x:320123,y:225,z:-221456};
  matrixWorld.makeRotationFromEuler(new Euler(.2,1.03,-.12,'YXZ'));
  matrixWorld.setPosition(eye.x+.25,224,eye.z-.5);
  packCropCar(data,1,eye,car);
  assert.deepEqual([...data.slice(1,5)],[.25,-1,-.5,1]);
  assert.deepEqual(data.slice(5,8),new Float32Array(matrixWorld.elements.slice(0,3)));
  assert.deepEqual(data.slice(9,12),new Float32Array(matrixWorld.elements.slice(8,11)));
  assert(data[8]>1 && data[8]<1.1 && data[12]>2 && data[12]<2.1);
  car.speed=-12;car.mesh.userData.cabin={};
  packCropCar(data,1,eye,car);
  assert.equal(data[4],-1);
  packCropCar(data,1,eye,null);
  assert(data.slice(1,-1).every(v=>v===0));
  assert.equal(data.at(-1),-1);
  assert.equal(data[0],-1);
});

test('two volume-controlled loops fade across gaps, restart smoothly and disconnect on exit',()=>{
  const param=()=>({setTargetAtTime(value,time,tau){this.target=value;this.tau=tau;}});
  const nodes=[];
  function node(){
    const n={connect(dest){this.dest=dest;return dest;},disconnect(){this.dest=null;},
      gain:param(),pan:param(),frequency:param(),Q:{},playbackRate:param(),
      start(time,offset){this.offset=offset;},stop(end){this.end=end;}};
    nodes.push(n);
    return n;
  }
  const ctx={currentTime:0,createGain:node,createBiquadFilter:node,createStereoPanner:node,createBufferSource:node};
  const graph={ctx,dry:{}},rustle=new CropRustle();
  const buffers=['crop-leaves','crop-stems'].map(name=>{
    assert(statSync(new URL('../public/assets/sounds/'+name+'.mp3',import.meta.url)).size>0);
    return {numberOfChannels:1,sampleRate:1000,length:7200,getChannelData:()=>new Float32Array(7200)};
  });
  const mix=field().hear();
  rustle.play(graph,mix,[null,null]);
  assert.equal(nodes.length,0);
  rustle.play(graph,mix,buffers);
  const layers=rustle.layers;
  assert.equal(nodes.filter(n=>n.dest===graph.dry).length,2);
  assert(layers.every(b=>b.volume.value===0 && b.volume.target>0 && b.volume.tau>0));
  rustle.fade();
  assert(layers.every(b=>b.volume.target===0 && b.volume.tau>0));
  ctx.currentTime=.1;
  rustle.play(graph,mix);
  assert.equal(rustle.layers,layers);
  assert(layers.every(b=>b.volume.target>0));
  rustle.fade();ctx.currentTime=.6;rustle.fade();
  assert.equal(rustle.layers,null);
  for(const b of layers){
    assert(b.source.end>ctx.currentTime);
    b.source.onended();
  }
  assert(nodes.every(n=>n.dest===null));
  rustle.play(graph,mix,buffers);
  rustle.update(null);
  assert.equal(rustle.layers,null);
});
