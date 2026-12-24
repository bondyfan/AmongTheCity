import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { brookCells } from '../js/water/brook.js';
import { habitat, stream, ecology } from '../js/soundscapes/habitat.js';
import { arcadeOpening, venue } from '../js/soundscapes/venues.js';
import { aim, seam, Voices } from '../js/soundscapes/voices.js';
import { indoorSound } from '../js/indoor-audio.js';
import { BASE, H, worldAt } from '../js/palac/plan.js';

const clear = {bare:false,snow:0,autumn:0,spring:0,rain:0,flakes:0,cloud:0};
test('Summer insects, dawn calls and leaves respond to weather and season',()=>{
  const noon = ecology(clear,13,10);
  assert.ok(noon.insects>.9 && noon.birds<ecology(clear,7,10).birds);
  assert.equal(ecology(clear,1,10).birds,0);
  assert.equal(ecology({...clear,rain:1},9,10).birds,0);
  assert.equal(ecology({...clear,rain:1},9,10).insects,0);
  const frost = ecology({...clear,snow:1,bare:true},13,10);
  assert.equal(frost.insects,0);
  assert.ok(frost.trees<noon.trees && frost.birds<noon.birds);
});

test('Meadow transitions into wood across a chunk boundary, with no city bed under the canopy',()=>{
  const rect=(a,b)=>[[a,-200],[b,-200],[b,400],[a,400]];
  const green=[{t:'grass',o:rect(-100,300)},{t:'wood',o:rect(120,300)}];
  const index=new Map([['0,0',{green}],['1,0',{green,buildings:Array(110)}]]);
  assert.ok(habitat(index,54,60).grass>.99);
  const edge=habitat(index,120,60);
  assert.ok(edge.trees>.4 && edge.grass>.4);
  const wood=habitat(index,154,60);
  assert.ok(wood.trees>.99);
  assert.equal(wood.city,0);
  assert.deepEqual(wood.wood,habitat(index,154,60).wood);
  index.set('1,0',{green:[{t:'wood',o:rect(120,300),i:[rect(124,204)]}],buildings:Array(110)});
  assert.equal(habitat(index,154,60).city,1);
});

test('The Zlín source follows the real banks, changes side on crossing and stays put when turning',()=>{
  const map = decodeMap(gunzipSync(readFileSync(new URL('../public/data/regions/cz/tiles/28_19.atc',import.meta.url))));
  const chunkIndex = new Map();
  for (const w of map.waterways) brookCells(w,key=>{
    if (!chunkIndex.has(key)) chunkIndex.set(key,{brooks:[]});
    chunkIndex.get(key).brooks.push(w);
  });
  const world = {city:{chunkIndex},terrain:{heightAt:()=>320}};
  const z = 92146.7, x = 136219.2, ear={x,z,fx:0,fz:-1};
  const source = stream(world,x,320,z);
  assert.ok(Math.abs(source.x-136220.8)<.2);
  assert.ok(aim(ear,source,1).pan>0 && aim({...ear,fz:1},source,1).pan<0);
  const across = stream(world,x+4,321,z);
  assert.ok(aim({...ear,x:x+4},across,1).pan<0);
  assert.ok(source.gain>stream(world,x-5,320,z).gain);
  assert.equal(stream(world,x-15,320,z),undefined);
  assert.equal(stream(world,x,350,z),undefined);
  const a=stream(world,136220,320,92159.99), b=stream(world,136220,320,92160.01);
  assert.ok(Math.hypot(a.x-b.x,a.z-b.z)<.1);
});

test('Palác gates transmit street noise, not the next floor. No crowd in empty rooms',()=>{
  const point=worldAt(161,10.4),door=worldAt(171,10.4);
  const palac={ready:true,plan:{y0:BASE-H,sH:H,top:BASE+H*3},covered:()=>true,
    bb:{minX:758,maxX:966,minZ:-806,maxZ:-475},visitors:{people:new Map(),slots:new Map()},
    spot:()=>({n:0})};
  const world={interiors:{palac,modelAt:()=>palac}};
  assert.ok(arcadeOpening(door.x,BASE,door.z)>.999);
  assert.equal(arcadeOpening(door.x,BASE+H,door.z),0);
  const outside=indoorSound(world,door.x,BASE,door.z);
  const hall=indoorSound(world,point.x,BASE,point.z);
  assert.ok(outside.gain>hall.gain*6);
  assert.equal(hall.inside(point.x,BASE+H,point.z),false);
  const nearby=()=>venue(world,point.x,BASE,point.z);
  assert.equal(nearby(),undefined);
  for(let i=0;i<8;i++) palac.visitors.people.set(i,{group:{position:{...point,y:BASE}}});
  const arcade=nearby();
  palac.spot=()=>({n:0,t:{kind:'fashion'}});
  assert.ok(nearby().gain<arcade.gain);
  palac.spot=()=>({n:0,t:{kind:'food'}});
  assert.ok(nearby().gain>arcade.gain);
  for(const p of palac.visitors.people.values()) p.casualty={dead:true};
  assert.equal(nearby(),undefined);
});

