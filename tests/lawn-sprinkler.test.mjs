import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {readFileSync} from 'node:fs';
import {SPRINKLER_SOUND, startSprinkler, SWEEP_SECONDS} from '../js/lawn-sound.js';
import {sampleClimate} from '../js/climate.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {Scene}=await import('three');
const {DAY_LENGTH}=await import('../js/config.js');
const {sprinklerSeed,sprinklerSite,wateringSeason,waterPressure}=await import('../js/lawn-sprinkler.js');
const {LawnSpray}=await import('../js/lawn-spray.js');

const clear={cropDay:196,bare:false,rain:0,snow:0,wet:0,wind:.4};
const id=141563914;
const ground=p=>({...p,y:218.2});
// Dog yard in metres relative to the drive, +z pointing towards the street.
const poly=[{x:-9.45,z:-28.6},{x:-9.45,z:0},{x:21.21,z:0,edge:'street'},{x:21.32,z:-28.29}];
const drive={a:{x:-1.93,z:0},b:{x:1.93,z:0},kind:'drive'};
const plan={poly,closed:true,openings:[drive],beds:[],path:[]};
const house={o:[[2.25,-3.26],[2.28,-16.42],[12.54,-16.36],[12.43,-3.24]]};
const site={obstacles:[[house,.64]],roads:[]};
const place=()=>sprinklerSite('cz',id,plan,site,ground);

test('selection is stable for the parcel, independent of streamed neighbours',()=>{
  let n=0;
  for (let i=0;i<20000;i++) if (sprinklerSite('cz',i,plan,site,ground)) n++;
  console.log('Selected sprinkler plots out of 20000:',n);
  assert.ok(n>3800 && n<4200,n);
  const s=place();
  assert.deepEqual(place(),s);
  assert.ok(s.x+s.radius<2.25 && s.x-s.radius>=-9.45 && s.z<-4, JSON.stringify(s));
  assert.notEqual(sprinklerSeed('cz',id),sprinklerSeed('sk',id));
  assert.equal(waterPressure(s.seed,1032),1);
  assert.equal(waterPressure(s.seed,840),0);
  assert.equal(waterPressure(s.seed,1020),0);
  assert.equal(waterPressure(s.seed,1020.75),.5);
  assert.equal(waterPressure(s.seed,1061),1);
});

test('both daily runs last 4 to 7 real minutes, even across noon and midnight',()=>{
  const lengths=new Set();
  // Start at 14:00, in the dry interval between runs, and sample once per second.
  for (let i=0;i<=180;i++) {
    const seed=(i<<16)+87*256+47;
    let runs=0, seconds=0;
    for (let t=0;t<DAY_LENGTH;t++) {
      const minute=(840+(t+.5)*1440/DAY_LENGTH)%1440;
      if (waterPressure(seed,minute)>0) seconds++;
      else if (seconds) {
        assert.ok(seconds>=4*60 && seconds<=7*60,seconds);
        lengths.add(seconds);
        runs++;
        seconds=0;
      }
    }
    assert.equal(runs,2);
    assert.equal(seconds,0);
  }
  assert.ok(lengths.has(240) && lengths.has(420));
});

test('open yards, paved lots, steep banks and narrow strips stay dry',()=>{
  const find=(p,obstacles=[],floor=ground)=>sprinklerSite('cz',id,{...plan,...p},{obstacles,roads:[]},floor);
  assert.equal(find({closed:false}),undefined);
  assert.equal(find({},[[{o:poly.map(p=>[p.x,p.z])},.3]]),undefined);
  assert.equal(find({},[],p=>({...p,y:p.x*.3})),undefined);
  assert.equal(find({poly:poly.map(p=>({...p,x:p.x*.1}))}),undefined);
  const s=place();
  const bed=find({beds:[s]},site.obstacles);
  assert.ok(Math.hypot(s.x-bed.x,s.z-bed.z)>bed.radius+.54);
});

