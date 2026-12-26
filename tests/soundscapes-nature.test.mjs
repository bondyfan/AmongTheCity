import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { CHUNK } from '../js/config.js';
import { decodeMap } from '../js/mapcodec.js';
import { ecology, habitat } from '../js/soundscapes/habitat.js';
import { Nature, perch } from '../js/soundscapes/nature.js';
import { Voices } from '../js/soundscapes/voices.js';

const clear = {bare:false,snow:0,autumn:0,spring:0,rain:0,flakes:0,cloud:0};
const origin = {x:0,z:0,fx:0,fz:-1};
const sites = [{x:-9,z:0},{x:8,z:2},{x:24,z:0},{x:-21,z:-5}];
const forest = {wood:sites,field:[],trees:1,grass:0};
const meadow = {wood:[],field:sites,trees:0,grass:1};
const edge = {wood:sites,field:sites,trees:.5,grass:.5};

function frame(nature,land,t,{hour=12,climate=clear,birds,region='cz',mobile=false}={}) {
  const ear = {...origin}, beds = [];
  const event = nature.mix(ear,beds,land,climate,hour,t%512,t,birds,region,mobile,()=>{});
  return {ear,beds,event,ids:beds.map(b=>b.id)};
}

test('Mikulovice, both summer listening positions and the real tree line between them',()=>{
  const data = readFileSync(new URL('../public/data/regions/cz/tiles/0_0.atc',import.meta.url));
  const {green} = decodeMap(gunzipSync(data));
  const index = new Map();
  // Only the cells intersecting the listening path and its 27 m margin.
  const j=Math.floor(4139/CHUNK);
  for(let i=19;i<=20;i++) {
    index.set(i+','+j,{green:green.filter(g=>{
      const x=g.o.map(p=>p[0]), z=g.o.map(p=>p[1]);
      return Math.max(...x)>=i*CHUNK && Math.min(...x)<(i+1)*CHUNK &&
             Math.max(...z)>=j*CHUNK && Math.min(...z)<(j+1)*CHUNK;
    })});
  }
  const at=x=>habitat(index,x,4139);
  assert.equal(at(2314).trees,1);
  assert.equal(at(2454).grass,1);
  let overlap=0;
  for(let x=2315;x<=2454;x++) {
    const land=at(x), prev=at(x-1);
    assert.ok(land.trees+land.grass>.85);
    assert.ok(Math.abs(land.trees-prev.trees)<.12 && Math.abs(land.grass-prev.grass)<.12);
    if(land.trees>.1 && land.grass>.1) overlap++;
  }
  assert.ok(overlap>=10);
});

test('Summer wind and insects stay audible between events, sharing the edge within budget',()=>{
  const n = new Nature(0);
  const wood = frame(n,forest,0), field = frame(n,meadow,0);
  assert.deepEqual(wood.ids,['trees','boughs']);
  assert.deepEqual(field.ids,['grass','chorus']);
  assert.ok(wood.beds[0].rate>wood.beds[1].rate);
  assert.ok(field.beds.every(b=>b.gain>1));
  assert.deepEqual(frame(n,edge,0,{mobile:true}).ids,['trees','grass','chorus']);
  assert.ok(frame(n,edge,0).beds.length<=4);
  assert.equal(frame(n,{wood:[],field:[],trees:0,grass:0},0).beds.length,0);
  const gust = ecology(clear,12,Math.PI/.63814), lull = ecology(clear,12,3*Math.PI/.63814);
  assert.ok(gust.grass>lull.grass && gust.trees>lull.trees && gust.insects<lull.insects);
  assert.ok(Math.abs(ecology(clear,12,0).activity-ecology(clear,12,512).activity)<1e-10);
});

test('Changing climate, time, region and flock alarms affect only the intended voices',()=>{
  const n = new Nature(0);
  for(const options of [{hour:0},{climate:{...clear,rain:1}},{climate:{...clear,flakes:1}}]) {
    const {ear,ids}=frame(n,edge,3,options);
    assert.ok(!ear.songs && !ear.insects && !ids.includes('chorus'));
  }
  const winter=frame(n,edge,4,{climate:{...clear,snow:1,bare:true}});
  assert.ok(!winter.ear.leaves && !winter.ear.insects && !winter.ids.includes('boughs'));
  assert.ok(winter.beds[0].gain<frame(n,edge,4).beds[0].gain);
  for(const options of [{birds:{enabled:false}},{birds:{density:0}},{region:'mahe'},
    {birds:{_soundT:7,_t:10.99}}]) {
    const {ear}=frame(n,edge,10,options);
    assert.ok(!ear.songs && ear.insects && ear.leaves);
  }
  const recovered=frame(n,forest,10.1,{birds:{_soundT:7,_t:11}});
  assert.ok(recovered.ear.songs && !recovered.event?.name.match(/tit|finch|blackbird/));
  assert.ok(frame(n,forest,12,{region:'be-liege'}).event);
});