test('Loop boundary continues with the next unmodified sample, only prepared once',()=>{
  const data = Float32Array.from({length:6000},(_,i)=>Math.sin(i/15));
  const buf = {length:data.length,sampleRate:1000,numberOfChannels:1,getChannelData:()=>data};
  const {loopStart,loopEnd} = seam(buf);
  assert.ok(Math.abs(data[loopEnd*1000-1]-data[loopStart*1000])<.068);
  const copy = data.slice();
  seam(buf);
  assert.deepEqual(data,copy);
});

function graph() {
  const param=()=>({setTargetAtTime(v){this.value=v;}});
  const node=()=>({gain:param(),pan:param(),frequency:param(),playbackRate:param(),Q:param(),
    connect(n){return n;},disconnect(){this.off=true;},start(){},stop(t){this.until=t;}});
  const ctx={currentTime:1,createBufferSource:node,createGain:node,createBiquadFilter:node,createStereoPanner:node};
  return {ctx,master:node(),exterior:node()};
}

test('Cold samples do not start after departure. Release tails count against the mobile cap',()=>{
  const data=new Float32Array(5000);
  let sample;
  const pool=new Voices(graph(),4,()=>sample);
  const ear={x:0,z:0,fx:0,fz:-1,social:false};
  const beds=()=>Array.from({length:6},(_,id)=>({id,name:'brook',hz:6000,gain:.3,point:{x:4,z:0}}));
  pool.mix(ear,beds(),null,1);
  assert.equal(pool.live.size,0);
  sample={length:5000,sampleRate:1000,numberOfChannels:1,getChannelData:()=>data};
  pool.mix(ear,[],null,1);
  assert.equal(pool.live.size,0);
  pool.mix(ear,beds(),null,1);
  assert.equal(pool.live.size,4);
  pool.mix({...ear,fz:1},beds(),null,.3);
  assert.ok([...pool.live].every(v=>v.pan.pan.value<0 && v.gain.gain.value<.1));
  pool.stop();
  pool.mix(ear,beds(),null,1);
  assert.equal(pool.live.size,4);
  for(const v of pool.live) {
    assert.ok(v.source.until<1.3);
    v.source.onended();
    assert.ok(v.gain.off && v.source.off);
  }
  assert.equal(pool.live.size,0);
});

test('Crowd perspectives change one at a time and a teleport closes old fades',()=>{
  const sample={length:13000,sampleRate:1000,numberOfChannels:1,getChannelData:()=>new Float32Array(13000)};
  const g=graph(),pool=new Voices(g,6,()=>sample);
  const ear={x:0,z:0,fx:0,fz:-1,social:true};
  const beds=()=>['room','group'].map(id=>({id,local:true,name:'bar',hz:1900,gain:.5}));
  pool.mix(ear,beds(),null,1);
  assert.equal(pool.live.size,2);
  g.ctx.currentTime=10;
  pool.mix(ear,beds(),null,1);
  assert.equal(pool.live.size,3);
  assert.equal([...pool.live].filter(v=>v.ending).length,1);
  g.ctx.currentTime=10.4;
  pool.mix(ear,beds(),null,1);
  assert.equal(pool.live.size,3);
  pool.stop();
  assert.ok([...pool.live].every(v=>v.ending && v.source.until<10.7));
});

test('DupleX distinguishes the terrace, floor and bar using the live guests on the current level',async()=>{
  const {planFor, outdoor}=await import('../js/clubs/duplex/plan.js');
  const {DUPLEX}=await import('../js/clubs/plan.js');
  const people = [[10,12],[9,14],[7,15],[11,4],[12,4],[10,4]].map(([u,v],id)=>
    ({u,v,role:'talk',c:{group:{id,visible:true}}}));
  const roof={p:DUPLEX,inside:()=>true,base:200,
    terrace:(x,z)=>outdoor(2,DUPLEX.local(x,z)),
    floors:[null,null,{plan:planFor(2),crowd:{people}}]};
  const world={clubs:{near:roof,duplex:roof,roomSound:()=>null}};
  const mix=(u,v)=>{
    const {x,z}=DUPLEX.at(u,v);
    return venue(world,x,223.8,z);
  };
  assert.equal(mix(4,20).kind,'floor');
  assert.equal(mix(10,12).kind,'bar');
  assert.equal(mix(10,12).detail,'glasses');
  assert.ok(mix(10,12).gain>mix(4,20).gain);
  assert.equal(mix(11,4).kind,'terrace');
  const {x,z}=DUPLEX.at(11,4);
  assert.ok(indoorSound(world,x,223.8,z).gain<.5);
  for(const p of people) if (p.v<7) p.c.group.visible=false;
  assert.equal(mix(11,4),undefined);
  roof.ride={};
  assert.equal(mix(10,12),undefined);
});

test('The shared store system respects closed shops and separates checkout from food seating',()=>{
  const rec={base:230,site:{floor:0},full:{layout:{kind:'market'},crowds:[]}};
  const world={stores:{at:()=>rec}};
  const mix=()=>venue(world,1,230,0);
  assert.equal(mix(),undefined);
  rec.full.crowds.push({slots:[0,1,2].map(x=>({c:{group:{position:{x,y:230,z:4}}}}))});
  assert.equal(mix().kind,'shop');
  rec.full.layout.kind='fast';
  assert.equal(mix().kind,'food');
  assert.equal(venue(world,1,235,0),undefined);
  rec.full=null;
  assert.equal(mix(),undefined);
});
