import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { loanSpot } from '../js/freecar.js';
import { footprintClear } from '../js/parkspot.js';
import { brookField, nearest, brookCells } from '../js/water/brook.js';
import { PondVoices } from '../js/soundscapes/pond.js';
import { wakeMap } from '../js/webgpu/inland-wake.js';
register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { WaterPlay }=await import('../js/boating/play.js');
const { makeWaterMaterial }=await import('../js/water/inland.js');
const { SceneDraws }=await import('../js/webgpu/scene.js');
const summer={rain:0,flakes:0,snow:0,bare:false,autumn:0,spring:0,cloud:0};

function pond() {
  const w={o:[[-55,0],[55,0],[55,48],[0,51],[-55,48]]};
  const city={chunkIndex:new Map(),waterways:[]};
  for(let i=-1;i<=0;i++) for(let j=-1;j<=0;j++)
    city.chunkIndex.set(i+','+j,{water:[w],roads:[],paved:[]});
  const world={city,terrain:{heightAt:()=>10,ready:()=>true,tile:4800},mats:{water:makeWaterMaterial()}};
  const play=new WaterPlay(new T.Scene(),world,null,{pos:{x:0,z:-2},y:10},{});
  const camera=new T.PerspectiveCamera(54,16/9,.15,1000);
  camera.position.set(0,11.5,-2);
  camera.lookAt(0,10.6,5);
  camera.updateMatrixWorld();
  return {play,w,camera};
}

test('Zlín free-play loan excludes the meander and both cut banks at the hunter spawn',()=>{
  const tile=decodeMap(gunzipSync(readFileSync(new URL('../public/data/regions/cz/tiles/28_19.atc',import.meta.url))));
  const line=tile.waterways.find(w=>w.p.some(([x,z])=>x===136224.1 && z===92184.2));
  const city={chunkIndex:new Map()};
  const at={x:136221,z:92145.5,heading:Math.PI};
  const old=loanSpot({city},at,[]);
  brookCells(line,key=>city.chunkIndex.set(key,{brooks:[line]}));
  const field=brookField(city.chunkIndex.get('1135,767'),at.x,at.z);
  assert.ok(nearest(field,old.x,old.z).shore<0);
  assert.equal(footprintClear(city,old.x,old.z,old.h),false);
  const next=loanSpot({city},at,[]);
  assert.ok(next && footprintClear(city,next.x,next.z,next.h,5,2.2));
  for (let a=-2.5;a<=2.5;a+=.25) for (let b=-1.1;b<=1.1;b+=.2) {
    const x=next.x+a*Math.sin(next.h)+b*Math.cos(next.h);
    const z=next.z+a*Math.cos(next.h)-b*Math.sin(next.h);
    const q=nearest(field,x,z);
    assert.ok(!q || q.shore>q.bank);
  }
});

test('WebGPU uses the live wake grid with camera-relative origin, retaining both contacts and impact',()=>{
  const {play}=pond(), mat=play.world.mats.water;
  const boat={x:-96338.123,z:-6154.9,heading:3.027,speed:14,type:{len:6.25,beam:2.22}};
  const eye=new T.Vector3(-96338.12345,187,-6163.01234);
  const draws=new SceneDraws(),g=new T.PlaneGeometry(),mesh=new T.Mesh(g,mat);
  const pack=()=>{
    draws.count=0;
    draws.instance(mesh,g,mat,0,eye);
    return draws.instances;
  };
  assert.equal(pack()[26],0);
  play.fx.water(1/30,boat);
  const u=mat.uniforms;
  u.uContact.value.set(boat.x,boat.z,boat.heading,1);
  u.uPassing.value.set(boat.x+1,boat.z-2,1,.6);
  u.uImpact.value.set(boat.x-5,boat.z+1,.4,.25);
  const a=pack(),box=u.uWakeBox.value;
  assert.equal(wakeMap(mat).image.data,play.fx.wake.map);
  assert.ok(play.fx.wake.foam.some(k=>k>.1));
  assert.deepEqual([...a.slice(16,20)],[box.x-eye.x,box.y-eye.z,1/40,.25].map(Math.fround));
  assert.equal(a[26],1);
  assert.equal(a[20],Math.fround(boat.x-eye.x));
  assert.equal(a[28],Math.fround(boat.x+1-eye.x));
  assert.equal(a[36],Math.fround(boat.x-5-eye.x));
  mat.userData.wetlandMap=new T.Texture();
  assert.ok(!wakeMap(mat));
  assert.equal(pack()[26],-1);
  delete mat.userData.wetlandMap;
  play.fx.water(4,null);
  assert.equal(pack()[26],0);
});

test('one jump in 60 frames with a detached camera, one recorded sound exactly on re-entry',()=>{
  const {play,camera}=pond();
  play.p.pos.x=125;
  const {pond:life,fx}=play;
  fx.sound.splash=()=>assert.fail('duplicate synthetic splash');
  fx.hit={x:125,z:0,k:.15};
  fx.age=.5; // a previous rise at the avatar must not suppress a directed one
  assert.ok(play.jumpFish(camera));
  const {w,x,z}=life.jump;
  const level=play.waters.level(w,x,z);
  assert.equal(play.jumpFish(camera),false);
  const events=[],heights=[];
  const voices=new PondVoices(0);
  let launch;
  for(let i=0;i<60;i++) {
    life.step(play,1/60,summer);
    fx.update(1/60,null,null,null,play.p,0);
    const fish=life.fish.mesh;
    const hit=play.world.mats.water.uniforms.uImpact.value;
    if(fish.visible) {
      const centre=fish.position.clone().project(camera);
      assert.ok(Math.abs(centre.x)<.8 && Math.abs(centre.y)<.82);
      heights.push(fish.position.y-level);
    }
    if(hit.w===.075)launch=hit.clone();
    if(life.rise) {
      const ear={...play.p.pos};
      const sound=voices.mix(ear,{grass:0,trees:0},summer,13,i/60,life,()=>{});
      assert.equal(sound.name,'fish-rise');
      assert.ok(ear.rises && Math.hypot(sound.point.x-ear.x,sound.point.z-ear.z)<10);
      assert.equal(hit.w,.28);
      assert.ok(fx.drops.length>15);
      assert.ok(Math.abs(Math.hypot(hit.x-launch.x,hit.y-launch.y)-1.17)<.001);
      assert.ok(Math.abs(fish.position.y-level)<.055);
      events.push(i);
    }
  }
  assert.ok(Math.max(...heights)>.43 && heights.length>=36);
  assert.equal(life.fish.mesh.visible,false);
  assert.deepEqual(events,[38]);
  assert.ok(play.world.mats.water.uniforms.uImpact.value.z>.3);
});

test('natural breaches respect banks and weather, and vanish when their pond unloads',t=>{
  const {play,w,camera}=pond();
  const life=play.pond;
  assert.equal(life.jumpOnce(play,camera,{...summer,bare:true}),false);
  w.pool=true;
  assert.equal(life.jumpOnce(play,camera,summer),false);
  delete w.pool;
  t.mock.method(Math,'random',()=>.19);
  life.step(play,.05,summer);
  life.wait=0;
  life.step(play,.05,summer);
  assert.ok(life.jump);
  life.step(play,.05,summer);
  assert.equal(life.fish.mesh.visible,true);
  play.world.city.chunkIndex.clear();
  for(let i=0;i<20;i++) {
    life.step(play,.05,summer);
    assert.equal(life.rise,null);
  }
  assert.equal(life.fish.mesh.visible,false);
  assert.equal(life.jump,null);
  assert.equal(life.jumpOnce(play,camera,summer),false);
});
