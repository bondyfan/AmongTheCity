import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { PondVoices } from '../js/soundscapes/pond.js';
register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const {Waters}=await import('../js/boating/waters.js');
const {pondSites,PondLife}=await import('../js/water/pond-life.js');
const {makeWaterMaterial}=await import('../js/water/inland.js');
const {SceneDraws}=await import('../js/webgpu/scene.js');
const {Splashes}=await import('../js/boating/effects.js');
const summer={rain:0,cloud:0,snow:0,bare:false,autumn:0,flakes:0,spring:0};
const land={grass:.7,trees:.3,wood:[{x:6,z:-5}],field:[{x:-7,z:-3}]};

function lake() {
  const w={o:[[-55,0],[55,0],[55,48],[0,51],[-55,48]],i:[[[-4,7],[4,7],[4,11],[-4,11]]]};
  const cell={water:[w],roads:[],paved:[]};
  const city={chunkIndex:new Map(),waterways:[]};
  // Each cell owns a different clipped water outline, even when they
  // index the very same pond polygon.
  for(let i=-1;i<=0;i++) for(let j=-1;j<=0;j++) city.chunkIndex.set(i+','+j,{...cell});
  const world={city,terrain:{heightAt:()=>10,ready:()=>true,tile:4800}};
  const waters=new Waters(world,null),p={pos:{x:0,z:-2},y:10};
  return {waters,world,p,w,cell,boats:[]};
}

test('reeds follow the bank, fish avoid islands, pools, paving, fast water and unloaded ground',()=>{
  const {waters,world,p,w,cell}=lake();
  const sites=()=>pondSites(waters,p.pos,p.y);
  const {edge,open}=sites();
  assert.ok(edge.length>=4 && open.length>=8);
  assert.ok(edge.every(q=>q.z>0 && q.z<1));
  assert.ok(open.every(q=>q.z>=4 && waters.at(q.x,q.z)===w));
  assert.equal(pondSites(waters,p.pos,30),undefined);
  w.pool=true;
  assert.equal(sites(),undefined);
  delete w.pool;
  cell.paved.push({o:[[-2,-3],[2,-3],[2,1],[-2,1]]});
  assert.equal(sites(),undefined);
  cell.paved.length=0;
  world.city.waterways=[{p:[[-70,20],[70,20]],w:24}];
  delete world.city._wwChunks;
  assert.equal(sites(),undefined);
  world.terrain.ready=()=>false;
  assert.equal(sites(),undefined);
});

test('one frame, one wet point for the spray, impact, packed GPU coordinates and recorded cue',()=>{
  const play=lake(), pond=new PondLife(), mat=makeWaterMaterial();
  play.world.mats={water:mat};
  const fx=play.fx=new Splashes(new T.Scene(),play.world,null);
  fx.sound.splash=()=>assert.fail('duplicate synthetic splash');
  const voices=new PondVoices(0);
  let rises=0, last;
  for(let i=0;i<1200;i++) {
    pond.step(play,.05,summer);
    fx.update(.05,null,null,null,play.p,0);
    if (!pond.rise) continue;
    if(last) assert.ok((i-last)*.05>=17);
    last=i;
    rises++;
    const s=voices.mix({...play.p.pos},land,summer,12,i*.05,pond,()=>{});
    assert.equal(s.name,'fish-rise');
    const {x,z}=s.point, hit=mat.uniforms.uImpact.value;
    assert.equal(play.waters.at(x,z),play.w);
    assert.deepEqual([hit.x,hit.y,hit.z],[x,z,.05]);
    assert.equal(hit.w,s.offset>0 ? .28 : .15);
    assert.ok(fx.drops.length>0 && fx.drops.every(d=>d.x===x && d.z===z));
    const draws=new SceneDraws(), g=new T.PlaneGeometry();
    draws.count=0;
    draws.instance(new T.Mesh(g,mat),g,mat,0,new T.Vector3(18,10,8));
    assert.deepEqual([...draws.instances.slice(36,39)], [x-18,z-8,.05].map(Math.fround));
    assert.equal(draws.instances[19],Math.fround(hit.w));
  }
  assert.ok(rises>=1 && rises<=4);
  pond.step(play,.05,{...summer,bare:true});
  assert.equal(pond.sites,null);
  assert.equal(pond.rise,null);
});

test('dry midday cicadas, frog replies and reed crickets at dusk, quiet in winter and away from the bank at night',()=>{
  const {waters,p}=lake(),pond={sites:pondSites(waters,p.pos,p.y)};
  function period(hour,climate,site) {
    const voices=new PondVoices(0), cues=[],warmed=new Set();
    for(let i=0;i<1200;i++) {
      const ear={...p.pos};
      const s=voices.mix(ear,land,climate,hour,i*.1,site,name=>warmed.add(name));
      if (!s) continue;
      assert.ok(ear[s.gate] && warmed.has(s.name));
      cues.push(s);
    }
    return {cues,warmed};
  }
  const midday=period(13,summer,pond), night=period(22,summer,pond);
  assert.ok(midday.warmed.has('fish-rise'));
  assert.ok(midday.cues.some(s=>s.name==='cicada'));
  assert.ok(night.cues.some(s=>s.name==='cricket'));
  assert.ok(!night.warmed.has('cicada'));
  const calls=night.cues.filter(s=>s.name==='pond-frog');
  assert.ok(calls.length>=10);
  assert.ok(calls.every((s,i)=>!i || s.offset!==calls[i-1].offset));
  assert.equal(period(14,{...summer,snow:.85},pond).warmed.size,0);
  assert.equal(period(14,{...summer,rain:1},pond).warmed.has('cicada'),false);
  assert.equal(period(21,summer,null).warmed.size,0);
});

test('a recent player splash, a moored boat and a teleport do not launch a delayed fish cue',()=>{
  const play=lake(), pond=new PondLife(), hit=[];
  play.fx={age:5,burst:(...a)=>hit.push(a)};
  pond.step(play,.05,summer);
  assert.ok(pond.sites.open.length);
  play.fx.age=.2;
  pond.wait=.01;
  pond.step(play,.05,summer);
  assert.equal(pond.rise,null);
  play.fx.age=4;
  play.boats=pond.sites.open.slice();
  pond.step(play,.05,summer);
  assert.equal(pond.rise,null);
  play.boats=[];
  play.p.pos.x=1250;
  pond.step(play,.05,summer);
  assert.equal(pond.sites,undefined);
  assert.equal(hit.length,0);
});

test('Bohdaneč pond offers a real bank and open water in the shipped CZ region',()=>{
  const file=new URL('../public/data/regions/cz/tiles/-2_-2.atc',import.meta.url);
  const tile=decodeMap(gunzipSync(readFileSync(file)));
  const {waters,world}=lake();
  world.city.waterways=tile.waterways;
  const water=tile.water.filter(w=>w.o.some(([x,z])=>Math.hypot(x+5913,z+7303)<150));
  for(let i=-52;i<=-47;i++) for(let j=-64;j<=-58;j++)
    world.city.chunkIndex.set(i+','+j,{water,roads:tile.roads,paved:tile.paved});
  const bank=waters.bank(-5913,-7303);
  assert.ok(bank);
  const pos={x:bank.x-bank.nx*2,z:bank.z-bank.nz*2};
  const sites=pondSites(waters,pos,10);
  assert.ok(sites?.open.length && sites.edge.length);
  assert.ok(sites.open.every(q=>waters.at(q.x,q.z)===bank.w));
});