test('calendar summer, forced weather and seasons use the same climate',()=>{
  const area={czech:true,origin:{lon:15,lat:50}};
  const run=(month,season,weather='clear')=>wateringSeason(
    sampleClimate(Date.UTC(2026,month,12),area,{season,weather}));
  assert.equal(run(6,'auto'),true);
  assert.equal(run(0,'summer'),true);
  for (const month of [0,4,8,11]) assert.equal(run(month,'auto'),false);
  for (const season of ['spring','autumn','winter']) assert.equal(run(6,season),false);
  for (const sky of ['rain','snow','fog']) assert.equal(run(6,'summer',sky),false);
});

test('spray moves even with a fixed sun, and follows plot ownership and range',()=>{
  const s=place(), item={plan:{sprinkler:s},remove:[]};
  const world={scene:new Scene(),gardens:{live:new Map([[id,item]])}};
  const spray=new LawnSpray(), run=(t,ears=s,c=clear)=>spray.update(world,ears,c,1032,t,false);
  run(0);
  assert.equal(world.scene.children.length,1);
  const g=spray.mesh.geometry, p=g.attributes.centre;
  const before=p.array.slice();
  assert.ok(g.instanceCount>1000);
  run(.22);
  assert.notDeepEqual(before,p.array);
  for (let n=0;n<40;n++) {
    run(n/8);
    for (let i=0;i<g.instanceCount;i++) {
      assert.ok(Math.hypot(p.getX(i)-s.x,p.getZ(i)-s.z)<s.radius);
      assert.ok(p.getY(i)>s.y && p.getY(i)<s.y+2.2);
    }
  }
  run(5);
  assert.deepEqual(before.slice(0,g.instanceCount*3),p.array.slice(0,g.instanceCount*3));
  run(5,s,{...clear,rain:1});
  assert.equal(world.scene.children.length,0);
  run(5,{x:100,z:200});
  assert.equal(world.scene.children.length,0);
  run(5);
  assert.equal(world.scene.children.length,1);
  item.remove=null;
  run(6);
  assert.equal(world.scene.children.length,0);
});

test('sprinkler sample is a mono 48 kHz WAV lasting one sweep',()=>{
  const wav=readFileSync(new URL('../public/assets/sounds/'+SPRINKLER_SOUND,import.meta.url));
  assert.equal(wav.toString('ascii',0,4),'RIFF');
  assert.equal(wav.toString('ascii',8,16),'WAVEfmt ');
  assert.equal(wav.readUInt16LE(22),1);
  assert.equal(wav.readUInt32LE(24),48000);
  assert.equal(wav.readUInt16LE(34),24);
  const data=wav.indexOf('data',36);
  assert.ok(data>0);
  assert.equal(wav.readUInt32LE(data+4),48000*3*SWEEP_SECONDS);
  assert.ok(wav.length>=data+8+wav.readUInt32LE(data+4));
});

test('sprinkler loops the decoded sample in phase, follows the listener and disconnects',()=>{
  const param=()=>({setTargetAtTime(v){this.value=v;}});
  let connected=0,ended;
  const node=()=>({connect(){connected++;},disconnect(){connected--;}});
  const panner={...node(),pan:param()}, gain={...node(),gain:param()}, filter={...node(),frequency:param(),Q:{}};
  const source={...node(),start(t,p){assert.equal(p,1.1);},stop(t){ended=t;}};
  const exterior={};
  const ctx={currentTime:3,createStereoPanner:()=>panner,createGain:()=>gain,createBufferSource:()=>source,
    createBiquadFilter:()=>filter};
  const sample={duration:SWEEP_SECONDS};
  const v=startSprinkler({ctx,exterior},1.1,sample);
  assert.equal(source.buffer,sample);
  v.move(2,-1,1);
  assert.ok(panner.pan.value<0 && source.loop);
  const first=gain.gain.value, hz=filter.frequency.value;
  v.move(21,1,1);
  assert.ok(panner.pan.value>0 && gain.gain.value<first && filter.frequency.value<hz);
  v.stop();
  assert.ok(ended>3 && gain.gain.value===0);
  source.onended();
  assert.equal(connected,0);
});