test('Answering perches are separated in space and vary in depth',()=>{
  const close=perch(sites,origin,null,false);
  const far=perch(sites,origin,close,true);
  assert.ok(Math.hypot(close.x,close.z)<14);
  assert.ok(Math.hypot(far.x,far.z)>14);
  assert.ok(Math.hypot(far.x-close.x,far.z-close.z)>11);
  assert.equal(perch([close],origin,close,false),undefined);
});

test('A two-minute summer soundscape varies phrases, pauses, insect sites and leaf details',t=>{
  let seed=327;
  t.mock.method(Math,'random',()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296));
  const n = new Nature(0), m = new Nature(0);
  const calls=[], insects=[], phrases=new Map();
  let rustles=0;
  for(let tick=0;tick<1200;tick++) {
    const t=tick/10, bird=frame(n,forest,t).event, insect=frame(m,meadow,t).event;
    if (bird?.gate==='leaves') rustles++;
    else if (bird) {
      assert.notEqual(bird.name,calls.at(-1)?.name);
      const slice=[bird.offset,bird.span];
      assert.notDeepEqual(phrases.get(bird.name),slice);
      phrases.set(bird.name,slice);
      calls.push({...bird,t});
    }
    if (insect) {
      assert.equal(insect.name,'cricket');
      assert.notEqual(insect.point,insects.at(-1)?.point);
      insects.push(insect);
    }
  }
  const pauses=calls.slice(1).map((b,i)=>b.t-calls[i].t);
  assert.ok(calls.length>=14 && calls.length<45 && phrases.size===3);
  assert.ok(Math.max(...pauses)>5 && Math.min(...pauses)<3);
  assert.ok(rustles>=5 && insects.length>10);
});

function graph() {
  const param = ()=>({
    events:[],
    setTargetAtTime(v){this.value=v;},
    setValueAtTime(v,t){this.events.push([v,t]);},
    linearRampToValueAtTime(v,t){this.events.push([v,t]);}
  });
  const node=()=>({gain:param(),pan:param(),frequency:param(),playbackRate:param(),Q:param(),
    connect(n){return n;},disconnect(){this.off=true;},start(...args){this.startArgs=args;},stop(t){this.until=t;}});
  const ctx={currentTime:2,createBufferSource:node,createGain:node,createBiquadFilter:node,createStereoPanner:node};
  return {ctx,master:node(),exterior:node()};
}

test('An excerpt is faded in sample time, follows the listener, ducks and stops on a scare',()=>{
  const g=graph(), pool=new Voices(g,4,()=>({}));
  const ear={...origin,songs:true,leaves:true};
  const call={name:'blackbird',gain:1,hz:14500,air:340,point:sites[2],range:54,ref:13,
    offset:.08,span:1.9,rate:1.1,fade:.05};
  pool.mix(ear,[],call,1);
  const [v]=pool.live;
  assert.deepEqual(v.source.startArgs,[2,.08,1.9]);
  const envelope=v.envelope.gain.events;
  assert.deepEqual(envelope.map(e=>e[0]),[0,1,1,0]);
  assert.ok(Math.abs(envelope.at(-1)[1]-2-1.9/v.rate)<1e-8);
  const farHz=v.hz,farGain=v.volume;
  assert.ok(v.p>0);
  pool.mix({...ear,x:16,fz:1},[],null,1);
  assert.ok(v.hz>farHz && v.volume>farGain && v.p<0);
  const nearGain=v.volume;
  pool.mix({...ear,x:16,fz:1},[],null,.36);
  assert.ok(Math.abs(v.volume-nearGain*.36)<1e-8);
  g.ctx.currentTime=2.2;
  pool.mix({...ear,songs:false},[],{...call,name:'canopy',gate:'leaves'},1);
  assert.ok(v.ending && v.source.until<2.5);
  assert.equal([...pool.live].filter(v=>!v.ending).length,1);
  v.source.onended();
  assert.ok(v.envelope.off && v.gain.off && v.source.off);
});
