import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { frontage, inDoorway, isSelene } from '../js/varin/site.js';
import { outside } from '../js/varin/backdrop.js';
import { makeHotelMix, makeHotelTalk } from '../js/varin/mix.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { hasInterior } = await import('../js/interiors.js');
const read = name => readFileSync(new URL('../'+name,import.meta.url));
const data = name => read('js/varin/'+name);

test('one Varin frontage faces the pavement, the road and adjacent homes stay outside',()=>{
  const tile = decodeMap(gunzipSync(read('public/data/regions/be-liege/tiles/0_-30.atc')));
  const houses = tile.buildings.filter(isSelene);
  assert.equal(houses.length,1);
  assert.equal(houses[0].n,undefined);
  assert.equal(hasInterior(houses[0]),false);
  const {x,z,c,s} = frontage;
  const point = (u,d)=>({x:x+c*u-s*d,z:z+s*u+c*d});
  const roads = tile.roads.filter(r=>r.n==='Rue Varin');
  assert.ok(roads.some(r=>r.p.some(([u,v],i)=>{
    if(!i)return false;
    const [a,b]=r.p[i-1];
    const t=((x-a)*(u-a)+(z-b)*(v-b))/((u-a)**2+(v-b)**2);
    const dx=a+t*(u-a)-x,dz=b+t*(v-b)-z;
    return t>0 && t<1 && dz*c-dx*s>5 && Math.hypot(dx,dz)<8;
  })));
  assert.ok(inDoorway(point(0,.38)));
  assert.ok(inDoorway(point(1,2.4)));
  for(const p of [point(0,-1),point(0,4),point(-2,1.3),point(2,1.3)])assert.ok(!inDoorway(p));
  assert.equal(isSelene({t:'house',o:houses[0].o.map(([x,z])=>[x+4,z+4])}),false);
});

test('release must match the press on the actual backdrop, even during capture',()=>{
  const events=new EventTarget(), abort=new AbortController();
  let hit=events, dismissed=0;
  events.getRootNode=()=>({elementFromPoint:()=>hit});
  outside(events,node=>node===events,()=>dismissed++,abort.signal);
  function send(type,id,inside=false) {
    hit=inside?{}:events;
    events.dispatchEvent(Object.assign(new Event(type),{pointerId:id,button:0}));
  }
  send('pointerdown',1,true);send('pointerup',1);
  send('pointerdown',2);send('pointerup',2,true);
  send('pointerdown',3);send('pointerup',4);
  send('pointercancel',3);send('pointerup',3);
  assert.equal(dismissed,0);
  send('pointerdown',1);send('pointerup',1);
  assert.equal(dismissed,1);
  abort.abort();
  send('pointerdown',1);send('pointerup',1);
  assert.equal(dismissed,1);
});

test('mesh data, rig weights and spoken lines match the exported samples',()=>{
  for(const i of [1,2]){
    const skin=data('skin'+i+'.bin'), count=skin.readUInt32LE(0);
    assert.ok(count>1000);
    assert.equal(data('occlusion'+i+'.bin').length,count);
    assert.equal(data(i===1?'guestRig1.bin':'rig1.bin').length,count*12);
    assert.equal((skin.length-4-count*8)%6,0);
  }
  let offset=0;
  for(const clip of JSON.parse(data('dialogue.json')).flat()){
    assert.equal(clip.offset,offset);
    assert.ok(Math.abs(clip.samples/24000-clip.duration)<.001);
    assert.ok(Math.abs(clip.mouth.length/30-clip.duration)<.09);
    offset+=2*clip.samples;
  }
  assert.equal(data('voices.bin').length,offset);
});

test('the mixer schedules once at a phase crossing and cancels cues and loops on reset',()=>{
  const starts=[];
  const param=()=>({setValueAtTime(){},linearRampToValueAtTime(){},setTargetAtTime(){},cancelScheduledValues(){}});
  const node=()=>({connect(){},disconnect(){},gain:param(),frequency:param(),Q:param()});
  const ctx={
    currentTime:10,createGain:node,createBiquadFilter:node,
    createBuffer:(_,length)=>{const a=new Float32Array(length);return {getChannelData:()=>a}},
    createBufferSource:()=>({...node(),playbackRate:param(),
      start(when){starts.push(this);assert.ok(when>=ctx.currentTime)},
      stop(){this.stopped=true}}),
  };
  const mix=makeHotelMix(ctx,node(),{mix1:data('mix1.bin')},()=>({speaking:true}));
  const frame=phase=>mix.film({phase,mode:1,drive:.3,load:.2},1,0);
  frame(.01);frame(.05);frame(.05);
  assert.equal(starts.length,1);
  frame(Math.PI);frame(Math.PI+.06);
  assert.equal(starts.length,2);
  mix.changeTempo();
  assert.ok(starts.every(n=>n.stopped));
  frame(.26);
  assert.equal(starts.length,2);
  mix.environment(1);
  assert.equal(starts.filter(n=>n.loop).length,2);
  mix.reset();
  assert.ok(starts.every(n=>n.stopped));
});

test('shared dialogue follows the same clock across different frame rates, local mute and pause',t=>{
  t.after(()=>{delete globalThis.document;delete globalThis.window});
  globalThis.document={hidden:false,createElement:()=>({setAttribute(){}})};
  globalThis.window={};
  const dialogue=JSON.parse(data('dialogue.json')), assets={voices:data('voices.bin')};
  const starts=[];
  const ctx={
    currentTime:10,
    createBuffer:(_,length)=>({getChannelData:()=>new Float32Array(length)}),
    createGain:()=>({connect(){},gain:{setTargetAtTime(){},cancelScheduledValues(){}}}),
    createBufferSource:()=>({connect(){},start(when,offset){starts.push(offset)},stop(){}}),
  };
  let running=true;
  function listener(mute){
    let label;
    const voice=makeHotelTalk({dialogue,assets,root:{append(css,el){label=el}},
      listen(){},playback:()=>({running}),busForVoice:()=>mute?null:{ctx,master:{}}});
    voice.cue('film',0);
    return {voice,label};
  }
  const a=listener(false),b=listener(true);
  for(let i=0;i<48;i++)a.voice.tick(.1,i*.1);
  a.voice.tick(.1,4.8);b.voice.tick(.01,4.8);
  assert.equal(a.label.textContent,dialogue[0][3].text);
  assert.equal(a.label.textContent,b.label.textContent);
  assert.equal(a.voice.mouth,b.voice.mouth);
  assert.equal(starts[0],0);
  running=false;
  a.voice.tick(.1,4.8);
  assert.equal(a.voice.mouth,0);
  running=true;
  a.voice.tick(.1,4.8);
  assert.ok(Math.abs(starts.at(-1)-.3)<.001);
  a.voice.tick(.01,12);b.voice.tick(.1,12);
  assert.ok(a.label.hidden && b.label.hidden);
});
